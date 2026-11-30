-- mysql_schema/001_core_tables.sql
-- MySQL 8.0+ compatible schema for wacrm
-- Run: mysql -u wacrm -p wacrm < mysql_schema/001_core_tables.sql

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================
-- accounts
-- ============================================================
CREATE TABLE `accounts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `name` VARCHAR(255) NOT NULL,
  `default_currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- profiles (users)
-- ============================================================
CREATE TABLE `profiles` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `user_id` CHAR(36) NOT NULL,
  `full_name` VARCHAR(255),
  `email` VARCHAR(255) NOT NULL,
  `avatar_url` VARCHAR(500),
  `role` VARCHAR(50),
  `beta_features` JSON NOT NULL DEFAULT (JSON_ARRAY()),
  `account_id` CHAR(36),
  `account_role` ENUM('owner','admin','agent','viewer') DEFAULT 'viewer',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_profiles_user_id` (`user_id`),
  KEY `idx_profiles_account_id` (`account_id`),
  CONSTRAINT `fk_profiles_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- sessions (for JWT auth)
-- ============================================================
CREATE TABLE `sessions` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `user_id` CHAR(36) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME(6) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_sessions_token_hash` (`token_hash`),
  KEY `idx_sessions_user_id` (`user_id`),
  KEY `idx_sessions_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- contacts
-- ============================================================
CREATE TABLE `contacts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `phone` VARCHAR(50) NOT NULL DEFAULT '',
  `name` VARCHAR(255),
  `email` VARCHAR(255),
  `avatar_url` VARCHAR(500),
  `ig_user_id` VARCHAR(100),
  `fb_user_id` VARCHAR(100),
  `primary_channel` ENUM('whatsapp','instagram','facebook') NOT NULL DEFAULT 'whatsapp',
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_contacts_account_phone` (`account_id`, `phone`),
  KEY `idx_contacts_account_ig` (`account_id`, `ig_user_id`),
  KEY `idx_contacts_account_fb` (`account_id`, `fb_user_id`),
  CONSTRAINT `fk_contacts_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- conversations
-- ============================================================
CREATE TABLE `conversations` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `contact_id` CHAR(36) NOT NULL,
  `channel` ENUM('whatsapp','instagram','facebook') NOT NULL DEFAULT 'whatsapp',
  `channel_external_id` VARCHAR(255),
  `channel_metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `status` ENUM('open','closed','snoozed') NOT NULL DEFAULT 'open',
  `last_message_text` TEXT,
  `last_message_at` DATETIME(6),
  `unread_count` INT NOT NULL DEFAULT 0,
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_conversations_account_contact` (`account_id`, `contact_id`),
  KEY `idx_conversations_account_channel` (`account_id`, `channel`),
  KEY `idx_conversations_channel_external` (`account_id`, `channel`, `channel_external_id`),
  CONSTRAINT `fk_conversations_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_conversations_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- messages
-- ============================================================
CREATE TABLE `messages` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `conversation_id` CHAR(36) NOT NULL,
  `channel` ENUM('whatsapp','instagram','facebook') NOT NULL DEFAULT 'whatsapp',
  `channel_external_id` VARCHAR(255),
  `channel_metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `sender_type` ENUM('customer','agent','system') NOT NULL,
  `sender_id` CHAR(36),
  `content_type` ENUM('text','image','video','document','audio','template','interactive','location','contact','sticker','reaction','unsupported') NOT NULL DEFAULT 'text',
  `content_text` TEXT,
  `media_url` VARCHAR(1000),
  `filename` VARCHAR(255),
  `message_id` VARCHAR(255),
  `status` ENUM('pending','sent','delivered','read','failed') NOT NULL DEFAULT 'pending',
  `reply_to_message_id` CHAR(36),
  `template_name` VARCHAR(255),
  `interactive_payload` JSON,
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_messages_conversation` (`conversation_id`),
  KEY `idx_messages_channel_external` (`conversation_id`, `channel`, `channel_external_id`),
  CONSTRAINT `fk_messages_conversation` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_messages_reply` FOREIGN KEY (`reply_to_message_id`) REFERENCES `messages`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- whatsapp_config
-- ============================================================
CREATE TABLE `whatsapp_config` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `phone_number_id` VARCHAR(100) NOT NULL,
  `business_account_id` VARCHAR(100) NOT NULL,
  `access_token_encrypted` TEXT NOT NULL,
  `verify_token_encrypted` TEXT,
  `app_secret_encrypted` TEXT,
  `webhook_url` VARCHAR(500),
  `is_primary` BOOLEAN NOT NULL DEFAULT TRUE,
  `status` ENUM('connected','disconnected','error') NOT NULL DEFAULT 'disconnected',
  `last_error` TEXT,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_whatsapp_config_account_phone` (`account_id`, `phone_number_id`),
  CONSTRAINT `fk_whatsapp_config_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- channel_connections (multi-channel from migration 061)
-- ============================================================
CREATE TABLE `channel_connections` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `channel` ENUM('whatsapp','instagram','facebook') NOT NULL,
  `status` ENUM('connected','disconnected','error') NOT NULL DEFAULT 'disconnected',
  `display_name` VARCHAR(255),
  `external_id` VARCHAR(255),
  `external_account_id` VARCHAR(255),
  `access_token_encrypted` TEXT,
  `verify_token_encrypted` TEXT,
  `app_secret_encrypted` TEXT,
  `config` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `last_error` TEXT,
  `connected_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_channel_conn_account_channel_ext` (`account_id`, `channel`, `external_id`),
  KEY `idx_channel_conn_account_channel` (`account_id`, `channel`),
  KEY `idx_channel_conn_external` (`channel`, `external_id`),
  CONSTRAINT `fk_channel_conn_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- ai_configs
