const { Worker } = require("bullmq");
const { Pool } = require("pg");
const Redis = require("ioredis");
const fetch = require("node-fetch");

const redis = new Redis(process.env.REDIS_URL || "redis://redis:6379", {
  maxRetriesPerRequest: null,
});

const pgPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

async function processFlowNode(flowRun, node, context) {
  const { type, config } = node;

  switch (type) {
    case "start":
      return { next: config.nextNode };

    case "send_message": {
      const { channel, to, content, mediaUrl } = config;
      // Send message via API
      await fetch(`${process.env.NEXTAUTH_URL}/api/channels/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, to, content, mediaUrl }),
      });
      return { next: config.nextNode };

    case "send_template": {
      // Template sending
      return { next: config.nextNode };

    case "question": {
      // Wait for user response - this would pause the flow
      // Store the expected reply ID
      await pgPool.query(
        `UPDATE flow_runs SET context = $1 WHERE id = $2`,
        [JSON.stringify({ ...context, awaitingReply: true, replyNodeKey: node.key }), flowRun.id]
      );
      return { waitForReply: true };

    case "buttons": {
      // Send interactive buttons
      return { next: config.nextNode };

    case "condition": {
      const result = evalCondition(config.condition, context);
      return { next: result ? config.trueNode : config.falseNode };

    case "set_variable": {
      context[config.variableName] = config.value;
      return { next: config.nextNode, context };

    case "webhook": {
      await fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config.payload, context }),
      });
      return { next: config.nextNode };

    case "assign_agent": {
      // Assign conversation to agent
      return { next: config.nextNode };

    case "create_deal": {
      // Create deal in pipeline
      return { next: config.nextNode };

    case "add_tag": {
      // Add tag to contact
      return { next: config.nextNode };

    case "send_webhook": {
      await fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config.payload),
      });
      return { next: config.nextNode };

    default:
      console.warn(`Unknown node type: ${node.type}`);
      return { next: config.nextNode };
  }
}

function evalCondition(condition, context) {
  const { subject, operator, value } = condition;
  const subjectValue = getNestedValue(context, subject);

  switch (operator) {
    case "equals": return context[subject] === value;
    case "not_equals": return context[subject] !== value;
    case "contains": return String(context[subject] || "").includes(value);
    case "greater_than": return Number(context[subject]) > Number(value);
    case "less_than": return Number(context[subject]) < Number(value);
    default: return false;
  }
}

function getNestedValue(obj, path) {
  return path.split(".").reduce((o, k) => (o || {})[k], obj);
}

async function processFlowRun(job) {
  const { flowRunId } = job.data;

  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");

    // Get flow run
    const runResult = await client.query(
      `SELECT fr.*, f.nodes, f.edges, f.entry_node_key FROM flow_runs fr JOIN flows f ON fr.flow_id = f.id WHERE fr.id = $1`,
      [flowRunId]
    );

    if (runResult.rows.length === 0) throw new Error("Flow run not found");

    const run = runResult.rows[0];
    const nodes = run.nodes || [];
    const edges = run.edges || [];

    // Build node map
    const nodeMap = new Map(nodes.map(n => [n.key, n]));
    let currentNodeKey = run.current_node_key || run.entry_node_key;

    let context = run.context || {};
    let maxSteps = 100;
    let steps = 0;

    while (currentNodeKey && steps < maxSteps) {
      const node = nodeMap.get(currentNodeKey);
      if (!node) break;

      // Update current node
      await client.query(
        `UPDATE flow_runs SET current_node = $1, context = $2 WHERE id = $3`,
        [currentNodeKey, JSON.stringify(context), run.id]
      );

      // Log event
      await client.query(
        `INSERT INTO flow_run_events (flow_run_id, event_type, node_key, payload) VALUES ($1, $2, $3, $4)`,
        [run.id, "node_enter", currentNodeKey, JSON.stringify({ nodeType: node.type })]
      );

      const result = await processFlowNode({ id: run.id, ...run }, node, context);

      if (result.waitForReply) {
        // Pause flow, wait for user reply
        await client.query(
          `UPDATE flow_runs SET status = 'waiting', context = $1 WHERE id = $2`,
          [JSON.stringify(context), run.id]
        );
        await client.query("COMMIT");
        return;
      }

      if (result.context) context = { ...context, ...result.context };

      if (!result.next) {
        // Flow ended
        await client.query(
          `UPDATE flow_runs SET status = 'completed', completed_at = NOW() WHERE id = $1`,
          [run.id]
        );
        await client.query("COMMIT");
        return;
      }

      currentNodeKey = result.next;
      steps++;
    }

    if (steps >= maxSteps) {
      await client.query(
        `UPDATE flow_runs SET status = 'failed', error_message = 'Max steps exceeded', completed_at = NOW() WHERE id = $1`,
        [run.id]
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    await client.query(
      `UPDATE flow_runs SET status = 'failed', error_message = $1, completed_at = NOW() WHERE id = $2`,
      [error.message, flowRunId]
    );
    throw error;
  } finally {
    client.release();
  }
}

const flowWorker = new Worker("flows", processFlowRun, {
  connection: redis,
  concurrency: 10,
});

flowWorker.on("completed", (job) => {
  console.log(`Flow run ${job.id} completed`);
});

flowWorker.on("failed", (job, err) => {
  console.error(`Flow run ${job.id} failed:`, err.message);
});

console.log("Flow worker started");

process.on("SIGTERM", async () => {
  await flowWorker.close();
  await redis.quit();
  await pgPool.end();
  process.exit(0);
});