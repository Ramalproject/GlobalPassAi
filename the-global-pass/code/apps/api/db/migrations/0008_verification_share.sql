-- Evidence attached to a verdict, and the QR link that shows the verification report to an officer or lawyer.

ALTER TABLE document_checks
  ADD COLUMN evidence_key VARCHAR(255) NULL AFTER note,
  ADD COLUMN evidence_name VARCHAR(255) NULL AFTER evidence_key,
  ADD COLUMN evidence_mime VARCHAR(100) NULL AFTER evidence_name,
  ADD COLUMN evidence_size INT UNSIGNED NULL AFTER evidence_mime;

CREATE TABLE verification_shares (
  id CHAR(36) NOT NULL PRIMARY KEY,
  tenant_id CHAR(36) NOT NULL,
  case_id CHAR(36) NOT NULL,
  token CHAR(43) NOT NULL,
  include_files TINYINT(1) NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  views INT UNSIGNED NOT NULL DEFAULT 0,
  last_viewed_at DATETIME(3) NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_vshare_token (token),
  KEY ix_vshare_case (tenant_id, case_id),
  CONSTRAINT fk_vshare_tenant FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  CONSTRAINT fk_vshare_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
