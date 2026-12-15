-- Conversations between a client, the portal assistant and the agency's team.
-- Replaces the earlier one-question enquiries.

DROP TABLE IF EXISTS enquiries;

CREATE TABLE conversations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  -- assistant: answered by the portal assistant. waiting: handed to the team, no reply yet. answered: the team replied. closed: ended.
  status ENUM('assistant','waiting','answered','closed') NOT NULL DEFAULT 'assistant',
  service_id VARCHAR(64) NULL,
  client_unread INT UNSIGNED NOT NULL DEFAULT 0,
  last_message_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_conversations_tenant_status (tenant_id, status, last_message_at),
  KEY ix_conversations_client (tenant_id, client_id, status),
  CONSTRAINT fk_conversations_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversations_client FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE chat_messages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  conversation_id CHAR(36) NOT NULL,
  sender ENUM('client','assistant','team') NOT NULL,
  author_id CHAR(36) NULL,
  text TEXT NOT NULL,
  meta JSON NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_chat_messages_conversation (conversation_id, created_at),
  CONSTRAINT fk_chat_messages_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