-- ============================================================
CREATE TABLE `ai_configs` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `provider` ENUM('openai','anthropic','openai_compatible') NOT NULL DEFAULT 'openai',
  `model` VARCHAR(100) NOT NULL DEFAULT 'gpt-4o-mini',
  `base_url` VARCHAR(500),
  `api_key_encrypted` TEXT,
  `system_prompt` TEXT,
  `temperature` DECIMAL(3,2) NOT NULL DEFAULT 0.30,
  `max_tokens` INT NOT NULL DEFAULT 512,
  -- Cost optimization (from migration 062)
  `cheap_provider` ENUM('openai','anthropic','openai_compatible'),
  `cheap_model` VARCHAR(100),
  `cheap_base_url` VARCHAR(500),
  `cheap_api_key_encrypted` TEXT,
  `enable_response_cache` BOOLEAN NOT NULL DEFAULT TRUE,
  `response_cache_ttl_seconds` INT NOT NULL DEFAULT 3600,
  `monthly_token_budget` BIGINT,
  `monthly_request_budget` BIGINT,
  `max_context_messages` INT NOT NULL DEFAULT 20,
  `max_output_tokens` INT NOT NULL DEFAULT 512,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_configs_account` (`account_id`),
  CONSTRAINT `fk_ai_configs_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- ai_usage_log
-- ============================================================
CREATE TABLE `ai_usage_log` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36),
  `provider` VARCHAR(50) NOT NULL,
  `model` VARCHAR(100) NOT NULL,
  `task_type` VARCHAR(50) NOT NULL DEFAULT 'reply',
  `prompt_tokens` INT NOT NULL DEFAULT 0,
  `completion_tokens` INT NOT NULL DEFAULT 0,
  `total_tokens` INT NOT NULL DEFAULT 0,
  `estimated_cost_usd` DECIMAL(12,6) NOT NULL DEFAULT 0.000000,
  `cache_hit` BOOLEAN NOT NULL DEFAULT FALSE,
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_ai_usage_account_task_created` (`account_id`, `task_type`, `created_at` DESC),
  CONSTRAINT `fk_ai_usage_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- ai_response_cache (from migration 062)
-- ============================================================
CREATE TABLE `ai_response_cache` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `cache_key` VARCHAR(500) NOT NULL,
  `task_type` VARCHAR(50) NOT NULL DEFAULT 'reply',
  `provider` VARCHAR(50),
  `model` VARCHAR(100),
  `response_text` TEXT NOT NULL,
  `response_json` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `prompt_tokens` INT NOT NULL DEFAULT 0,
  `completion_tokens` INT NOT NULL DEFAULT 0,
  `expires_at` DATETIME(6) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `last_hit_at` DATETIME(6),
  `hit_count` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ai_cache_account_key` (`account_id`, `cache_key`),
  KEY `idx_ai_cache_expires` (`expires_at`),
  KEY `idx_ai_cache_account_task` (`account_id`, `task_type`),
  CONSTRAINT `fk_ai_cache_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- lead_signals (from migration 062)
