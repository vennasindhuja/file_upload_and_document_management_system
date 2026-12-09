import { Body, Controller, Get, Headers, Inject, Post, UnauthorizedException } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HEADERS, AuthResponse, AuthTokens, UserDto, VerifyResponse } from '@docu/contracts';
import { AuthService } from './auth.service';
import {
  LoginDto,
  RefreshDto,
  RegisterDto,
  RequestPasswordResetDto,
  ResetPasswordDto,
  VerifyRegistrationDto,
} from './auth.dto';
import { env } from './config';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly service: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Complete registration using an email verification link' })
  @ApiResponse({ status: 201, description: 'Account created and authentication tokens returned' })
  @ApiResponse({ status: 401, description: 'Verification link is invalid, expired, or already used' })
  register(@Body() dto: VerifyRegistrationDto): Promise<AuthResponse> {
    return this.service.register(dto.challengeId, dto.token);
  }

  @Post('register/request-link')
  @ApiOperation({ summary: 'Request an email verification link' })
  @ApiResponse({
    status: 201,
    description: 'Verification link sent',
    schema: {
      type: 'object',
      properties: {
        challengeId: { type: 'string', format: 'uuid' },
        expiresInSeconds: { type: 'integer', example: 600 },
      },
    },
  })
  @ApiResponse({ status: 409, description: 'An account with this email already exists' })
  requestRegistrationLink(@Body() dto: RegisterDto): Promise<{ challengeId: string; expiresInSeconds: number }> {
    return this.service.requestRegistrationLink(dto.email, dto.password);
  }

  @Post('login')
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiResponse({ status: 201, description: 'User profile and access/refresh tokens returned' })
  @ApiResponse({ status: 401, description: 'Email or password is invalid' })
  login(@Body() dto: LoginDto): Promise<AuthResponse> {
    return this.service.login(dto.email, dto.password);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Rotate the refresh token and issue new tokens' })
  @ApiResponse({ status: 201, description: 'New access and refresh tokens returned' })
  @ApiResponse({ status: 401, description: 'Refresh token is invalid, expired, or already used' })
  refresh(@Body() dto: RefreshDto): Promise<AuthTokens> {
    return this.service.refresh(dto.refreshToken);
  }

  @Post('password/request-reset')
  @ApiOperation({ summary: 'Request a password-reset email' })
  @ApiResponse({ status: 201, description: 'Reset instructions sent if the account exists' })
  requestPasswordReset(@Body() dto: RequestPasswordResetDto): Promise<{ expiresInSeconds: number }> {
    return this.service.requestPasswordReset(dto.email);
  }

  @Post('password/reset')
  @ApiOperation({ summary: 'Set a new password using the emailed reset link' })
  @ApiResponse({ status: 201, description: 'Password changed successfully' })
  @ApiResponse({ status: 401, description: 'Reset link is invalid, expired, or already used' })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<{ success: boolean }> {
    return this.service.resetPassword(dto.challengeId, dto.token, dto.newPassword);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the current user profile' })
  @ApiHeader({
    name: HEADERS.USER,
    description: 'User context propagated by the gateway',
    required: true,
  })
  @ApiResponse({ status: 200, description: 'User profile returned' })
  @ApiResponse({ status: 401, description: 'User context is missing' })
  me(@Headers(HEADERS.USER) userId: string): Promise<UserDto> {
    if (!userId) throw new UnauthorizedException('Missing user context');
    return this.service.getById(userId);
  }

  /** Internal-only check used by other services when a broker is introduced. */
  @Get('verify')
  @ApiOperation({ summary: 'Verify internal user context (service-to-service only)' })
  @ApiHeader({
    name: HEADERS.INTERNAL,
    description: 'Internal service authentication token',
    required: true,
  })
  @ApiHeader({
    name: HEADERS.USER,
    description: 'User ID to verify',
    required: true,
  })
  @ApiResponse({ status: 200, description: 'Verified user ID and email returned' })
  @ApiResponse({ status: 401, description: 'Internal token or user context is invalid' })
  verify(
    @Headers(HEADERS.INTERNAL) internalToken: string,
    @Headers(HEADERS.USER) userId: string,
  ): Promise<VerifyResponse> {
    if (internalToken !== env.internalToken) throw new UnauthorizedException('Invalid internal token');
    if (!userId) throw new UnauthorizedException('Missing user context');
    return this.service.verifyInternal(userId);
  }
}
