import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { storedFiles } from '../db/schema/index.js';

/**
 * Attachment storage. Local disk by default (a Docker volume in compose); ATTACHMENT_STORE=db keeps the
 * bytes in Postgres instead, for hosts such as Render's free tier whose disk is wiped on every restart.
 */
@Injectable()
export class StorageService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async save(data: Buffer, fileName: string) {
    const sha256 = createHash('sha256').update(data).digest('hex');
    const ext = extname(fileName).toLowerCase().replaceAll(/[^.a-z0-9]/g, '').slice(0, 8);
    const key = `${new Date().toISOString().slice(0, 10)}/${randomUUID()}${ext}`;
    if (this.inDatabase()) {
      await this.db.insert(storedFiles).values({ key, data });
    } else {
      const path = this.pathOf(key);
      await mkdir(resolve(path, '..'), { recursive: true });
      await writeFile(path, data);
    }
    return { key, sha256 };
  }

  async read(key: string): Promise<Buffer> {
    if (!this.inDatabase()) return readFile(this.pathOf(key));
    const [row] = await this.db.select({ data: storedFiles.data }).from(storedFiles).where(eq(storedFiles.key, key));
    if (!row) throw new Error('Attachment not found');
    return row.data;
  }

  private inDatabase(): boolean {
    return process.env.ATTACHMENT_STORE?.trim().toLowerCase() === 'db';
  }

  private pathOf(key: string): string {
    const root = resolve(process.env.UPLOAD_DIR ?? join(import.meta.dirname, '..', '..', '..', '..', 'uploads'));
    const path = resolve(root, key);
    const inside = relative(root, path);
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) throw new Error('Invalid storage key');
    return path;
  }
}