-- ============================================================
CREATE TABLE `lead_signals` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `contact_id` CHAR(36),
  `conversation_id` CHAR(36),
  `source_message_id` CHAR(36),
  `intent` VARCHAR(100) NOT NULL,
  `score` INT NOT NULL DEFAULT 0,
  `confidence` DECIMAL(4,3) NOT NULL DEFAULT 0.000,
  `qualification` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `recommended_action` VARCHAR(100),
  `created_by` VARCHAR(50) NOT NULL DEFAULT 'system',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_lead_signals_account_created` (`account_id`, `created_at` DESC),
  KEY `idx_lead_signals_contact_created` (`contact_id`, `created_at` DESC),
  KEY `idx_lead_signals_conv_created` (`conversation_id`, `created_at` DESC),
  CONSTRAINT `fk_lead_signals_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_lead_signals_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_lead_signals_conv` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_lead_signals_msg` FOREIGN KEY (`source_message_id`) REFERENCES `messages`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- content_assets (from migration 062)
-- ============================================================
CREATE TABLE `content_assets` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `created_by` CHAR(36),
  `type` ENUM('caption','description','image','thumbnail','campaign_pack') NOT NULL,
  `title` VARCHAR(500),
  `prompt` TEXT,
  `content_text` TEXT,
  `media_url` VARCHAR(1000),
  `provider` VARCHAR(50),
  `model` VARCHAR(100),
  `status` ENUM('draft','approved','archived','failed') NOT NULL DEFAULT 'draft',
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `estimated_cost_usd` DECIMAL(12,6) NOT NULL DEFAULT 0.000000,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_content_assets_account_created` (`account_id`, `created_at` DESC),
  KEY `idx_content_assets_account_type_status` (`account_id`, `type`, `status`),
  CONSTRAINT `fk_content_assets_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_content_assets_created_by` FOREIGN KEY (`created_by`) REFERENCES `profiles`(`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- pipelines, stages, deals
-- ============================================================
CREATE TABLE `pipelines` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `is_default` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_pipelines_account` (`account_id`),
  CONSTRAINT `fk_pipelines_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `stages` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `pipeline_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `position` INT NOT NULL DEFAULT 0,
  `color` VARCHAR(7),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_stages_pipeline` (`pipeline_id`),
  CONSTRAINT `fk_stages_pipeline` FOREIGN KEY (`pipeline_id`) REFERENCES `pipelines`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `deals` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `pipeline_id` CHAR(36) NOT NULL,
  `stage_id` CHAR(36) NOT NULL,
  `contact_id` CHAR(36),
  `name` VARCHAR(255) NOT NULL,
  `value` DECIMAL(19,4) NOT NULL DEFAULT 0.0000,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `probability` INT NOT NULL DEFAULT 50,
  `expected_close_date` DATE,
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_deals_account_stage` (`account_id`, `stage_id`),
  KEY `idx_deals_contact` (`contact_id`),
  CONSTRAINT `fk_deals_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_deals_pipeline` FOREIGN KEY (`pipeline_id`) REFERENCES `pipelines`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_deals_stage` FOREIGN KEY (`stage_id`) REFERENCES `stages`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_deals_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- broadcasts
-- ============================================================
CREATE TABLE `broadcasts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `status` ENUM('draft','scheduled','sending','sent','failed','cancelled') NOT NULL DEFAULT 'draft',
  `channel` ENUM('whatsapp','instagram','facebook') NOT NULL DEFAULT 'whatsapp',
  `template_name` VARCHAR(255),
  `content_text` TEXT,
  `media_url` VARCHAR(1000),
  `scheduled_at` DATETIME(6),
  `sent_at` DATETIME(6),
  `completed_at` DATETIME(6),
  `total_recipients` INT NOT NULL DEFAULT 0,
  `sent_count` INT NOT NULL DEFAULT 0,
  `delivered_count` INT NOT NULL DEFAULT 0,
  `read_count` INT NOT NULL DEFAULT 0,
  `failed_count` INT NOT NULL DEFAULT 0,
  `metadata` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_broadcasts_account_status` (`account_id`, `status`),
  CONSTRAINT `fk_broadcasts_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `broadcast_recipients` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `broadcast_id` CHAR(36) NOT NULL,
  `contact_id` CHAR(36) NOT NULL,
  `status` ENUM('pending','sent','delivered','read','failed') NOT NULL DEFAULT 'pending',
  `message_id` VARCHAR(255),
  `error` TEXT,
  `sent_at` DATETIME(6),
  `delivered_at` DATETIME(6),
  `read_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_br_broadcast` (`broadcast_id`),
  KEY `idx_br_contact` (`contact_id`),
  CONSTRAINT `fk_br_broadcast` FOREIGN KEY (`broadcast_id`) REFERENCES `broadcasts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_br_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- tags
