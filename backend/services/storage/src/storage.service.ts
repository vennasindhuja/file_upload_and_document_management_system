import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { basename, extname, join } from 'path';
import { SignResponse, StoredFileDto } from '@docu/contracts';
import { env } from './config';

interface IndexEntry {
  mime: string;
  originalName: string;
  size: number;
}

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly indexPath = join(env.storageDir, 'index.json');
  private index: Record<string, IndexEntry> = {};

  onModuleInit() {
    if (existsSync(this.indexPath)) {
      try {
        this.index = JSON.parse(readFileSync(this.indexPath, 'utf8'));
      } catch {
        this.index = {};
      }
    }
  }

  /** Multer has already written the bytes; we only register them in our index. */
  register(files: UploadedFile[]): StoredFileDto[] {
    return files.map((file) => {
      const key = basename(file.path);
      const entry: IndexEntry = {
        mime: file.mimetype || MIME_BY_EXT[extname(key).toLowerCase()] || 'application/octet-stream',
        originalName: file.originalname,
        size: file.size,
      };
      this.index[key] = entry;
      this.persistIndex();
      return { key, ...entry };
    });
  }

  resolve(key: string): { path: string; entry: IndexEntry } {
    if (!/^[a-zA-Z0-9._-]+$/.test(key)) throw new BadRequestException('Invalid storage key');
    const path = join(env.storageDir, key);
    const entry = this.index[key] || {
      mime: MIME_BY_EXT[extname(key).toLowerCase()] || 'application/octet-stream',
      originalName: key,
      size: existsSync(path) ? statSync(path).size : 0,
    };
    return { path, entry };
  }

  sign(key: string, mode: 'preview' | 'download', ttlSeconds: number): SignResponse {
    const expiresAt = Math.floor(Date.now() / 1000) + Math.min(Math.max(ttlSeconds, 10), 3600);
    const token = this.signToken(key, expiresAt, mode);
    const url = `${env.publicBaseUrl}/files/${encodeURIComponent(key)}?token=${encodeURIComponent(token)}&mode=${mode}`;
    return { url, expiresAt: new Date(expiresAt * 1000).toISOString() };
  }

  verifyToken(key: string, token: string, mode: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [expiresRaw, tokenMode, signature] = parts;
    const expiresAt = Number(expiresRaw);
    if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) return false;
    if (tokenMode !== mode) return false;

    const expected = this.signToken(key, expiresAt, mode as 'preview' | 'download');
    const a = Buffer.from(expected);
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  remove(key: string): void {
    const { path } = this.resolve(key);
    if (existsSync(path)) unlinkSync(path);
    delete this.index[key];
    this.persistIndex();
  }

  private signToken(key: string, expiresAt: number, mode: 'preview' | 'download'): string {
    const payload = `${key}.${expiresAt}.${mode}`;
    const signature = createHmac('sha256', env.signingSecret).update(payload).digest('base64url');
    return `${expiresAt}.${mode}.${signature}`;
  }

  private persistIndex(): void {
    const tmp = join(env.storageDir, `.index-${randomUUID()}.tmp`);
    writeFileSync(tmp, JSON.stringify(this.index, null, 2));
    renameSync(tmp, this.indexPath);
  }
}
