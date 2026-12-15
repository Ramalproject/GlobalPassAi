/* Applies db/migrations/*.sql in name order, once each. Run with: pnpm db:migrate */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createConnection } from 'mysql2/promise';
import { env } from '../config/env';

async function main(): Promise<void> {
  const dir = join(__dirname, '..', '..', 'db', 'migrations');
  const db = await createConnection({ uri: env().DATABASE_URL, multipleStatements: true });
  try {
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) NOT NULL PRIMARY KEY, applied_at DATETIME(3) NOT NULL)');
    const [rows] = await db.query('SELECT name FROM schema_migrations');
    const applied = new Set((rows as { name: string }[]).map((r) => r.name));
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (applied.has(file)) continue;
      process.stdout.write(`Applying ${file} ... `);
      await db.query(readFileSync(join(dir, file), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name, applied_at) VALUES (?, NOW(3))', [file]);
      process.stdout.write('done\n');
    }
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
