import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DocumentDto } from '@docu/contracts';
import { initializeDatabase, pool } from './db';

export interface CreateDocumentInput {
  storageKey: string;
  originalName: string;
  fileType: string;
  fileSize: number;
  category?: string;
}

interface DocumentRow {
  id: string;
  owner_id: string;
  storage_key: string;
  original_name: string;
  file_type: string;
  file_size: string | number;
  category: string;
  status: 'active' | 'pending_cleanup' | 'deleted';
  uploaded_at: Date;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class DocumentsService implements OnModuleInit {
  async onModuleInit() {
    await initializeDatabase();
  }

  async createMany(ownerId: string, items: CreateDocumentInput[]): Promise<DocumentDto[]> {
    const created: DocumentDto[] = [];
    for (const item of items) {
      const result = await pool.query<DocumentRow>(
        `INSERT INTO documents (owner_id, storage_key, original_name, file_type, file_size, category)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [ownerId, item.storageKey, item.originalName, item.fileType, item.fileSize, item.category || 'General'],
      );
      created.push(this.toDto(result.rows[0]));
    }
    return created;
  }

  async list(ownerId: string, search = '', category?: string, page = 1, limit = 50) {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const params: unknown[] = [ownerId, `%${search}%`];
    let categoryClause = '';
    if (category) {
      params.push(category);
      categoryClause = `AND category = $${params.length}`;
    }
    const where = `WHERE owner_id = $1 AND status = 'active' AND original_name ILIKE $2 ${categoryClause}`;
    const count = await pool.query(`SELECT COUNT(*)::int AS total FROM documents ${where}`, params);

    params.push(safeLimit, (safePage - 1) * safeLimit);
    const result = await pool.query<DocumentRow>(
      `SELECT * FROM documents ${where}
        ORDER BY uploaded_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      documents: result.rows.map((row) => this.toDto(row)),
      total: count.rows[0].total,
      page: safePage,
      limit: safeLimit,
    };
  }

  async get(ownerId: string, id: string): Promise<DocumentDto> {
    if (!UUID_RE.test(id)) throw new NotFoundException('Document not found');
    const result = await pool.query<DocumentRow>(
      'SELECT * FROM documents WHERE id = $1 AND owner_id = $2 AND status = $3',
      [id, ownerId, 'active'],
    );
    if (!result.rows[0]) throw new NotFoundException('Document not found');
    return this.toDto(result.rows[0]);
  }

  async update(ownerId: string, id: string, changes: { originalName?: string; category?: string }): Promise<DocumentDto> {
    const current = await this.get(ownerId, id);
    const result = await pool.query<DocumentRow>(
      `UPDATE documents
          SET original_name = $1, category = $2
        WHERE id = $3 AND owner_id = $4
        RETURNING *`,
      [changes.originalName ?? current.originalName, changes.category ?? current.category, id, ownerId],
    );
    return this.toDto(result.rows[0]);
  }

  /** Soft delete + outbox row in one transaction; Storage cleanup happens async. */
  async remove(ownerId: string, id: string): Promise<void> {
    if (!UUID_RE.test(id)) throw new NotFoundException('Document not found');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<DocumentRow>(
        `UPDATE documents SET status = 'pending_cleanup'
          WHERE id = $1 AND owner_id = $2 AND status = 'active'
          RETURNING *`,
        [id, ownerId],
      );
      if (!result.rows[0]) throw new NotFoundException('Document not found');
      await client.query('INSERT INTO storage_cleanup_outbox (storage_key) VALUES ($1)', [result.rows[0].storage_key]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async hardDeleteByKey(storageKey: string): Promise<void> {
    await pool.query("DELETE FROM documents WHERE storage_key = $1 AND status = 'pending_cleanup'", [storageKey]);
  }

  private toDto(row: DocumentRow): DocumentDto {
    return {
      id: row.id,
      ownerId: row.owner_id,
      storageKey: row.storage_key,
      originalName: row.original_name,
      fileType: row.file_type,
      fileSize: Number(row.file_size),
      category: row.category,
      status: row.status,
      uploadedAt: row.uploaded_at.toISOString(),
    };
  }
}
