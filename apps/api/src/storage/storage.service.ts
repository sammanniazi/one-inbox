import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';

/** Attachment storage on local disk (a Docker volume in compose). Swap for object storage in production. */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.env.UPLOAD_DIR ?? join(import.meta.dirname, '..', '..', '..', '..', 'uploads'));

  async save(data: Buffer, fileName: string) {
    const sha256 = createHash('sha256').update(data).digest('hex');
    const ext = extname(fileName).toLowerCase().replaceAll(/[^.a-z0-9]/g, '').slice(0, 8);
    const key = `${new Date().toISOString().slice(0, 10)}/${randomUUID()}${ext}`;
    const path = this.pathOf(key);
    await mkdir(resolve(path, '..'), { recursive: true });
    await writeFile(path, data);
    return { key, sha256 };
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.pathOf(key));
  }

  private pathOf(key: string): string {
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root)) throw new Error('Invalid storage key');
    return path;
  }
}
