import { Controller, Delete, Get, Patch, Post, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { StoredFileDto } from '@docu/contracts';
import { env } from './config';
import {
  ApiErrorSchema,
  AuthResponseSchema,
  AuthTokensSchema,
  DeleteDocumentResponseSchema,
  DocumentListSchema,
  HealthSchema,
  PasswordResetRequestSchema,
  PasswordResetResponseSchema,
  PublicDocumentSchema,
  RegistrationLinkSchema,
  UploadResponseSchema,
  UserSchema,
} from './swagger.models';
import {
  GatewayRequest, ServiceClient, publicDocument, readResponse, sendJson,
} from './service-client';

@Controller()
export class GatewayController {
  @Get('health')
  @ApiTags('Gateway')
  @ApiOperation({ summary: 'Check the gateway and downstream service health' })
  @ApiResponse({ status: 200, description: 'Health of the gateway and each downstream service', type: HealthSchema })
  @ApiResponse({ status: 503, description: 'One or more services are unavailable', type: HealthSchema })
  async health(@Res() res: Response) {
    const targets = [
      ['auth', env.authUrl],
      ['documents', env.documentsUrl],
      ['storage', env.storageUrl],
    ];
    const checks = await Promise.all(targets.map(async ([name, base]) => {
      try {
        const response = await fetch(`${base}/health`);
        return [name, response.ok ? 'ok' : 'degraded'];
      } catch {
        return [name, 'down'];
      }
    }));
    const services = Object.fromEntries(checks);
    const ok = Object.values(services).every((value) => value === 'ok');
    return res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', services });
  }

  // ---- Auth (proxied; the Auth service owns its data and token logic) ----

  @Post('auth/register')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Complete registration using an email verification link' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['challengeId', 'token'],
      properties: { challengeId: { type: 'string', format: 'uuid' }, token: { type: 'string' } },
    },
  })
  @ApiResponse({ status: 201, description: 'Account created', type: AuthResponseSchema })
  @ApiResponse({ status: 401, description: 'Verification link is invalid or expired', type: ApiErrorSchema })
  async register(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Post('auth/register/request-link')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Request an email verification link' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email', example: 'admin@example.com' },
        password: { type: 'string', format: 'password' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Verification link requested', type: RegistrationLinkSchema })
  @ApiResponse({ status: 409, description: 'An account with this email already exists', type: ApiErrorSchema })
  async requestRegistrationLink(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Post('auth/login')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Sign in and receive access and refresh tokens' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email', example: 'admin@example.com' },
        password: { type: 'string', format: 'password' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Signed in; access and refresh tokens returned', type: AuthResponseSchema })
  @ApiResponse({ status: 401, description: 'Email or password is invalid', type: ApiErrorSchema })
  async login(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Post('auth/refresh')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Rotate the refresh token' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['refreshToken'],
      properties: { refreshToken: { type: 'string' } },
    },
  })
  @ApiResponse({ status: 201, description: 'Tokens rotated', type: AuthTokensSchema })
  @ApiResponse({ status: 401, description: 'Refresh token is invalid or expired', type: ApiErrorSchema })
  async refresh(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Post('auth/password/request-reset')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Request a password-reset link' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email'],
      properties: { email: { type: 'string', format: 'email' } },
    },
  })
  @ApiResponse({ status: 201, description: 'Reset instructions requested', type: PasswordResetRequestSchema })
  async requestPasswordReset(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Post('auth/password/reset')
  @ApiTags('Authentication')
  @ApiOperation({ summary: 'Set a new password using the emailed reset link' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['challengeId', 'token', 'newPassword'],
      properties: {
        challengeId: { type: 'string', format: 'uuid' },
        token: { type: 'string' },
        newPassword: { type: 'string', format: 'password', minLength: 8 },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Password changed', type: PasswordResetResponseSchema })
  @ApiResponse({ status: 401, description: 'Reset link is invalid or expired', type: ApiErrorSchema })
  async resetPassword(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  @Get('auth/me')
  @ApiTags('Authentication')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Get the signed-in user profile' })
  @ApiResponse({ status: 200, description: 'User profile returned', type: UserSchema })
  @ApiResponse({ status: 401, description: 'Access token is missing or invalid', type: ApiErrorSchema })
  async me(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.proxyAuth(req, res);
  }

  // ---- Documents ----

  @Post('documents/upload')
  @ApiTags('Storage')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Upload files and register their document metadata' })
  @ApiConsumes('multipart/form-data')
  @ApiQuery({ name: 'category', required: false, schema: { type: 'string', default: 'General' } })
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          description: 'PDF, JPG, or PNG files; maximum 5 MB each.',
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Files uploaded and registered', type: UploadResponseSchema })
  @ApiResponse({ status: 400, description: 'No valid files supplied', type: ApiErrorSchema })
  @ApiResponse({ status: 413, description: 'Request exceeds the gateway upload limit', type: ApiErrorSchema })
  async upload(@Req() req: GatewayRequest, @Res() res: Response) {
    const client = new ServiceClient(req);
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.includes('multipart/form-data')) {
      return sendJson(res, 400, { statusCode: 400, message: 'Expected multipart/form-data' });
    }
    const declaredLength = Number(req.headers['content-length'] || 0);
    if (declaredLength > env.maxUploadBytes) {
      return sendJson(res, 413, { statusCode: 413, message: 'Upload too large' });
    }

    // 1. Stream bytes straight to Storage. The gateway never buffers the file.
    let stored: StoredFileDto[] = [];
    try {
      const headers = client.headers({ 'content-type': contentType });
      if (declaredLength) headers['content-length'] = String(declaredLength);
      const init: any = { method: 'POST', headers, body: req, duplex: 'half' };
      const upstream = await fetch(`${env.storageUrl}/files`, init);
      const payload = await readResponse(upstream);
      if (!upstream.ok) return sendJson(res, upstream.status, payload);
      stored = (payload?.files ?? []) as StoredFileDto[];
    } catch {
      return sendJson(res, 502, { statusCode: 502, message: 'Storage service unavailable' });
    }
    if (!stored.length) {
      return sendJson(res, 400, { statusCode: 400, message: 'Please select at least one valid file.' });
    }

    // 2. Register metadata. If this fails, compensate by deleting the bytes.
    const category = String(req.query?.category || 'General');
    const documents = stored.map((file) => ({
      storageKey: file.key,
      originalName: file.originalName,
      fileType: file.mime,
      fileSize: file.size,
      category,
    }));
    try {
      const upstream = await fetch(`${env.documentsUrl}/documents/bulk`, {
        method: 'POST',
        headers: client.headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ documents }),
      });
      const payload = await readResponse(upstream);
      if (!upstream.ok) {
        await this.compensate(client, stored);
        return sendJson(res, upstream.status, payload);
      }
      // Response envelope is intentionally identical to the old monolith.
      return res.json({
        message: 'Upload completed',
        documents: (payload?.documents ?? []).map(publicDocument),
      });
    } catch {
      await this.compensate(client, stored);
      return sendJson(res, 502, { statusCode: 502, message: 'Metadata service unavailable' });
    }
  }

  @Get('documents/:id/preview')
  @ApiTags('Storage')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Open a document preview through a short-lived signed URL' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiResponse({ status: 302, description: 'Redirect to the signed file URL' })
  @ApiResponse({ status: 404, description: 'Document not found', type: ApiErrorSchema })
  async preview(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.signedRedirect(req, res, 'preview');
  }

  @Get('documents/:id/download')
  @ApiTags('Storage')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Download a document through a short-lived signed URL' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiResponse({ status: 302, description: 'Redirect to the signed file URL' })
  @ApiResponse({ status: 404, description: 'Document not found', type: ApiErrorSchema })
  async download(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.signedRedirect(req, res, 'download');
  }

  @Get('documents')
  @ApiTags('Documents')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'List and search the signed-in user’s documents' })
  @ApiQuery({ name: 'search', required: false, schema: { type: 'string' } })
  @ApiQuery({ name: 'category', required: false, schema: { type: 'string' } })
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1 } })
  @ApiQuery({ name: 'limit', required: false, schema: { type: 'integer', minimum: 1, maximum: 200 } })
  @ApiResponse({ status: 200, description: 'Document page returned', type: DocumentListSchema })
  @ApiResponse({ status: 401, description: 'Access token is missing or invalid', type: ApiErrorSchema })
  async list(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.forward(req, res, true);
  }

  @Get('documents/:id')
  @ApiTags('Documents')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Get document metadata' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiResponse({ status: 200, description: 'Document metadata returned', type: PublicDocumentSchema })
  @ApiResponse({ status: 404, description: 'Document not found', type: ApiErrorSchema })
  async get(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.forward(req, res, true);
  }

  @Patch('documents/:id')
  @ApiTags('Documents')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({ summary: 'Update document name or category' })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { originalName: { type: 'string' }, category: { type: 'string' } },
    },
  })
  @ApiResponse({ status: 200, description: 'Document updated', type: PublicDocumentSchema })
  @ApiResponse({ status: 404, description: 'Document not found', type: ApiErrorSchema })
  async patch(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.forward(req, res, true);
  }

  @Delete('documents/:id')
  @ApiTags('Documents')
  @ApiBearerAuth('bearerAuth')
  @ApiOperation({
    summary: 'Delete a document',
    description: 'Soft-deletes its metadata; the Storage service removes the file asynchronously.',
  })
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiResponse({ status: 200, description: 'Document deleted', type: DeleteDocumentResponseSchema })
  @ApiResponse({ status: 404, description: 'Document not found', type: ApiErrorSchema })
  async remove(@Req() req: GatewayRequest, @Res() res: Response) {
    return this.forward(req, res, false);
  }

  private async proxyAuth(req: GatewayRequest, res: Response) {
    const client = new ServiceClient(req);
    const queryIndex = req.originalUrl.indexOf('?');
    const suffix = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
    try {
      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? JSON.stringify(req.body ?? {}) : undefined;
      const upstream = await fetch(`${env.authUrl}${req.path}${suffix}`, {
        method: req.method,
        headers: client.headers({ 'content-type': 'application/json' }),
        body,
      });
      return sendJson(res, upstream.status, await readResponse(upstream));
    } catch {
      return sendJson(res, 502, { statusCode: 502, message: 'Auth service unavailable' });
    }
  }

  private async forward(req: GatewayRequest, res: Response, mapDocuments: boolean) {
    const client = new ServiceClient(req);
    const queryIndex = req.originalUrl.indexOf('?');
    const suffix = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : '';
    const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? JSON.stringify(req.body ?? {}) : undefined;
    try {
      const upstream = await fetch(`${env.documentsUrl}${req.path}${suffix}`, {
        method: req.method,
        headers: client.headers({ 'content-type': 'application/json' }),
        body,
      });
      const payload = await readResponse(upstream);
      if (!upstream.ok) return sendJson(res, upstream.status, payload);
      if (!mapDocuments) return sendJson(res, upstream.status, payload);
      if (payload?.documents) {
        return sendJson(res, upstream.status, { ...payload, documents: payload.documents.map(publicDocument) });
      }
      return sendJson(res, upstream.status, publicDocument(payload));
    } catch {
      return sendJson(res, 502, { statusCode: 502, message: 'Document service unavailable' });
    }
  }

  private async signedRedirect(req: GatewayRequest, res: Response, mode: 'preview' | 'download') {
    const client = new ServiceClient(req);
    const id = encodeURIComponent(req.params.id);
    try {
      const docResponse = await fetch(`${env.documentsUrl}/documents/${id}`, { headers: client.headers() });
      const doc = await readResponse(docResponse);
      if (!docResponse.ok) return sendJson(res, docResponse.status, doc);

      const signResponse = await fetch(`${env.storageUrl}/files/sign`, {
        method: 'POST',
        headers: client.headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ key: doc.storageKey, mode, ttlSeconds: 120 }),
      });
      const signed = await readResponse(signResponse);
      if (!signResponse.ok) return sendJson(res, signResponse.status, signed);
      // Browser navigations follow this 302 straight to Storage with a short-lived token.
      return res.redirect(302, signed.url);
    } catch {
      return sendJson(res, 502, { statusCode: 502, message: 'Downstream service unavailable' });
    }
  }

  private async compensate(client: ServiceClient, files: StoredFileDto[]) {
    await Promise.all(files.map((file) => fetch(
      `${env.storageUrl}/files/${encodeURIComponent(file.key)}`,
      { method: 'DELETE', headers: client.headers() },
    ).catch(() => null)));
  }
}
