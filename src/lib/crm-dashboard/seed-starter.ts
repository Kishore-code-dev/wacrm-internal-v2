import crypto from 'node:crypto';
import { count, eq } from 'drizzle-orm';
import { db } from '@/db/index';
import {
  automations,
  contactTags,
  contacts,
  conversations,
  deals,
  leads,
  messages,
  notifications,
  pipelineStages,
  pipelines,
  products,
  quickReplies,
  tags,
  tasks,
} from '@/db/schema';
import { ensureSqlSchema, getSqlDialect, getSqlPool, sqlBool, sqlDatetime } from '@/lib/sql/driver';

export interface SeedStarterResult {
  seeded: boolean;
  reason?: string;
}

export async function seedStarterCrmData(args: {
  accountId: string;
  userId: string;
}): Promise<SeedStarterResult> {
  const dialect = getSqlDialect();
  if (!dialect) {
    return { seeded: false, reason: 'SQL database is not configured' };
  }

  const { accountId, userId } = args;
  const now = new Date();
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);
  const hoursAhead = (h: number) => new Date(now.getTime() + h * 3_600_000);

  if (dialect === 'postgres') {
    const [{ value: existingContacts }] = await db
      .select({ value: count() })
      .from(contacts)
      .where(eq(contacts.account_id, accountId));

    if (Number(existingContacts ?? 0) > 0) {
      return { seeded: false, reason: 'Workspace already has CRM data' };
    }

    const existingTags = await db
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(eq(tags.account_id, accountId));
    const tagByName = new Map(existingTags.map((t) => [t.name.toLowerCase(), t.id]));

    const ensureTag = async (name: string, color: string) => {
      const hit = tagByName.get(name.toLowerCase());
      if (hit) return hit;
      const id = crypto.randomUUID();
      await db.insert(tags).values({
        id,
        account_id: accountId,
        user_id: userId,
        name,
        color,
        created_at: now,
        updated_at: now,
      });
      tagByName.set(name.toLowerCase(), id);
      return id;
    };

    const vipTagId = await ensureTag('VIP', '#f59e0b');
    const hotTagId = await ensureTag('Hot Lead', '#ef4444');
    const supportTagId = await ensureTag('Support', '#38bdf8');

    const [defaultPipeline] = await db
      .select({ id: pipelines.id })
      .from(pipelines)
      .where(eq(pipelines.account_id, accountId))
      .limit(1);

    const stageRows = defaultPipeline
      ? await db
          .select({ id: pipelineStages.id, name: pipelineStages.name, is_won: pipelineStages.is_won })
          .from(pipelineStages)
          .where(eq(pipelineStages.pipeline_id, defaultPipeline.id))
      : [];

    const newStageId =
      stageRows.find((s) => s.name.toLowerCase().includes('new'))?.id ?? stageRows[0]?.id;
    const qualifiedStageId =
      stageRows.find((s) => s.name.toLowerCase().includes('qualified'))?.id ?? stageRows[0]?.id;
    const wonStageId =
      stageRows.find((s) => s.is_won)?.id ?? stageRows[stageRows.length - 1]?.id;

    const priyaId = crypto.randomUUID();
    const rahulId = crypto.randomUUID();
    const sanaId = crypto.randomUUID();
    const arunId = crypto.randomUUID();

    await db.insert(contacts).values([
      {
        id: priyaId,
        account_id: accountId,
        user_id: userId,
        owner_user_id: userId,
        name: 'Priya Nair',
        phone: '+91 98450 42101',
        phone_normalized: '919845042101',
        email: 'priya.nair@northstarretail.example',
        company: 'Northstar Retail',
        primary_channel: 'whatsapp',
        lifecycle_stage: 'customer',
        last_contacted_at: minsAgo(4),
        created_at: minsAgo(180),
        updated_at: minsAgo(4),
      },
      {
        id: rahulId,
        account_id: accountId,
        user_id: userId,
        owner_user_id: userId,
        name: 'Rahul Menon',
        phone: '+91 97410 11832',
        phone_normalized: '919741011832',
        email: 'rahul@menondistributors.example',
        company: 'Menon Distributors',
        primary_channel: 'whatsapp',
        lifecycle_stage: 'qualified',
        last_contacted_at: minsAgo(28),
        created_at: minsAgo(360),
        updated_at: minsAgo(28),
      },
      {
        id: sanaId,
        account_id: accountId,
        user_id: userId,
        owner_user_id: userId,
        name: 'Sana Traders',
        phone: '+91 90350 77521',
        phone_normalized: '919035077521',
        email: 'orders@sanatraders.example',
        company: 'Sana Traders',
        primary_channel: 'instagram',
        lifecycle_stage: 'customer',
        last_contacted_at: minsAgo(90),
        created_at: minsAgo(720),
        updated_at: minsAgo(90),
      },
      {
        id: arunId,
        account_id: accountId,
        user_id: userId,
        owner_user_id: userId,
        name: 'Arun Kumar',
        phone: '+91 99001 60349',
        phone_normalized: '919900160349',
        email: 'arun@kumartech.example',
        company: 'Kumar Tech',
        primary_channel: 'facebook',
        lifecycle_stage: 'lead',
        last_contacted_at: minsAgo(140),
        created_at: minsAgo(900),
        updated_at: minsAgo(140),
      },
    ]);

    await db.insert(contactTags).values([
      { id: crypto.randomUUID(), account_id: accountId, contact_id: priyaId, tag_id: vipTagId },
      { id: crypto.randomUUID(), account_id: accountId, contact_id: rahulId, tag_id: hotTagId },
      { id: crypto.randomUUID(), account_id: accountId, contact_id: sanaId, tag_id: vipTagId },
      { id: crypto.randomUUID(), account_id: accountId, contact_id: arunId, tag_id: supportTagId },
    ]);

    const convPriyaId = crypto.randomUUID();
    const convRahulId = crypto.randomUUID();
    const convSanaId = crypto.randomUUID();

    await db.insert(conversations).values([
      {
        id: convPriyaId,
        account_id: accountId,
        user_id: userId,
        contact_id: priyaId,
        channel: 'whatsapp',
        status: 'open',
        priority: 'high',
        unread_count: 2,
        assigned_agent_id: userId,
        last_message_text: 'Can you resend our GST invoice for the 40-seat renewal?',
        last_message_at: minsAgo(4),
        first_inbound_at: minsAgo(25),
        last_inbound_at: minsAgo(4),
        created_at: minsAgo(25),
        updated_at: minsAgo(4),
      },
      {
        id: convRahulId,
        account_id: accountId,
        user_id: userId,
        contact_id: rahulId,
        channel: 'whatsapp',
        status: 'open',
        priority: 'normal',
        unread_count: 1,
        assigned_agent_id: userId,
        last_message_text: 'Order received — sharing our delivery schedule shortly.',
        last_message_at: minsAgo(28),
        first_inbound_at: minsAgo(90),
        last_inbound_at: minsAgo(28),
        created_at: minsAgo(90),
        updated_at: minsAgo(28),
      },
      {
        id: convSanaId,
        account_id: accountId,
        user_id: userId,
        contact_id: sanaId,
        channel: 'instagram',
        status: 'closed',
        priority: 'normal',
        unread_count: 0,
        assigned_agent_id: userId,
        last_message_text: 'Thanks! Received the wholesale price sheet.',
        last_message_at: minsAgo(90),
        first_inbound_at: minsAgo(200),
        last_inbound_at: minsAgo(95),
        last_reply_at: minsAgo(90),
        closed_at: minsAgo(90),
        created_at: minsAgo(200),
        updated_at: minsAgo(90),
      },
    ]);

    await db.insert(messages).values([
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        conversation_id: convPriyaId,
        contact_id: priyaId,
        channel: 'whatsapp',
        sender_type: 'contact',
        message_type: 'text',
        content_type: 'text',
        content_text: 'Hi team, we want to expand from 25 to 40 WhatsApp seats this month.',
        status: 'delivered',
        created_at: minsAgo(25),
        updated_at: minsAgo(25),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        conversation_id: convPriyaId,
        contact_id: priyaId,
        channel: 'whatsapp',
        sender_type: 'agent',
        sender_id: userId,
        message_type: 'text',
        content_type: 'text',
        content_text: 'Happy to help, Priya! I have prepared the updated annual quote.',
        status: 'read',
        created_at: minsAgo(12),
        updated_at: minsAgo(12),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        conversation_id: convPriyaId,
        contact_id: priyaId,
        channel: 'whatsapp',
        sender_type: 'contact',
        message_type: 'text',
        content_type: 'text',
        content_text: 'Can you resend our GST invoice for the 40-seat renewal?',
        status: 'delivered',
        created_at: minsAgo(4),
        updated_at: minsAgo(4),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        conversation_id: convRahulId,
        contact_id: rahulId,
        channel: 'whatsapp',
        sender_type: 'contact',
        message_type: 'text',
        content_type: 'text',
        content_text: 'Order received — sharing our delivery schedule shortly.',
        status: 'delivered',
        created_at: minsAgo(28),
        updated_at: minsAgo(28),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        conversation_id: convSanaId,
        contact_id: sanaId,
        channel: 'instagram',
        sender_type: 'agent',
        sender_id: userId,
        message_type: 'text',
        content_type: 'text',
        content_text: 'Thanks! Received the wholesale price sheet.',
        status: 'read',
        created_at: minsAgo(90),
        updated_at: minsAgo(90),
      },
    ]);

    if (defaultPipeline && newStageId && qualifiedStageId && wonStageId) {
      await db.insert(deals).values([
        {
          id: crypto.randomUUID(),
          account_id: accountId,
          user_id: userId,
          pipeline_id: defaultPipeline.id,
          stage_id: qualifiedStageId,
          contact_id: priyaId,
          conversation_id: convPriyaId,
          title: 'Northstar 40-Seat Expansion',
          value: 4800,
          currency: 'USD',
          status: 'open',
          assigned_to: userId,
          created_at: minsAgo(120),
          updated_at: minsAgo(4),
        },
        {
          id: crypto.randomUUID(),
          account_id: accountId,
          user_id: userId,
          pipeline_id: defaultPipeline.id,
          stage_id: newStageId,
          contact_id: rahulId,
          conversation_id: convRahulId,
          title: 'Menon Distributors Rollout',
          value: 3200,
          currency: 'USD',
          status: 'open',
          assigned_to: userId,
          created_at: minsAgo(90),
          updated_at: minsAgo(28),
        },
        {
          id: crypto.randomUUID(),
          account_id: accountId,
          user_id: userId,
          pipeline_id: defaultPipeline.id,
          stage_id: wonStageId,
          contact_id: sanaId,
          conversation_id: convSanaId,
          title: 'Sana Wholesale Annual Plan',
          value: 6400,
          currency: 'USD',
          status: 'won',
          won_at: minsAgo(60),
          assigned_to: userId,
          created_at: minsAgo(300),
          updated_at: minsAgo(60),
        },
      ]);
    }

    await db.insert(leads).values([
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        user_id: userId,
        contact_id: rahulId,
        conversation_id: convRahulId,
        name: 'Rahul Menon',
        email: 'rahul@menondistributors.example',
        phone: '+91 97410 11832',
        company: 'Menon Distributors',
        channel: 'whatsapp',
        stage: 'qualified',
        score: 84,
        estimated_value: 3200,
        currency: 'USD',
        assigned_to: userId,
        created_at: minsAgo(90),
        updated_at: minsAgo(28),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        user_id: userId,
        contact_id: arunId,
        name: 'Arun Kumar',
        email: 'arun@kumartech.example',
        phone: '+91 99001 60349',
        company: 'Kumar Tech',
        channel: 'facebook',
        stage: 'new',
        score: 62,
        estimated_value: 1900,
        currency: 'USD',
        assigned_to: userId,
        created_at: minsAgo(140),
        updated_at: minsAgo(140),
      },
    ]);

    await db.insert(tasks).values([
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        contact_id: priyaId,
        conversation_id: convPriyaId,
        title: 'Resend GST invoice to Priya Nair',
        description: 'Confirm 40-seat renewal breakdown and attach PDF invoice.',
        status: 'open',
        priority: 'high',
        due_at: hoursAhead(3),
        assigned_to: userId,
        created_by: userId,
        created_at: minsAgo(15),
        updated_at: minsAgo(15),
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        contact_id: arunId,
        title: 'Share wholesale pricing catalog with Kumar Tech',
        status: 'open',
        priority: 'normal',
        due_at: hoursAhead(18),
        assigned_to: userId,
        created_by: userId,
        created_at: minsAgo(45),
        updated_at: minsAgo(45),
      },
    ]);

    await db.insert(products).values([
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        sku: 'WACRM-PRO-40',
        name: 'Multi-Agent Team Pack (40 Seats)',
        category: 'Software Licenses',
        price_usd: 4800,
        unit_price_usd: 120,
        stock_qty: 50,
        available_qty: 50,
        reorder_level: 5,
        availability_status: 'in_stock',
        is_active: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        sku: 'WACRM-ONBOARD',
        name: 'Guided WhatsApp Onboarding',
        category: 'Services',
        price_usd: 750,
        unit_price_usd: 750,
        stock_qty: 20,
        available_qty: 20,
        reorder_level: 2,
        availability_status: 'in_stock',
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    ]);

    await db.insert(quickReplies).values([
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        user_id: userId,
        shortcut: '/welcome',
        title: 'Warm Greeting',
        kind: 'text',
        content: 'Hi there! Thanks for reaching out to our team. How can we help today?',
        content_text: 'Hi there! Thanks for reaching out to our team. How can we help today?',
        category: 'General',
        created_at: now,
        updated_at: now,
      },
      {
        id: crypto.randomUUID(),
        account_id: accountId,
        user_id: userId,
        shortcut: '/pricing',
        title: 'Pricing Overview',
        kind: 'text',
        content: 'We offer Starter, Growth, and Enterprise workspace plans. Happy to share a custom quote!',
        content_text: 'We offer Starter, Growth, and Enterprise workspace plans. Happy to share a custom quote!',
        category: 'Sales',
        created_at: now,
        updated_at: now,
      },
    ]);

    await db.insert(automations).values({
      id: crypto.randomUUID(),
      account_id: accountId,
      user_id: userId,
      name: 'Auto-Tag New Inbound Leads',
      description: 'Automatically tags incoming first-time WhatsApp contacts as Hot Lead.',
      trigger_type: 'first_inbound_message',
      trigger_config: { channel: 'whatsapp' },
      actions: [{ type: 'add_tag', tagName: 'Hot Lead' }],
      is_active: true,
      run_count: 14,
      execution_count: 14,
      last_run_at: minsAgo(28),
      created_at: minsAgo(480),
      updated_at: minsAgo(28),
    });

    await db.insert(notifications).values({
      id: crypto.randomUUID(),
      account_id: accountId,
      user_id: userId,
      title: 'Workspace ready — connect Meta Business when ready',
      body: 'Sample CRM contacts, inbox threads, and pipeline deals are loaded. Visit Channels to connect your live WhatsApp Business account.',
      type: 'system',
      read: false,
      created_at: now,
      updated_at: now,
    });

    return { seeded: true };
  }

  // MySQL fallback
  await ensureSqlSchema();
  const pool = getSqlPool();
  const [rows] = await pool.query<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM contacts WHERE account_id = ?`,
    [accountId],
  );
  if (Number(rows[0]?.cnt ?? 0) > 0) {
    return { seeded: false, reason: 'Workspace already has CRM data' };
  }

  const nowDt = sqlDatetime(now);
  const contactId = crypto.randomUUID();
  const convId = crypto.randomUUID();
  await pool.query(
    `INSERT INTO contacts (id, account_id, user_id, name, phone, phone_normalized, email, company, primary_channel, created_at, updated_at)
     VALUES (?, ?, ?, 'Priya Nair', '+91 98450 42101', '919845042101', 'priya.nair@northstarretail.example', 'Northstar Retail', 'whatsapp', ?, ?)`,
    [contactId, accountId, userId, nowDt, nowDt],
  );
  await pool.query(
    `INSERT INTO conversations (id, account_id, user_id, contact_id, channel, status, unread_count, last_message_text, last_message_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'whatsapp', 'open', 1, 'Can you resend our GST invoice for the 40-seat renewal?', ?, ?, ?)`,
    [convId, accountId, userId, contactId, nowDt, nowDt, nowDt],
  );
  await pool.query(
    `INSERT INTO notifications (id, account_id, user_id, title, body, type, \`read\`, created_at, updated_at)
     VALUES (?, ?, ?, 'Workspace ready — connect Meta Business when ready', 'Sample CRM data is loaded. Connect WhatsApp under Channels when ready.', 'system', ?, ?, ?)`,
    [crypto.randomUUID(), accountId, userId, sqlBool(false), nowDt, nowDt],
  );

  return { seeded: true };
}
