import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { env } from '../config/env';

/**
 * File storage port. This implementation writes to local disk and is meant for development and single-node installs.
 * In production, provide an object-storage implementation (S3, GCS, Azure Blob) behind the same three methods.
 */
export abstract class StorageService {
  abstract put(tenantId: string, data: Buffer): Promise<string>;
  abstract get(storageKey: string): Readable;
  abstract remove(storageKey: string): Promise<void>;
}

@Injectable()
export class LocalStorageService extends StorageService {
  private readonly root = resolve(env().STORAGE_DIR);

  /** Keys are generated here, never taken from user input, and are checked to stay under the storage root. */
  private path(storageKey: string): string {
    const full = resolve(this.root, storageKey);
    if (!full.startsWith(this.root + sep)) throw new Error('Storage key escapes the storage root');
    return full;
  }

  async put(tenantId: string, data: Buffer): Promise<string> {
    const storageKey = join(tenantId, randomUUID());
    const full = this.path(storageKey);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data, { mode: 0o600 });
    return storageKey;
  }

  get(storageKey: string): Readable {
    return createReadStream(this.path(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    await rm(this.path(storageKey), { force: true });
  }
}
