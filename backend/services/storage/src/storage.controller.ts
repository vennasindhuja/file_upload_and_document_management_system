import {
  BadRequestException, Body, Controller, Delete, Get, Headers, Inject, NotFoundException,
  Param, Post, Query, Res, UnauthorizedException, UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody, ApiConsumes, ApiHeader, ApiOperation, ApiParam, ApiProperty, ApiPropertyOptional,
  ApiQuery, ApiResponse, ApiTags,
} from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createReadStream, existsSync } from 'fs';
import { extname } from 'path';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { HEADERS, SignResponse, StorageUploadResponse, StoredFileDto } from '@docu/contracts';
import { env } from './config';
import { StorageService, UploadedFile } from './storage.service';

const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];

class SignDto {
  @ApiProperty({ example: '0500aa70-9176-439f-a696-7a53af4d0e4a.pdf' })
  key: string;

  @ApiPropertyOptional({ enum: ['preview', 'download'], default: 'preview' })
  mode?: 'preview' | 'download';

  @ApiPropertyOptional({ example: 60, minimum: 10, maximum: 3600, default: 60 })
  ttlSeconds?: number;
}

class StoredFileResponseDto implements StoredFileDto {
  @ApiProperty()
  key: string;

  @ApiProperty({ example: 'application/pdf' })
  mime: string;

  @ApiProperty({ minimum: 0 })
  size: number;

  @ApiProperty({ example: 'contract.pdf' })
  originalName: string;
}

class UploadResponseDto implements StorageUploadResponse {
  @ApiProperty({ type: [StoredFileResponseDto] })
  files: StoredFileResponseDto[];
}

class SignResponseDto implements SignResponse {
  @ApiProperty({ format: 'uri' })
  url: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt: string;
}

class DeleteResponseDto {
  @ApiProperty({ example: 'Stored file deleted' })
  message: string;
}

@ApiTags('Storage')
@Controller()
export class StorageController {
  constructor(@Inject(StorageService) private readonly service: StorageService) {}

  @Get('health')
  @ApiOperation({ summary: 'Check file storage service health' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  health() {
    return { status: 'ok', service: 'storage' };
  }

  @Post('files')
  @ApiOperation({ summary: 'Upload one or more PDF, JPG, or PNG files' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          description: 'Repeat this field for each file (maximum 20 files)',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Files stored and registered', type: UploadResponseDto })
  @ApiResponse({ status: 400, description: 'No valid files supplied, unsupported type, or file too large' })
  @UseInterceptors(FilesInterceptor('files', 20, {
    storage: diskStorage({
      destination: env.storageDir,
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: env.maxFileBytes },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED.includes(file.mimetype)) {
        return cb(new BadRequestException('Only PDF, JPG, and PNG files are allowed') as any, false);
      }
      cb(null, true);
    },
  }))
  upload(@UploadedFiles() files: UploadedFile[]): StorageUploadResponse {
    if (!files?.length) throw new BadRequestException('Please select at least one valid file.');
    return { files: this.service.register(files) };
  }

  /** Public but gated by a short-lived HMAC token; the browser follows a gateway redirect here. */
  @Get('files/:key')
  @ApiOperation({ summary: 'Read a stored file using its short-lived signed token' })
  @ApiParam({ name: 'key', description: 'Opaque storage key returned by upload' })
  @ApiQuery({ name: 'token', required: true, description: 'Short-lived signed access token' })
  @ApiQuery({ name: 'mode', required: false, enum: ['preview', 'download'], example: 'preview' })
  @ApiResponse({ status: 200, description: 'Stored file bytes', content: {
    'application/pdf': { schema: { type: 'string', format: 'binary' } },
    'image/jpeg': { schema: { type: 'string', format: 'binary' } },
    'image/png': { schema: { type: 'string', format: 'binary' } },
  } })
  @ApiResponse({ status: 401, description: 'Signed token is invalid or expired' })
  @ApiResponse({ status: 404, description: 'Stored file is missing' })
  read(
    @Param('key') key: string,
    @Query('token') token: string,
    @Query('mode') mode = 'preview',
    @Res() res: Response,
  ) {
    if (!token || !this.service.verifyToken(key, token, mode)) {
      throw new UnauthorizedException('Invalid or expired signed URL');
    }
    const { path, entry } = this.service.resolve(key);
    if (!existsSync(path)) throw new NotFoundException('Stored file is missing');
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Content-Disposition', `${mode === 'download' ? 'attachment' : 'inline'}; filename="${encodeURIComponent(entry.originalName)}"`);
    return createReadStream(path).pipe(res);
  }

  @Post('files/sign')
  @ApiOperation({ summary: 'Create a short-lived signed file URL (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiResponse({ status: 201, description: 'Signed URL and expiry time', type: SignResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token is invalid' })
  sign(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Body() dto: SignDto,
  ): SignResponse {
    this.assertInternal(internalToken);
    return this.service.sign(dto.key, dto.mode === 'download' ? 'download' : 'preview', dto.ttlSeconds ?? 60);
  }

  @Delete('files/:key')
  @ApiOperation({ summary: 'Delete a stored file (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiParam({ name: 'key', description: 'Opaque storage key returned by upload' })
  @ApiResponse({ status: 200, description: 'File deleted', type: DeleteResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token is invalid' })
  remove(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Param('key') key: string,
  ) {
    this.assertInternal(internalToken);
    this.service.remove(key);
    return { message: 'Stored file deleted' };
  }

  private assertInternal(token: string) {
    if (token !== env.internalToken) throw new UnauthorizedException('Invalid internal token');
  }
}
