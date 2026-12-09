export declare const HEADERS: Readonly<{
  USER: 'x-user-id';
  INTERNAL: 'x-internal-token';
  REQUEST_ID: 'x-request-id';
}>;

export declare const PUBLIC_PATHS: ReadonlyArray<string>;

export interface UserDto {
  id: string;
  email: string;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: UserDto;
  tokens: AuthTokens;
}

export interface VerifyResponse {
  userId: string;
  email: string;
}

/** Internal representation; includes fields the browser must never see. */
export interface DocumentDto {
  id: string;
  ownerId: string;
  storageKey: string;
  originalName: string;
  fileType: string;
  fileSize: number;
  category: string;
  status: 'active' | 'pending_cleanup' | 'deleted';
  uploadedAt: string;
}

/** Shape returned to the frontend (preserves the original monolith response). */
export interface PublicDocumentDto {
  id: string;
  originalName: string;
  fileType: string;
  fileSize: number;
  category: string;
  uploadedAt: string;
}

export interface StoredFileDto {
  key: string;
  mime: string;
  size: number;
  originalName: string;
}

export interface StorageUploadResponse {
  files: StoredFileDto[];
}

export interface SignResponse {
  url: string;
  expiresAt: string;
}

export interface ApiError {
  statusCode: number;
  message: string | string[];
}
