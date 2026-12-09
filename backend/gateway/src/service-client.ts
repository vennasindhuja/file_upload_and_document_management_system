import { Request, Response } from 'express';
import { HEADERS } from '@docu/contracts';
import { env } from './config';

export type GatewayRequest = Request & {
  userId?: string;
  requestId?: string;
};

export class ServiceClient {
  constructor(private readonly req: GatewayRequest) {}

  headers(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = {
      [HEADERS.INTERNAL]: env.internalToken,
      ...extra,
    };
    if (this.req.requestId) headers[HEADERS.REQUEST_ID] = this.req.requestId;
    if (this.req.userId) headers[HEADERS.USER] = this.req.userId;
    return headers;
  }
}

export async function readResponse(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function sendJson(res: Response, status: number, body: any) {
  if (body && typeof body === 'object') return res.status(status).json(body);
  return res.status(status).send(body ?? '');
}

export function publicDocument(doc: any) {
  return {
    id: doc.id,
    originalName: doc.original_name ?? doc.originalName,
    fileType: doc.file_type ?? doc.fileType,
    fileSize: doc.file_size ?? doc.fileSize,
    category: doc.category,
    uploadedAt: doc.uploaded_at ?? doc.uploadedAt,
  };
}
