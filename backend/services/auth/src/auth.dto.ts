import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, IsUUID, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({
    example: 'admin@example.com',
    description: 'Email address for the account',
    format: 'email',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'ExamplePassword123',
    description: 'Account password (at least 8 characters)',
    format: 'password',
    minLength: 8,
    writeOnly: true,
  })
  @IsString()
  @MinLength(8)
  password: string;
}

export class LoginDto {
  @ApiProperty({
    example: 'admin@example.com',
    description: 'Registered email address',
    format: 'email',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'ExamplePassword123',
    description: 'User password',
    format: 'password',
    writeOnly: true,
  })
  @IsString()
  password: string;
}

export class VerifyRegistrationDto {
  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Challenge ID from the registration-link response',
    format: 'uuid',
  })
  @IsUUID()
  challengeId: string;

  @ApiProperty({
    example: '0123456789abcdef0123456789abcdef',
    description: 'Verification token from the email link',
    minLength: 32,
  })
  @IsString()
  @MinLength(32)
  token: string;
}

export class RefreshDto {
  @ApiProperty({
    example: 'refresh-token-from-login-response',
    description: 'Refresh token returned by login',
    format: 'password',
  })
  @IsString()
  refreshToken: string;
}

export class RequestPasswordResetDto {
  @ApiProperty({
    example: 'admin@example.com',
    description: 'Email address associated with the account',
    format: 'email',
  })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Challenge ID from the password-reset request',
    format: 'uuid',
  })
  @IsUUID()
  challengeId: string;

  @ApiProperty({
    example: '0123456789abcdef0123456789abcdef',
    description: 'Reset token from the email link',
    minLength: 32,
  })
  @IsString()
  @MinLength(32)
  token: string;

  @ApiProperty({
    example: 'NewExamplePassword123',
    description: 'New account password (at least 8 characters)',
    format: 'password',
    minLength: 8,
    writeOnly: true,
  })
  @IsString()
  @MinLength(8)
  newPassword: string;
}
