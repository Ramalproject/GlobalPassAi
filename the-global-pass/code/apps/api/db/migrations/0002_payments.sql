-- Fees per service and payments per case. Amounts are integers in minor units (cents).

CREATE TABLE service_fees (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  service_id VARCHAR(64) NOT NULL,
  currency CHAR(3) NOT NULL,
  government_minor INT UNSIGNED NOT NULL DEFAULT 0,
  processing_minor INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_fees_tenant_service (tenant_id, service_id),
  CONSTRAINT fk_fees_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE payments (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  case_id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  provider VARCHAR(16) NOT NULL,
  provider_ref VARCHAR(128) NULL,
  currency CHAR(3) NOT NULL,
  government_minor INT UNSIGNED NOT NULL,
  processing_minor INT UNSIGNED NOT NULL,
  amount_minor INT UNSIGNED NOT NULL,
  status ENUM('pending','paid','failed','expired') NOT NULL DEFAULT 'pending',
  note VARCHAR(200) NULL,
  paid_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_payments_provider_ref (provider, provider_ref),
  KEY ix_payments_case (tenant_id, case_id, status),
  CONSTRAINT fk_payments_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
