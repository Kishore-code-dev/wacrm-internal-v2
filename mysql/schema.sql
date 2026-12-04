-- WACRM Production SaaS Schema for MySQL 8.0+ Community Edition
-- Generated from src/lib/mysql/schema.ts

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS auth_users (
    id VARCHAR(191) PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(255) NULL,
    email_verified TINYINT(1) NOT NULL DEFAULT 1,
    token_version INT NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_auth_users_email (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_password_resets (
    token_hash VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(191) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    used_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_apr_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounts (
    id VARCHAR(191) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    owner_user_id VARCHAR(191) NULL,
    default_currency VARCHAR(16) NOT NULL DEFAULT 'USD',
    reply_target_minutes INT NOT NULL DEFAULT 15,
    widget_key VARCHAR(128) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS platform_tenants (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    plan VARCHAR(64) NOT NULL DEFAULT 'starter',
    status VARCHAR(32) NOT NULL DEFAULT 'trial',
    monthly_ai_token_limit INT NOT NULL DEFAULT 100000,
    monthly_broadcast_limit INT NOT NULL DEFAULT 1000,
    seat_limit INT NOT NULL DEFAULT 3,
    stripe_customer_id VARCHAR(128) NULL,
    stripe_subscription_id VARCHAR(128) NULL,
    trial_ends_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_pt_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS saas_subscriptions (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    plan_id VARCHAR(64) NOT NULL DEFAULT 'starter',
    status VARCHAR(32) NOT NULL DEFAULT 'trialing',
    stripe_customer_id VARCHAR(128) NULL,
    stripe_subscription_id VARCHAR(128) NULL,
    current_period_end DATETIME(3) NULL,
    trial_ends_at DATETIME(3) NULL,
    cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_sub_account (account_id),
    KEY idx_sub_stripe (stripe_subscription_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stored_media (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    bucket VARCHAR(64) NOT NULL,
    path VARCHAR(512) NOT NULL,
    mime_type VARCHAR(128) NULL,
    data LONGBLOB NOT NULL,
    size_bytes INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_media_bucket_path (bucket, path(255)),
    KEY idx_media_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS profiles (
    id VARCHAR(191) PRIMARY KEY,
    user_id VARCHAR(191) NOT NULL,
    account_id VARCHAR(191) NULL,
    full_name VARCHAR(255) NULL,
    email VARCHAR(255) NOT NULL,
    avatar_url TEXT NULL,
    role VARCHAR(32) NULL,
    account_role VARCHAR(32) NULL,
    beta_features JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_profiles_user (user_id),
    KEY idx_profiles_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS account_members (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'agent',
    full_name VARCHAR(255) NULL,
    email VARCHAR(255) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_member_acc_user (account_id, user_id),
    KEY idx_member_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS account_invitations (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    email VARCHAR(255) NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'agent',
    label VARCHAR(191) NULL,
    token_hash VARCHAR(128) NOT NULL,
    invited_by VARCHAR(191) NULL,
    created_by_user_id VARCHAR(191) NULL,
    expires_at DATETIME(3) NOT NULL,
    accepted_at DATETIME(3) NULL,
    accepted_by VARCHAR(191) NULL,
    accepted_by_user_id VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_inv_token (token_hash),
    KEY idx_inv_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_config (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    phone_number_id VARCHAR(128) NULL,
    waba_id VARCHAR(128) NULL,
    access_token TEXT NULL,
    verify_token VARCHAR(255) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'disconnected',
    webhook_verified TINYINT(1) NOT NULL DEFAULT 0,
    store_inbound_media TINYINT(1) NOT NULL DEFAULT 1,
    mirror_inbound_media TINYINT(1) NOT NULL DEFAULT 1,
    registered_at DATETIME(3) NULL,
    subscribed_apps_at DATETIME(3) NULL,
    last_registration_error TEXT NULL,
    connected_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_wa_cfg_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS channel_connections (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    channel VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'disconnected',
    display_name VARCHAR(255) NULL,
    external_id VARCHAR(191) NULL,
    external_account_id VARCHAR(191) NULL,
    access_token TEXT NULL,
    access_token_encrypted TEXT NULL,
    verify_token_encrypted TEXT NULL,
    app_secret_encrypted TEXT NULL,
    config JSON NULL,
    metadata JSON NULL,
    last_error TEXT NULL,
    token_expires_at DATETIME(3) NULL,
    permissions JSON NULL,
    webhook_subscribed TINYINT(1) NOT NULL DEFAULT 0,
    eligibility_status VARCHAR(64) NULL,
    connected_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_cc_account (account_id),
    UNIQUE KEY uq_cc_account_chan_ext (account_id, channel, external_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tags (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(128) NOT NULL,
    color VARCHAR(32) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_tags_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contacts (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NULL,
    phone VARCHAR(64) NULL,
    phone_normalized VARCHAR(64) NULL,
    email VARCHAR(255) NULL,
    avatar_url TEXT NULL,
    company VARCHAR(255) NULL,
    company_id VARCHAR(191) NULL,
    primary_channel VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
    wa_user_id VARCHAR(128) NULL,
    wa_parent_user_id VARCHAR(128) NULL,
    ig_user_id VARCHAR(128) NULL,
    fb_user_id VARCHAR(128) NULL,
    ig_username VARCHAR(128) NULL,
    fb_profile_name VARCHAR(255) NULL,
    wa_username VARCHAR(128) NULL,
    linked_contact_ids JSON NULL,
    owner_user_id VARCHAR(191) NULL,
    lifecycle_stage VARCHAR(64) NULL,
    archived_at DATETIME(3) NULL,
    custom_fields JSON NULL,
    last_contacted_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_contacts_account (account_id),
    KEY idx_contacts_phone (phone_normalized)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_tags (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NOT NULL,
    tag_id VARCHAR(191) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_contact_tag (contact_id, tag_id),
    KEY idx_ct_tag (tag_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_notes (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    author_id VARCHAR(191) NULL,
    note_text TEXT NULL,
    content TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_cn_contact (contact_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS custom_fields (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(128) NULL,
    field_name VARCHAR(128) NULL,
    field_key VARCHAR(128) NULL,
    field_type VARCHAR(32) NOT NULL DEFAULT 'text',
    options JSON NULL,
    field_options JSON NULL,
    is_required TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_cf_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_custom_values (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NOT NULL,
    field_id VARCHAR(191) NULL,
    custom_field_id VARCHAR(191) NULL,
    value TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ccv_contact (contact_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS conversations (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
    channel_thread_id VARCHAR(191) NULL,
    channel_external_id VARCHAR(191) NULL,
    channel_metadata JSON NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    priority VARCHAR(32) NOT NULL DEFAULT 'normal',
    archived_at DATETIME(3) NULL,
    unread_count INT NOT NULL DEFAULT 0,
    assigned_agent_id VARCHAR(191) NULL,
    ai_enabled TINYINT(1) NOT NULL DEFAULT 1,
    ai_autoreply_disabled TINYINT(1) NOT NULL DEFAULT 0,
    ai_reply_count INT NOT NULL DEFAULT 0,
    ai_handoff_summary TEXT NULL,
    last_message_text TEXT NULL,
    last_message_at DATETIME(3) NULL,
    first_inbound_at DATETIME(3) NULL,
    last_inbound_at DATETIME(3) NULL,
    last_reply_at DATETIME(3) NULL,
    closed_at DATETIME(3) NULL,
    window_expires_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_conv_account (account_id),
    KEY idx_conv_contact (contact_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
    channel_external_id VARCHAR(191) NULL,
    channel_metadata JSON NULL,
    sender_type VARCHAR(32) NOT NULL,
    sender_id VARCHAR(191) NULL,
    message_type VARCHAR(32) NOT NULL DEFAULT 'text',
    content_type VARCHAR(32) NOT NULL DEFAULT 'text',
    content_text TEXT NULL,
    media_url TEXT NULL,
    media_type VARCHAR(128) NULL,
    media_mime_type VARCHAR(128) NULL,
    media_filename VARCHAR(255) NULL,
    template_name VARCHAR(255) NULL,
    message_id VARCHAR(191) NULL,
    wa_message_id VARCHAR(191) NULL,
    external_message_id VARCHAR(191) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'sent',
    error_message TEXT NULL,
    error_code INT NULL,
    error_title TEXT NULL,
    error_details TEXT NULL,
    ai_generated TINYINT(1) NOT NULL DEFAULT 0,
    is_internal TINYINT(1) NOT NULL DEFAULT 0,
    interactive_reply_id VARCHAR(191) NULL,
    interactive_payload JSON NULL,
    metadata JSON NULL,
    reply_to_message_id VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_msg_conv (conversation_id),
    KEY idx_msg_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_reactions (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    message_id VARCHAR(191) NOT NULL,
    conversation_id VARCHAR(191) NOT NULL,
    emoji VARCHAR(32) NOT NULL,
    sender_id VARCHAR(191) NULL,
    sender_type VARCHAR(32) NULL,
    actor_type VARCHAR(32) NULL,
    actor_id VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_mr_msg (message_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS message_templates (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    language VARCHAR(32) NOT NULL DEFAULT 'en_US',
    category VARCHAR(64) NOT NULL DEFAULT 'UTILITY',
    status VARCHAR(32) NOT NULL DEFAULT 'APPROVED',
    header_type VARCHAR(32) NULL,
    header_content TEXT NULL,
    header_handle TEXT NULL,
    header_media_url TEXT NULL,
    components JSON NULL,
    header_text TEXT NULL,
    body_text TEXT NULL,
    footer_text TEXT NULL,
    buttons JSON NULL,
    sample_values JSON NULL,
    meta_template_id VARCHAR(191) NULL,
    rejected_reason TEXT NULL,
    rejection_reason TEXT NULL,
    quality_score VARCHAR(32) NULL,
    submission_error TEXT NULL,
    last_submitted_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_mt_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pipelines (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    is_default TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_pip_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pipeline_stages (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    pipeline_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NOT NULL,
    color VARCHAR(32) NULL,
    position INT NOT NULL DEFAULT 0,
    is_won TINYINT(1) NOT NULL DEFAULT 0,
    is_lost TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ps_pipeline (pipeline_id),
    KEY idx_ps_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS deals (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    pipeline_id VARCHAR(191) NOT NULL,
    stage_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    company_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    value DECIMAL(14,2) NOT NULL DEFAULT 0,
    currency VARCHAR(16) NOT NULL DEFAULT 'USD',
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    assigned_to VARCHAR(191) NULL,
    expected_close_date DATETIME(3) NULL,
    won_at DATETIME(3) NULL,
    lost_at DATETIME(3) NULL,
    closed_at DATETIME(3) NULL,
    lost_reason TEXT NULL,
    notes TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_deals_account (account_id),
    KEY idx_deals_stage (stage_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS broadcasts (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    template_name VARCHAR(255) NULL,
    template_language VARCHAR(32) NULL,
    template_variables JSON NULL,
    audience_filter JSON NULL,
    segment_id VARCHAR(191) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    total_recipients INT NOT NULL DEFAULT 0,
    sent_count INT NOT NULL DEFAULT 0,
    delivered_count INT NOT NULL DEFAULT 0,
    read_count INT NOT NULL DEFAULT 0,
    replied_count INT NOT NULL DEFAULT 0,
    failed_count INT NOT NULL DEFAULT 0,
    scheduled_at DATETIME(3) NULL,
    sent_at DATETIME(3) NULL,
    delivery_locked_at DATETIME(3) NULL,
    delivery_lease_until DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_bc_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS broadcast_recipients (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    broadcast_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    wa_message_id VARCHAR(191) NULL,
    whatsapp_message_id VARCHAR(191) NULL,
    template_params JSON NULL,
    error_message TEXT NULL,
    sent_at DATETIME(3) NULL,
    delivered_at DATETIME(3) NULL,
    read_at DATETIME(3) NULL,
    replied_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_br_broadcast (broadcast_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automations (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    trigger_type VARCHAR(64) NOT NULL,
    trigger_config JSON NULL,
    actions JSON NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    run_count INT NOT NULL DEFAULT 0,
    execution_count INT NOT NULL DEFAULT 0,
    last_run_at DATETIME(3) NULL,
    last_executed_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_auto_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_steps (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    automation_id VARCHAR(191) NOT NULL,
    parent_step_id VARCHAR(191) NULL,
    branch VARCHAR(16) NULL,
    step_order INT NOT NULL DEFAULT 0,
    position INT NOT NULL DEFAULT 0,
    action_type VARCHAR(64) NULL,
    step_type VARCHAR(64) NULL,
    config JSON NULL,
    step_config JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_as_automation (automation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_runs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    automation_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'running',
    context JSON NULL,
    error_message TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ar_automation (automation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_logs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    automation_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    trigger_event VARCHAR(128) NULL,
    steps_executed JSON NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'success',
    details JSON NULL,
    error_message TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_al_account (account_id),
    KEY idx_al_automation (automation_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS automation_pending_executions (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    automation_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    log_id VARCHAR(191) NULL,
    parent_step_id VARCHAR(191) NULL,
    branch VARCHAR(16) NULL,
    step_index INT NOT NULL DEFAULT 0,
    next_step_position INT NOT NULL DEFAULT 0,
    parked_step_id VARCHAR(191) NULL,
    resume_at DATETIME(3) NULL,
    run_at DATETIME(3) NULL,
    claimed_at DATETIME(3) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    payload JSON NULL,
    context JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ape_resume (status, resume_at),
    KEY idx_ape_run (status, run_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flows (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    trigger_type VARCHAR(64) NOT NULL,
    trigger_config JSON NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    entry_node_id VARCHAR(191) NULL,
    execution_count INT NOT NULL DEFAULT 0,
    last_executed_at DATETIME(3) NULL,
    fallback_policy JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_flows_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flow_nodes (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    flow_id VARCHAR(191) NOT NULL,
    node_key VARCHAR(128) NOT NULL,
    node_type VARCHAR(64) NOT NULL,
    config JSON NULL,
    position_x DOUBLE NOT NULL DEFAULT 0,
    position_y DOUBLE NOT NULL DEFAULT 0,
    edges JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_fn_flow (flow_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flow_runs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    flow_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    current_node_key VARCHAR(128) NULL,
    last_prompt_message_id VARCHAR(191) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    context JSON NULL,
    vars JSON NULL,
    reprompt_count INT NOT NULL DEFAULT 0,
    transition_seq INT NOT NULL DEFAULT 0,
    started_at DATETIME(3) NULL,
    last_advanced_at DATETIME(3) NULL,
    completed_at DATETIME(3) NULL,
    ended_at DATETIME(3) NULL,
    end_reason VARCHAR(128) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_fr_flow (flow_id),
    KEY idx_fr_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flow_run_events (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NULL,
    flow_run_id VARCHAR(191) NOT NULL,
    flow_id VARCHAR(191) NULL,
    node_key VARCHAR(128) NULL,
    event_type VARCHAR(64) NOT NULL,
    payload JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_fre_run (flow_run_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lead_signals (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    source_message_id VARCHAR(191) NULL,
    score INT NOT NULL DEFAULT 0,
    confidence DOUBLE NULL,
    intent VARCHAR(64) NULL,
    sentiment VARCHAR(32) NULL,
    urgency VARCHAR(32) NULL,
    qualification VARCHAR(64) NULL,
    moderation_flag TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'new',
    recommended_action TEXT NULL,
    summary TEXT NULL,
    signals JSON NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ls_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS content_assets (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    created_by VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    type VARCHAR(64) NULL,
    asset_type VARCHAR(64) NULL,
    channel VARCHAR(32) NULL,
    prompt TEXT NULL,
    body LONGTEXT NULL,
    content_text LONGTEXT NULL,
    media_url TEXT NULL,
    provider VARCHAR(64) NULL,
    model VARCHAR(128) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    estimated_cost_usd DECIMAL(12,6) NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ca_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS campaigns (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NOT NULL,
    objective VARCHAR(128) NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    approval_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    approved_by VARCHAR(191) NULL,
    approved_at DATETIME(3) NULL,
    audience_segment_id VARCHAR(191) NULL,
    audience_count INT NOT NULL DEFAULT 0,
    budget_usd DECIMAL(12,2) NULL,
    spent_usd DECIMAL(12,2) NOT NULL DEFAULT 0,
    leads_count INT NOT NULL DEFAULT 0,
    qualified_enquiries INT NOT NULL DEFAULT 0,
    conversions INT NOT NULL DEFAULT 0,
    attributed_revenue DECIMAL(14,2) NOT NULL DEFAULT 0,
    start_date DATETIME(3) NULL,
    end_date DATETIME(3) NULL,
    schedule_at DATETIME(3) NULL,
    content_text LONGTEXT NULL,
    content JSON NULL,
    metrics JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_camp_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_configs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    created_by VARCHAR(191) NULL,
    provider VARCHAR(64) NOT NULL DEFAULT 'gemini',
    model VARCHAR(128) NOT NULL DEFAULT 'gemini-2.5-flash',
    base_url TEXT NULL,
    api_key TEXT NULL,
    system_prompt TEXT NULL,
    temperature DOUBLE NOT NULL DEFAULT 0.4,
    max_tokens INT NOT NULL DEFAULT 600,
    max_context_messages INT NOT NULL DEFAULT 20,
    max_output_tokens INT NOT NULL DEFAULT 512,
    max_replies_per_conversation INT NOT NULL DEFAULT 5,
    auto_reply_max_per_conversation INT NOT NULL DEFAULT 5,
    handoff_agent_id VARCHAR(191) NULL,
    embeddings_api_key TEXT NULL,
    cheap_provider VARCHAR(64) NULL,
    cheap_model VARCHAR(128) NULL,
    cheap_base_url TEXT NULL,
    cheap_api_key TEXT NULL,
    enable_response_cache TINYINT(1) NOT NULL DEFAULT 1,
    response_cache_ttl_seconds INT NOT NULL DEFAULT 3600,
    monthly_token_budget INT NULL,
    monthly_request_budget INT NULL,
    fallback_provider VARCHAR(64) NULL,
    fallback_model VARCHAR(128) NULL,
    fallback_base_url TEXT NULL,
    fallback_api_key TEXT NULL,
    blocked_terms JSON NULL,
    company_profile TEXT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    auto_reply_enabled TINYINT(1) NOT NULL DEFAULT 0,
    handoff_keywords JSON NULL,
    fallback_message TEXT NULL,
    cost_settings JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_aicfg_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    created_by VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    source_type VARCHAR(64) NOT NULL DEFAULT 'text',
    content LONGTEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'ready',
    chunk_count INT NOT NULL DEFAULT 0,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_aikd_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    document_id VARCHAR(191) NOT NULL,
    chunk_index INT NOT NULL DEFAULT 0,
    content LONGTEXT NOT NULL,
    embedding JSON NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_aikc_doc (document_id),
    KEY idx_aikc_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_usage_log (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    mode VARCHAR(32) NULL,
    task_type VARCHAR(64) NULL,
    provider VARCHAR(64) NULL,
    model VARCHAR(128) NULL,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    total_tokens INT NOT NULL DEFAULT 0,
    estimated_cost_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
    cache_hit TINYINT(1) NOT NULL DEFAULT 0,
    feature VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_aiul_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_response_cache (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    cache_key VARCHAR(255) NOT NULL,
    prompt_hash VARCHAR(128) NULL,
    task_type VARCHAR(64) NULL,
    provider VARCHAR(64) NULL,
    model VARCHAR(128) NULL,
    response_text LONGTEXT NOT NULL,
    response_json JSON NULL,
    prompt_tokens INT NOT NULL DEFAULT 0,
    completion_tokens INT NOT NULL DEFAULT 0,
    hit_count INT NOT NULL DEFAULT 0,
    last_hit_at DATETIME(3) NULL,
    expires_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_airc_acc_key (account_id, cache_key),
    KEY idx_airc_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    actor_user_id VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NULL,
    type VARCHAR(64) NOT NULL DEFAULT 'system',
    `read` TINYINT(1) NOT NULL DEFAULT 0,
    read_at DATETIME(3) NULL,
    conversation_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    data JSON NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_notif_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_presence (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'online',
    last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_mp_acc_user (account_id, user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_keys (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NOT NULL,
    key_prefix VARCHAR(32) NOT NULL,
    key_hash VARCHAR(128) NOT NULL,
    scopes JSON NULL,
    last_used_at DATETIME(3) NULL,
    expires_at DATETIME(3) NULL,
    revoked_at DATETIME(3) NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_ak_hash (key_hash),
    KEY idx_ak_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    created_by VARCHAR(191) NULL,
    url TEXT NOT NULL,
    secret TEXT NULL,
    secret_encrypted TEXT NULL,
    events JSON NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_delivery_at DATETIME(3) NULL,
    failure_count INT NOT NULL DEFAULT 0,
    consecutive_failures INT NOT NULL DEFAULT 0,
    disabled_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_we_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS webhook_receipts (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    provider VARCHAR(64) NULL,
    channel VARCHAR(32) NULL,
    external_event_id VARCHAR(255) NULL,
    event_key VARCHAR(255) NULL,
    payload_kind VARCHAR(64) NULL,
    payload_hash VARCHAR(128) NULL,
    received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    processed_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_wr_provider_event (provider, external_event_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pending_message_statuses (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    wamid VARCHAR(191) NOT NULL,
    status VARCHAR(32) NOT NULL,
    error_code INT NULL,
    error_title TEXT NULL,
    error_details TEXT NULL,
    status_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_pms_wamid (wamid)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leads (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    company_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    deal_id VARCHAR(191) NULL,
    discovery_job_id VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    role_title VARCHAR(128) NULL,
    email VARCHAR(255) NULL,
    phone VARCHAR(64) NULL,
    company VARCHAR(255) NULL,
    industry VARCHAR(128) NULL,
    location VARCHAR(128) NULL,
    source VARCHAR(64) NULL,
    source_platform VARCHAR(64) NULL,
    connected_account_id VARCHAR(191) NULL,
    external_event_id VARCHAR(191) NULL,
    enquiry_details JSON NULL,
    channel VARCHAR(32) NULL,
    stage VARCHAR(32) NOT NULL DEFAULT 'new',
    score INT NOT NULL DEFAULT 0,
    score_reasons JSON NULL,
    qualification_summary TEXT NULL,
    tags JSON NULL,
    ai_generated TINYINT(1) NOT NULL DEFAULT 0,
    estimated_value DECIMAL(14,2) NULL,
    currency VARCHAR(16) NOT NULL DEFAULT 'USD',
    assigned_to VARCHAR(191) NULL,
    notes TEXT NULL,
    metadata JSON NULL,
    last_contacted_at DATETIME(3) NULL,
    converted_deal_id VARCHAR(191) NULL,
    converted_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_leads_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lead_discovery_jobs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NULL,
    query TEXT NULL,
    industry VARCHAR(128) NULL,
    company_size VARCHAR(64) NULL,
    location VARCHAR(128) NULL,
    keywords JSON NULL,
    provider VARCHAR(64) NULL,
    source_provider VARCHAR(64) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    results_count INT NOT NULL DEFAULT 0,
    discovered_count INT NOT NULL DEFAULT 0,
    qualified_count INT NOT NULL DEFAULT 0,
    provider_configured TINYINT(1) NOT NULL DEFAULT 0,
    notice TEXT NULL,
    results JSON NULL,
    error_message TEXT NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ldj_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lead_scoring_rules (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NOT NULL,
    field VARCHAR(64) NOT NULL,
    operator VARCHAR(32) NOT NULL,
    match_value VARCHAR(255) NOT NULL,
    points INT NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_lsr_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    lead_id VARCHAR(191) NULL,
    deal_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    campaign_id VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    priority VARCHAR(32) NOT NULL DEFAULT 'medium',
    due_at DATETIME(3) NULL,
    snoozed_until DATETIME(3) NULL,
    completed_at DATETIME(3) NULL,
    escalated TINYINT(1) NOT NULL DEFAULT 0,
    escalated_at DATETIME(3) NULL,
    ai_followup_draft TEXT NULL,
    assigned_to VARCHAR(191) NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_tasks_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS segments (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    created_by VARCHAR(191) NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    filters JSON NULL,
    criteria JSON NULL,
    contact_count INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_seg_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS marketing_strategies (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    created_by VARCHAR(191) NULL,
    title VARCHAR(255) NOT NULL,
    objective TEXT NULL,
    summary TEXT NULL,
    target_audience TEXT NULL,
    channels JSON NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    action_items JSON NULL,
    action_plan JSON NULL,
    ai_generated TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ms_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_recommendations (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    title VARCHAR(255) NOT NULL,
    summary TEXT NULL,
    rationale TEXT NULL,
    category VARCHAR(64) NULL,
    priority VARCHAR(32) NOT NULL DEFAULT 'medium',
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    suggested_action_type VARCHAR(64) NULL,
    suggested_payload JSON NULL,
    action_payload JSON NULL,
    impact_label VARCHAR(128) NULL,
    ai_generated TINYINT(1) NOT NULL DEFAULT 1,
    feedback JSON NULL,
    acted_by VARCHAR(191) NULL,
    acted_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_airec_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_workforce_tasks (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    task_type VARCHAR(64) NULL,
    prompt TEXT NOT NULL,
    intent VARCHAR(128) NULL,
    action_plan JSON NULL,
    executed_tools JSON NULL,
    result_summary TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'completed',
    ai_generated TINYINT(1) NOT NULL DEFAULT 1,
    result JSON NULL,
    feedback JSON NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_aiwt_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    actor_user_id VARCHAR(191) NULL,
    actor_role VARCHAR(32) NULL,
    action VARCHAR(128) NOT NULL,
    entity_type VARCHAR(64) NULL,
    entity_id VARCHAR(191) NULL,
    target_type VARCHAR(64) NULL,
    target_id VARCHAR(191) NULL,
    summary TEXT NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_audit_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_merge_history (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    primary_contact_id VARCHAR(191) NOT NULL,
    merged_contact_id VARCHAR(191) NOT NULL,
    merged_snapshot JSON NULL,
    merged_data JSON NULL,
    confidence VARCHAR(64) NULL,
    reason TEXT NULL,
    merged_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_cmh_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS social_posts (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    connection_id VARCHAR(191) NULL,
    external_post_id VARCHAR(191) NULL,
    title VARCHAR(255) NULL,
    caption TEXT NULL,
    media_url TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'draft',
    scheduled_at DATETIME(3) NULL,
    published_at DATETIME(3) NULL,
    likes_count INT NOT NULL DEFAULT 0,
    comments_count INT NOT NULL DEFAULT 0,
    shares_count INT NOT NULL DEFAULT 0,
    reach_count INT NOT NULL DEFAULT 0,
    metrics JSON NULL,
    created_by VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_sp_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS social_comments (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    post_id VARCHAR(191) NULL,
    channel VARCHAR(32) NOT NULL,
    external_post_id VARCHAR(191) NULL,
    external_comment_id VARCHAR(191) NULL,
    author_external_id VARCHAR(191) NULL,
    author_name VARCHAR(255) NULL,
    author_handle VARCHAR(128) NULL,
    comment_text TEXT NULL,
    body TEXT NULL,
    reply_text TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    sentiment VARCHAR(32) NULL,
    replied_at DATETIME(3) NULL,
    replied_by VARCHAR(191) NULL,
    contact_id VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_sc_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS companies (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) NULL,
    industry VARCHAR(128) NULL,
    size VARCHAR(64) NULL,
    location VARCHAR(255) NULL,
    employee_band VARCHAR(64) NULL,
    annual_revenue_usd DECIMAL(16,2) NULL,
    owner_user_id VARCHAR(191) NULL,
    relationship_health VARCHAR(64) NOT NULL DEFAULT 'healthy',
    contacts_links JSON NULL,
    contracts JSON NULL,
    website VARCHAR(255) NULL,
    phone VARCHAR(64) NULL,
    email VARCHAR(255) NULL,
    address TEXT NULL,
    health_score INT NULL,
    notes TEXT NULL,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_comp_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    sku VARCHAR(128) NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(128) NULL,
    brand VARCHAR(128) NULL,
    model VARCHAR(128) NULL,
    specs JSON NULL,
    keywords JSON NULL,
    description TEXT NULL,
    price_usd DECIMAL(14,2) NOT NULL DEFAULT 0,
    unit_price_usd DECIMAL(14,2) NOT NULL DEFAULT 0,
    cost_price_usd DECIMAL(14,2) NULL,
    currency VARCHAR(16) NOT NULL DEFAULT 'USD',
    stock_qty INT NOT NULL DEFAULT 0,
    reserved_qty INT NOT NULL DEFAULT 0,
    available_qty INT NOT NULL DEFAULT 0,
    reorder_level INT NOT NULL DEFAULT 5,
    supplier_name VARCHAR(255) NULL,
    lead_time_days INT NULL,
    availability_status VARCHAR(32) NOT NULL DEFAULT 'in_stock',
    restocked_at DATETIME(3) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    metadata JSON NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_prod_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_requirements (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    company_id VARCHAR(191) NULL,
    product_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    channel VARCHAR(32) NULL,
    title VARCHAR(255) NOT NULL,
    product_category VARCHAR(128) NULL,
    brand_preference VARCHAR(128) NULL,
    requested_specs JSON NULL,
    quantity INT NOT NULL DEFAULT 1,
    desired_qty INT NOT NULL DEFAULT 1,
    max_budget_usd DECIMAL(14,2) NULL,
    urgency VARCHAR(32) NOT NULL DEFAULT 'medium',
    status VARCHAR(64) NOT NULL DEFAULT 'detected',
    reason_unavailable TEXT NULL,
    memory_source VARCHAR(64) NULL,
    source_quote TEXT NULL,
    confidence DOUBLE NULL,
    confidence_score DOUBLE NULL,
    verified_by VARCHAR(191) NULL,
    verified_at DATETIME(3) NULL,
    assigned_to VARCHAR(191) NULL,
    audit_history JSON NULL,
    edit_history JSON NULL,
    notes TEXT NULL,
    needed_by DATETIME(3) NULL,
    desired_by DATETIME(3) NULL,
    expires_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_creq_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recovery_opportunities (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    company_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    requirement_id VARCHAR(191) NULL,
    product_id VARCHAR(191) NULL,
    channel VARCHAR(32) NULL,
    match_type VARCHAR(64) NULL,
    match_score INT NOT NULL DEFAULT 0,
    match_reason TEXT NULL,
    status VARCHAR(64) NOT NULL DEFAULT 'pending_verification',
    trigger_event VARCHAR(128) NULL,
    estimated_value_usd DECIMAL(14,2) NULL,
    inventory_available_qty INT NULL,
    inventory_verified_at DATETIME(3) NULL,
    prepared_message TEXT NULL,
    suggested_message TEXT NULL,
    assigned_to VARCHAR(191) NULL,
    approved_by VARCHAR(191) NULL,
    approved_at DATETIME(3) NULL,
    contacted_at DATETIME(3) NULL,
    converted_deal_id VARCHAR(191) NULL,
    lost_reason TEXT NULL,
    expires_at DATETIME(3) NULL,
    idempotency_key VARCHAR(191) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_ropp_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS after_sales_records (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    contact_id VARCHAR(191) NULL,
    company_id VARCHAR(191) NULL,
    product_id VARCHAR(191) NULL,
    deal_id VARCHAR(191) NULL,
    conversation_id VARCHAR(191) NULL,
    record_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    priority VARCHAR(32) NOT NULL DEFAULT 'medium',
    purchase_value_usd DECIMAL(14,2) NULL,
    warranty_expires_at DATETIME(3) NULL,
    next_service_at DATETIME(3) NULL,
    assigned_to VARCHAR(191) NULL,
    csat_score INT NULL,
    resolution_notes TEXT NULL,
    resolved_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_asr_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quick_replies (
    id VARCHAR(191) PRIMARY KEY,
    account_id VARCHAR(191) NOT NULL,
    user_id VARCHAR(191) NULL,
    shortcut VARCHAR(64) NULL,
    title VARCHAR(255) NOT NULL,
    kind VARCHAR(32) NOT NULL DEFAULT 'text',
    content TEXT NULL,
    content_text TEXT NULL,
    interactive_payload JSON NULL,
    category VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_qr_account (account_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
