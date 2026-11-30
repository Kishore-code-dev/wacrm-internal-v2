const { Worker } = require("bullmq");
const { Pool } = require("pg");
const Redis = require("ioredis");
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const redis = new Redis(process.env.REDIS_URL || "redis://redis:6379", {
  maxRetriesPerRequest: null,
});

const pgPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

const ENCRYPTION_KEY = Buffer.from(process.env.ENCRYPTION_KEY, "hex");

function decrypt(encrypted) {
  const [ivHex, ciphertextHex, authTagHex] = encrypted.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");

  const decipher = crypto.createDecipheriv("aes-256-gcm", ENCRYPTION_KEY, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(ciphertext, undefined, "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

async function getChannelConnection(accountId, channel) {
  const result = await pgPool.query(
    `SELECT * FROM channel_connections WHERE account_id = $1 AND channel = $2 AND status = 'connected' LIMIT 1`,
    [accountId, channel]
  );
  if (result.rows.length === 0) return null;
  const conn = result.rows[0];
  return {
    ...conn,
    access_token: conn.access_token_enc ? decrypt(conn.access_token_enc) : null,
    app_secret: conn.app_secret_enc ? decrypt(conn.app_secret_enc) : null,
  };
}

async function sendWhatsAppMessage(connection, to, content, mediaUrl = null) {
  const url = `https://graph.facebook.com/v20.0/${connection.phone_number_id}/messages`;
  const body = {
    messaging_product: "whatsapp",
    to: to.replace(/\D/g, ""),
    type: mediaUrl ? "image" : "text",
  };

  if (mediaUrl) {
    body.image = { link: mediaUrl, caption: content };
  } else {
    body.text = { body: content };
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${connection.access_token}`,
    },
    body: JSON.stringify(body),
  });

  return response.json();
}

async function sendInstagramMessage(connection, to, content, mediaUrl = null) {
  const url = `https://graph.facebook.com/v20.0/${connection.external_id}/messages`;
  const body = {
    recipient: { id: to },
    message: mediaUrl
      ? { attachment: { type: "image", payload: { url: mediaUrl, is_reusable: true } } }
      : { text: content },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${connection.access_token}`,
    },
    body: JSON.stringify(body),
  });

  return response.json();
}

async function sendFacebookMessage(connection, to, content, mediaUrl = null) {
  const url = `https://graph.facebook.com/v20.0/${connection.external_id}/messages`;
  const body = {
    recipient: { id: to },
    message: mediaUrl
      ? { attachment: { type: "image", payload: { url: mediaUrl } } }
      : { text: content },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${connection.access_token}`,
    },
    body: JSON.stringify(body),
  });

  return response.json();
}

async function sendMessageViaChannel(accountId, channel, to, content, mediaUrl) {
  const connection = await getChannelConnection(accountId, channel);
  if (!connection) throw new Error(`No connected ${channel} channel`);

  switch (channel) {
    case "whatsapp":
      return sendWhatsAppMessage(connection, to, content, mediaUrl);
    case "instagram":
      return sendInstagramMessage(connection, to, content, mediaUrl);
    case "facebook":
      return sendFacebookMessage(connection, to, content, mediaUrl);
    default:
      throw new Error(`Unknown channel: ${channel}`);
  }
}

async function processAutomationStep(executionId, step, context) {
  const { type, config } = step;

  switch (type) {
    case "send_message": {
      const { channel, to, content, mediaUrl } = config;
      await sendMessageViaChannel(executionId.accountId, channel, to, content, mediaUrl);
      break;
    }

    case "send_template": {
      const { channel, to, templateName, params } = config;
      // Template sending logic
      break;
    }

    case "add_tag": {
      const { contactId, tagId } = config;
      await pgPool.query(
        `INSERT INTO contact_tags (contact_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [contactId, tagId]
      );
      break;
    }

    case "remove_tag": {
      const { contactId, tagId } = config;
      await pgPool.query(
        `DELETE FROM contact_tags WHERE contact_id = $1 AND tag_id = $2`,
        [contactId, tagId]
      );
      break;
    }

    case "assign_agent": {
      const { conversationId, agentId } = config;
      await pgPool.query(
        `UPDATE conversations SET assigned_agent_id = $1, updated_at = NOW() WHERE id = $2`,
        [agentId, config.conversationId]
      );
      break;
    }

    case "create_deal": {
      const { pipelineId, stageId, contactId, title, value } = config;
      await pgPool.query(
        `INSERT INTO deals (account_id, pipeline_id, stage_id, contact_id, title, value) VALUES ($1, $2, $3, $4, $5, $6)`,
        [executionId.accountId, config.pipelineId, config.stageId, config.contactId, config.title, config.value || 0]
      );
      break;
    }

    case "send_webhook": {
      const { url, payload } = config;
      await fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config.payload, executionId }),
      });
      break;
    }

    case "wait": {
      const { amount, unit } = config;
      const ms = amount * (unit === "minutes" ? 60000 : unit === "hours" ? 3600000 : 86400000);
      await new Promise(resolve => setTimeout(resolve, ms));
      break;
    }

    case "condition": {
      // Evaluate condition, return true/false for branching
      return evalCondition(config.condition, context);
    }

    default:
      console.warn(`Unknown step type: ${type}`);
  }
}

