-- Document verification before a lawyer sees the application.
-- document_checks: the verdict on one uploaded file, bound to its SHA-256, so replacing the file voids the verdict.
-- issuers: the agency's own directory of banks, accountants, employers and schools whose email address it has confirmed.
-- verification_requests: an email asking an issuer to confirm a document, answered through a one-time link.

CREATE TABLE document_checks (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  doc_key VARCHAR(64) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  result VARCHAR(16) NOT NULL,
  method VARCHAR(32) NOT NULL,
  reference VARCHAR(255) NULL,
  note VARCHAR(500) NULL,
  checked_by CHAR(36) NULL,
  checked_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_checks_client_key (client_id, doc_key),
  KEY ix_checks_tenant (tenant_id),
  CONSTRAINT fk_checks_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_checks_client FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE issuers (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NOT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_issuers_tenant_email (tenant_id, email),
  CONSTRAINT fk_issuers_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE verification_requests (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  client_id CHAR(36) NOT NULL,
  case_id CHAR(36) NOT NULL,
  doc_key VARCHAR(64) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  issuer_kind VARCHAR(16) NOT NULL,
  issuer_name VARCHAR(160) NOT NULL,
  issuer_email VARCHAR(254) NOT NULL,
  reference VARCHAR(120) NULL,
  trusted TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'draft',
  token_hash CHAR(64) NULL,
  sent_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  responded_at DATETIME(3) NULL,
  responder_name VARCHAR(160) NULL,
  responder_title VARCHAR(160) NULL,
  responder_note VARCHAR(500) NULL,
  responder_ip VARCHAR(45) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_vreq_token (token_hash),
  KEY ix_vreq_doc (tenant_id, client_id, doc_key),
  KEY ix_vreq_case (case_id),
  CONSTRAINT fk_vreq_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_vreq_client FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_vreq_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
