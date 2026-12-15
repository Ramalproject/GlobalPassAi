/*
 * Development seed: one demo agency with an owner, lawyers in four countries and one client.
 * All names, emails and licence numbers are invented. Refuses to run in production. Run: pnpm db:seed
 */
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { createConnection } from 'mysql2/promise';
import { env } from '../config/env';

const PASSWORD = 'demo-password-123';

async function main(): Promise<void> {
  if (env().NODE_ENV === 'production') throw new Error('The seed is for development only.');
  const db = await createConnection({ uri: env().DATABASE_URL });
  try {
    const [existing] = await db.query('SELECT id FROM tenants WHERE slug = ?', ['northway']);
    if ((existing as unknown[]).length) {
      console.log('Demo data already exists. Nothing to do.');
      return;
    }
    const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
    const tenantId = randomUUID();
    await db.query('INSERT INTO tenants (id, name, slug, status, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(3), NOW(3))', [tenantId, 'The Global Pass', 'northway', 'active']);

    const user = async (name: string, email: string, role: string): Promise<string> => {
      const id = randomUUID();
      await db.query('INSERT INTO users (id, tenant_id, email, name, role, password_hash, status, failed_logins, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW(3), NOW(3))', [id, tenantId, email, name, role, hash, 'active']);
      return id;
    };
    const lawyer = async (name: string, email: string, countryId: string, roleIndex: number, licence: string, areas: string[]): Promise<void> => {
      const userId = await user(name, email, 'lawyer');
      await db.query('INSERT INTO lawyers (id, tenant_id, user_id, country_id, role_index, licence_number, practice_areas, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW(3), NOW(3))', [randomUUID(), tenantId, userId, countryId, roleIndex, licence, JSON.stringify(areas)]);
    };

    await user('Asha Verma', 'superadmin@example.com', 'superadmin');
    await user('Alex Sample', 'client@example.com', 'client');
    const agentId = await user('Ravi Mehta', 'agent@example.com', 'agent');
    await db.query('UPDATE users SET company = ?, phone = ? WHERE id = ?', ['Sample Overseas Consultants', '+91 00000 00001', agentId]);
    const all = ['study', 'work', 'live', 'visit', 'family', 'other'];
    await lawyer('Priya Nair', 'priya@example.com', 'CA', 0, 'R000000', ['study', 'visit', 'family', 'other']);
    await lawyer('Daniel Roy', 'daniel@example.com', 'CA', 1, 'L000000', ['work', 'live']);
    await lawyer('Liam Chen', 'liam@example.com', 'AU', 0, '0000000', all);
    await lawyer('Hannah Blake', 'hannah@example.com', 'GB', 0, 'N000001', all);
    await lawyer('Jonas Weber', 'jonas@example.com', 'DE', 0, 'RA-000000', all);

    console.log(`Seeded "northway". Sign in as superadmin@example.com, client@example.com or priya@example.com with the password ${PASSWORD}`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
