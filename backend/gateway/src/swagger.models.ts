import { ApiProperty } from '@nestjs/swagger';

export class ApiErrorSchema {
  @ApiProperty({ example: 401 })
  statusCode: number;

  @ApiProperty({ example: 'Unauthorized', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] })
  message: string | string[];
}

export class UserSchema {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'admin@example.com', format: 'email' })
  email: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class AuthTokensSchema {
  @ApiProperty({ description: 'Short-lived JWT for authenticated API requests' })
  accessToken: string;

  @ApiProperty({ description: 'Single-use refresh token' })
  refreshToken: string;
}

export class AuthResponseSchema {
  @ApiProperty({ type: UserSchema })
  user: UserSchema;

  @ApiProperty({ type: AuthTokensSchema })
  tokens: AuthTokensSchema;
}

export class RegistrationLinkSchema {
  @ApiProperty({ format: 'uuid' })
  challengeId: string;

  @ApiProperty({ example: 600, description: 'Challenge lifetime in seconds' })
  expiresInSeconds: number;
}

export class PasswordResetRequestSchema {
  @ApiProperty({ example: 600, description: 'Reset link lifetime in seconds' })
  expiresInSeconds: number;
}

export class PasswordResetResponseSchema {
  @ApiProperty({ example: true })
  success: boolean;
}

export class HealthSchema {
  @ApiProperty({ enum: ['ok', 'degraded'] })
  status: 'ok' | 'degraded';

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', enum: ['ok', 'degraded', 'down'] },
    example: { auth: 'ok', documents: 'ok', storage: 'ok' },
  })
  services: Record<string, 'ok' | 'degraded' | 'down'>;
}

export class PublicDocumentSchema {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'contract.pdf' })
  originalName: string;

  @ApiProperty({ example: 'application/pdf' })
  fileType: string;

  @ApiProperty({ example: 125000 })
  fileSize: number;

  @ApiProperty({ example: 'General' })
  category: string;

  @ApiProperty({ format: 'date-time' })
  uploadedAt: string;
}

export class DocumentListSchema {
  @ApiProperty({ type: [PublicDocumentSchema] })
  documents: PublicDocumentSchema[];

  @ApiProperty({ example: 42 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 50 })
  limit: number;
}

export class UploadResponseSchema {
  @ApiProperty({ example: 'Upload completed' })
  message: string;

  @ApiProperty({ type: [PublicDocumentSchema] })
  documents: PublicDocumentSchema[];
}

export class DeleteDocumentResponseSchema {
  @ApiProperty({ example: 'Document deleted successfully' })
  message: string;
}
