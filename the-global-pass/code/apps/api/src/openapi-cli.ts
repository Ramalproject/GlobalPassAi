/*
 * Writes docs/openapi.json at the repo root. Needs a reachable database because the app is booted.
 * Compiled with the rest of the API (Nest needs decorator metadata, which tsx does not emit). Run: pnpm api:openapi
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { buildOpenApi } from './openapi';

async function main(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.enableVersioning({ type: VersioningType.URI });
  const out = join(__dirname, '..', '..', '..', 'docs');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'openapi.json'), JSON.stringify(buildOpenApi(app), null, 2));
  await app.close();
  console.log('Wrote docs/openapi.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
