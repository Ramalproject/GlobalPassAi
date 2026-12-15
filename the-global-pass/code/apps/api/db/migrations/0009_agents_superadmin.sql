-- One company runs this portal, with partner agents who bring students (B2B).
-- The top account is the super admin. An agent sees only the students they added. Agents have their own processing fee.

ALTER TABLE users MODIFY role ENUM('owner','superadmin','admin','lawyer','client','agent') NOT NULL;
UPDATE users SET role = 'superadmin' WHERE role = 'owner';
ALTER TABLE users MODIFY role ENUM('superadmin','admin','lawyer','client','agent') NOT NULL;

ALTER TABLE users
  ADD COLUMN company VARCHAR(160) NULL AFTER nationality,
  ADD COLUMN agent_id CHAR(36) NULL AFTER company,
  ADD KEY ix_users_agent (tenant_id, agent_id),
  ADD CONSTRAINT fk_users_agent FOREIGN KEY (agent_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE service_fees ADD COLUMN agent_processing_minor INT UNSIGNED NULL AFTER processing_minor;

-- Demo data only: the seeded company and its first account take their new names. example.com is reserved for examples.
UPDATE tenants SET name = 'The Global Pass' WHERE slug = 'northway' AND name = 'Northway Immigration';
UPDATE users SET email = 'superadmin@example.com' WHERE email = 'owner@example.com' AND role = 'superadmin';