function evalCondition(condition, context) {
  // Simple condition evaluation
  const { subject, operator, value } = condition;
  const subjectValue = getNestedValue(context, subject);

  switch (operator) {
    case "equals": return subjectValue === value;
    case "not_equals": return subjectValue !== value;
    case "contains": return String(subjectValue).includes(value);
    case "greater_than": return Number(subjectValue) > Number(value);
    case "less_than": return Number(subjectValue) < Number(value);
    default: return false;
  }
}

function getNestedValue(obj, path) {
  return path.split(".").reduce((o, k) => (o || {})[k], obj);
}

async function processAutomation(job) {
  const { executionId, automationId, accountId, context } = job.data;

  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    // Update execution status
    await client.query(
      `UPDATE automation_executions SET status = 'running', started_at = NOW() WHERE id = $1`,
      [executionId]
    );

    // Get automation
    const automationResult = await client.query(
      `SELECT * FROM automations WHERE id = $1 AND account_id = $2`,
      [automationId, accountId]
    );

    if (automationResult.rows.length === 0) {
      throw new Error("Automation not found");
    }

    const automation = automationResult.rows[0];
    const steps = automation.steps || [];

    let currentContext = { ...context, accountId };

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const result = await processAutomationStep({ executionId, accountId }, step, currentContext);

      if (step.type === "condition" && result === false) {
        // Skip to else branch or continue
        if (step.elseBranch) {
          // Process else branch
        }
      }

      // Update progress
      await client.query(
        `UPDATE automation_executions SET current_step = $1, context = $2 WHERE id = $3`,
        [i + 1, JSON.stringify(currentContext), executionId]
      );
    }

    await client.query(
      `UPDATE automation_executions SET status = 'completed', completed_at = NOW() WHERE id = $1`,
      [executionId]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    await client.query(
      `UPDATE automation_executions SET status = 'failed', error_message = $1, completed_at = NOW() WHERE id = $2`,
      [error.message, executionId]
    );
    throw error;
  } finally {
    client.release();
  }
}

// Create worker
const automationWorker = new Worker("automations", processAutomation, {
  connection: redis,
  concurrency: 5,
});

automationWorker.on("completed", (job) => {
  console.log(`Automation ${job.id} completed`);
});

automationWorker.on("failed", (job, err) => {
  console.error(`Automation ${job.id} failed:`, err.message);
});

console.log("Automation worker started");

// Graceful shutdown
process.on("SIGTERM", async () => {
  await automationWorker.close();
  await redis.quit();
  await pgPool.end();
  process.exit(0);
});