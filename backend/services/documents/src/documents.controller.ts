import {
  Body, Controller, Delete, Get, Headers, Inject, NotFoundException, Param,
  Patch, Post, Query, UnauthorizedException,
} from '@nestjs/common';
import {
  ApiHeader, ApiOperation, ApiProperty, ApiPropertyOptional, ApiQuery, ApiResponse, ApiTags,
} from '@nestjs/swagger';
import { HEADERS, DocumentDto } from '@docu/contracts';
import { env } from './config';
import { CreateDocumentInput, DocumentsService } from './documents.service';

class CreateDocumentDto implements CreateDocumentInput {
  @ApiProperty({ example: '0500aa70-9176-439f-a696-7a53af4d0e4a.pdf' })
  storageKey: string;

  @ApiProperty({ example: 'contract.pdf' })
  originalName: string;

  @ApiProperty({ example: 'application/pdf' })
  fileType: string;

  @ApiProperty({ example: 102400, minimum: 0 })
  fileSize: number;

  @ApiPropertyOptional({ example: 'Contracts' })
  category?: string;
}

class BulkDto {
  @ApiProperty({ type: [CreateDocumentDto], minItems: 1 })
  documents: CreateDocumentDto[];
}

class UpdateDto {
  @ApiPropertyOptional({ example: 'renamed-contract.pdf' })
  originalName?: string;

  @ApiPropertyOptional({ example: 'Contracts' })
  category?: string;
}

class DocumentResponseDto implements DocumentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  ownerId: string;

  @ApiProperty()
  storageKey: string;

  @ApiProperty()
  originalName: string;

  @ApiProperty()
  fileType: string;

  @ApiProperty({ minimum: 0 })
  fileSize: number;

  @ApiProperty()
  category: string;

  @ApiProperty({ enum: ['active', 'pending_cleanup', 'deleted'] })
  status: 'active' | 'pending_cleanup' | 'deleted';

  @ApiProperty({ format: 'date-time' })
  uploadedAt: string;
}

class BulkResponseDto {
  @ApiProperty({ type: [DocumentResponseDto] })
  documents: DocumentResponseDto[];
}

class ListResponseDto extends BulkResponseDto {
  @ApiProperty({ minimum: 0 })
  total: number;

  @ApiProperty({ minimum: 1 })
  page: number;

  @ApiProperty({ minimum: 1, maximum: 200 })
  limit: number;
}

class DeleteResponseDto {
  @ApiProperty({ example: 'Document deleted successfully' })
  message: string;
}

@ApiTags('Documents')
@Controller()
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly service: DocumentsService) {}

  @Get('health')
  @ApiOperation({ summary: 'Check document metadata service health' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  health() {
    return { status: 'ok', service: 'documents' };
  }

  @Post('documents/bulk')
  @ApiOperation({ summary: 'Create metadata records for uploaded files (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiHeader({ name: HEADERS.USER, description: 'Owner user ID propagated by the gateway', required: true })
  @ApiResponse({ status: 201, description: 'Document records created', type: BulkResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  @ApiResponse({ status: 404, description: 'No documents supplied' })
  async bulk(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
    @Body() dto: BulkDto,
  ) {
    this.assert(internalToken, userId);
    if (!dto.documents?.length) throw new NotFoundException('No documents supplied');
    return { documents: await this.service.createMany(userId, dto.documents) };
  }

  @Get('documents')
  @ApiOperation({ summary: 'List and search the current user’s documents (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiHeader({ name: HEADERS.USER, description: 'Owner user ID propagated by the gateway', required: true })
  @ApiQuery({ name: 'search', required: false, description: 'Substring to match against original filenames' })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number, schema: { minimum: 1 } })
  @ApiQuery({ name: 'limit', required: false, type: Number, schema: { minimum: 1, maximum: 200 } })
  @ApiResponse({ status: 200, description: 'Paged document results', type: ListResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  async list(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
    @Query('search') search = '',
    @Query('category') category?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.assert(internalToken, userId);
    return this.service.list(userId, search, category, Number(page) || 1, Number(limit) || 50);
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Get a document by ID (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiHeader({ name: HEADERS.USER, description: 'Owner user ID propagated by the gateway', required: true })
  @ApiResponse({ status: 200, description: 'Document metadata', type: DocumentResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async get(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
    @Param('id') id: string,
  ): Promise<DocumentDto> {
    this.assert(internalToken, userId);
    return this.service.get(userId, id);
  }

  @Patch('documents/:id')
  @ApiOperation({ summary: 'Update a document’s name or category (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiHeader({ name: HEADERS.USER, description: 'Owner user ID propagated by the gateway', required: true })
  @ApiResponse({ status: 200, description: 'Updated document metadata', type: DocumentResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async update(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateDto,
  ): Promise<DocumentDto> {
    this.assert(internalToken, userId);
    return this.service.update(userId, id, dto);
  }

  @Delete('documents/:id')
  @ApiOperation({ summary: 'Soft-delete a document and queue file cleanup (internal)' })
  @ApiHeader({ name: HEADERS.INTERNAL, description: 'Internal service authentication token', required: true })
  @ApiHeader({ name: HEADERS.USER, description: 'Owner user ID propagated by the gateway', required: true })
  @ApiResponse({ status: 200, description: 'Document deleted', type: DeleteResponseDto })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async remove(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
    @Param('id') id: string,
  ) {
    this.assert(internalToken, userId);
    await this.service.remove(userId, id);
    return { message: 'Document deleted successfully' };
  }

  private assert(internalToken: string, userId: string) {
    if (internalToken !== env.internalToken) throw new UnauthorizedException('Invalid internal token');
    if (!userId) throw new UnauthorizedException('Missing user context');
  }
}