-- ============================================================
CREATE TABLE `tags` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `color` VARCHAR(7),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tags_account_name` (`account_id`, `name`),
  CONSTRAINT `fk_tags_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `contact_tags` (
  `contact_id` CHAR(36) NOT NULL,
  `tag_id` CHAR(36) NOT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`contact_id`, `tag_id`),
  CONSTRAINT `fk_ct_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ct_tag` FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- templates (WhatsApp message templates)
-- ============================================================
CREATE TABLE `templates` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `language` VARCHAR(10) NOT NULL DEFAULT 'en_US',
  `category` ENUM('marketing','utility','authentication') NOT NULL DEFAULT 'utility',
  `status` ENUM('draft','pending','approved','rejected','paused') NOT NULL DEFAULT 'draft',
  `components` JSON NOT NULL,
  `meta_template_id` VARCHAR(100),
  `rejected_reason` TEXT,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_templates_account_name_lang` (`account_id`, `name`, `language`),
  CONSTRAINT `fk_templates_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- automations
-- ============================================================
CREATE TABLE `automations` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `trigger` JSON NOT NULL,
  `steps` JSON NOT NULL,
  `status` ENUM('active','paused','draft') NOT NULL DEFAULT 'draft',
  `run_count` INT NOT NULL DEFAULT 0,
  `last_run_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_automations_account_status` (`account_id`, `status`),
  CONSTRAINT `fk_automations_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- flows
-- ============================================================
CREATE TABLE `flows` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `definition` JSON NOT NULL,
  `status` ENUM('active','paused','draft') NOT NULL DEFAULT 'draft',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_flows_account_status` (`account_id`, `status`),
  CONSTRAINT `fk_flows_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `flow_runs` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `flow_id` CHAR(36) NOT NULL,
  `contact_id` CHAR(36) NOT NULL,
  `conversation_id` CHAR(36),
  `status` ENUM('active','completed','paused','failed','paused_by_agent') NOT NULL DEFAULT 'active',
  `current_node` VARCHAR(100),
  `variables` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `started_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `ended_at` DATETIME(6),
  `end_reason` VARCHAR(100),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_flow_runs_account_status` (`account_id`, `status`),
  KEY `idx_flow_runs_contact` (`contact_id`),
  CONSTRAINT `fk_flow_runs_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_flow_runs_flow` FOREIGN KEY (`flow_id`) REFERENCES `flows`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_flow_runs_contact` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_flow_runs_conv` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- member_presence (for realtime)
-- ============================================================
CREATE TABLE `member_presence` (
  `user_id` CHAR(36) NOT NULL,
  `account_id` CHAR(36) NOT NULL,
  `status` ENUM('online','away','offline') NOT NULL DEFAULT 'offline',
  `last_seen_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`user_id`, `account_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- notifications
-- ============================================================
CREATE TABLE `notifications` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `type` VARCHAR(50) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` TEXT,
  `data` JSON NOT NULL DEFAULT (JSON_OBJECT()),
  `read` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_notifications_user_read` (`user_id`, `read`),
  KEY `idx_notifications_account_created` (`account_id`, `created_at` DESC),
  CONSTRAINT `fk_notifications_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- api_keys (for public API)
-- ============================================================
CREATE TABLE `api_keys` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `key_hash` CHAR(64) NOT NULL,
  `prefix` VARCHAR(20) NOT NULL,
  `scopes` JSON NOT NULL DEFAULT (JSON_ARRAY()),
  `last_used_at` DATETIME(6),
  `expires_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_api_keys_hash` (`key_hash`),
  KEY `idx_api_keys_account` (`account_id`),
  CONSTRAINT `fk_api_keys_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- webhook_endpoints
-- ============================================================
CREATE TABLE `webhook_endpoints` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `account_id` CHAR(36) NOT NULL,
  `url` VARCHAR(500) NOT NULL,
  `events` JSON NOT NULL DEFAULT (JSON_ARRAY()),
  `secret` VARCHAR(100),
  `status` ENUM('active','paused','failed') NOT NULL DEFAULT 'active',
  `failure_count` INT NOT NULL DEFAULT 0,
  `last_failure_at` DATETIME(6),
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_webhooks_account` (`account_id`),
  CONSTRAINT `fk_webhooks_account` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- Triggers for updated_at (MySQL handles ON UPDATE automatically)
-- ============================================================

-- ============================================================
-- Default data (run after schema)
-- ============================================================
-- INSERT INTO accounts (id, name) VALUES ('00000000-0000-0000-0000-000000000001', 'Local Workspace');
-- INSERT INTO profiles (user_id, email, account_id, account_role, full_name) 
-- VALUES ('00000000-0000-0000-0000-000000000000', 'local@localhost', '00000000-0000-0000-0000-000000000001', 'owner', 'Local User');