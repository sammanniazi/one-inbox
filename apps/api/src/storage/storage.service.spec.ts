import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from '../db/database.js';
import { createMemoryDb } from '../db/memory-db.js';
import { StorageService } from './storage.service.js';

describe('StorageService', () => {
  let memory: Awaited<ReturnType<typeof createMemoryDb>>;
  let dir: string;

  beforeAll(async () => {
    memory = await createMemoryDb();
    dir = await mkdtemp(join(tmpdir(), 'oi-storage-'));
  }, 60_000);
  afterAll(async () => {
    await memory?.close();
    await rm(dir, { recursive: true, force: true });
  });
  afterEach(() => vi.unstubAllEnvs());

  const service = () => new StorageService(memory.db as unknown as Database);
  const bytes = Buffer.from([0, 1, 2, 250, 255, 0x7f]);

  it('keeps files in Postgres when ATTACHMENT_STORE=db, so they survive a host that wipes its disk', async () => {
    vi.stubEnv('ATTACHMENT_STORE', 'db');
    vi.stubEnv('UPLOAD_DIR', dir);

    const { key, sha256 } = await service().save(bytes, 'slip.JPG');

    expect(key).toMatch(/^\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.jpg$/);
    expect(sha256).toHaveLength(64);
    expect(Buffer.compare(await service().read(key), bytes)).toBe(0);
    expect(await readdir(dir)).toEqual([]);
  });

  it('writes to UPLOAD_DIR by default', async () => {
    vi.stubEnv('UPLOAD_DIR', dir);

    const { key } = await service().save(bytes, 'note.ogg');

    expect(Buffer.compare(await service().read(key), bytes)).toBe(0);
    expect(await readdir(dir)).toHaveLength(1);
  });

  it('refuses a key that escapes the upload folder', async () => {
    vi.stubEnv('UPLOAD_DIR', dir);
    await expect(service().read('../../etc/passwd')).rejects.toThrow('Invalid storage key');
  });

  it('fails clearly when a database key does not exist', async () => {
    vi.stubEnv('ATTACHMENT_STORE', 'db');
    await expect(service().read('2026-01-01/missing.jpg')).rejects.toThrow('Attachment not found');
  });
});
