import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { readFileSync } from 'fs';
import * as nodemailer from 'nodemailer';
import { AuthResponse, AuthTokens, UserDto, VerifyResponse } from '@docu/contracts';
import { env } from './config';
import { pool, initializeDatabase } from './db';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
}

interface RegistrationChallengeRow {
  id: string;
  email: string;
  password_hash: string;
  code_hash: string;
  attempts: number;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly privateKey: string;
  private readonly emailTransporter: nodemailer.Transporter | null;

  constructor() {
    try {
      this.privateKey = readFileSync(env.privateKeyPath, 'utf8');
    } catch {
      throw new Error('JWT private key missing. Run `npm run keys` from the repository root.');
    }
    this.emailTransporter = env.smtp.host && env.smtp.user && env.smtp.password && env.smtp.from
      ? nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.secure,
        auth: { user: env.smtp.user, pass: env.smtp.password },
      })
      : null;
  }

  async onModuleInit() {
    await initializeDatabase();
  }

  async requestRegistrationLink(
    email: string,
    password: string,
  ): Promise<{ challengeId: string; expiresInSeconds: number }> {
    const normalized = email.trim().toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalized]);
    if (existing.rowCount) throw new ConflictException('An account with that email already exists');
    if (!this.emailTransporter) {
      throw new ServiceUnavailableException('Email verification is not configured. Set the SMTP environment variables.');
    }

    const recentChallenge = await pool.query(
      `SELECT id FROM registration_verification_challenges
       WHERE email = $1 AND created_at > NOW() - INTERVAL '1 minute'
       LIMIT 1`,
      [normalized],
    );
    if (recentChallenge.rowCount) {
      throw new HttpException(
        'Please wait one minute before requesting another verification link.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const token = randomBytes(32).toString('hex');
    const tokenHash = this.hashVerificationToken(token);
    const passwordHash = await bcrypt.hash(password, 10);

    const challenge = await pool.query<{ id: string }>(
      `INSERT INTO registration_verification_challenges (email, password_hash, code_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')
       RETURNING id`,
      [normalized, passwordHash, tokenHash],
    );
    const challengeId = challenge.rows[0].id;
    const baseUrl = env.appBaseUrl.replace(/\/+$/, '');
    const verificationLink = `${baseUrl}/?challengeId=${encodeURIComponent(challengeId)}&token=${encodeURIComponent(token)}`;

    try {
      await this.emailTransporter.sendMail({
        from: env.smtp.from,
        to: normalized,
        subject: 'Verify your DocuVault email address',
        text: `Click the link below to verify your DocuVault email address and complete your sign-up (expires in 10 minutes):\n\n${verificationLink}`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="margin: 0 0 12px;">Verify your DocuVault email</h2>
            <p>Click the button below to verify your email address and finish creating your account. This link expires in 10 minutes.</p>
            <p style="margin: 24px 0;">
              <a href="${verificationLink}" style="background: #2563eb; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">
                Verify email and sign up
              </a>
            </p>
            <p style="font-size: 12px; color: #64748b;">Or copy and paste this link into your browser:<br/>${verificationLink}</p>
          </div>
        `,
      });
    } catch (error) {
      await pool.query('DELETE FROM registration_verification_challenges WHERE id = $1', [challengeId]);
      console.error('[auth] Verification email delivery failed:', error);
      throw new ServiceUnavailableException('Could not send the verification email. Check the SMTP configuration.');
    }

    await pool.query(
      `UPDATE registration_verification_challenges
       SET consumed_at = NOW()
       WHERE email = $1 AND id <> $2 AND consumed_at IS NULL`,
      [normalized, challengeId],
    );
    return { challengeId, expiresInSeconds: 600 };
  }

  async register(challengeId: string, token: string): Promise<AuthResponse> {
    const result = await pool.query<RegistrationChallengeRow>(
      `SELECT id, email, password_hash, code_hash, attempts
       FROM registration_verification_challenges
       WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW()`,
      [challengeId],
    );
    const challenge = result.rows[0];
    if (!challenge || challenge.attempts >= 5) {
      throw new UnauthorizedException('Invalid or expired email verification link.');
    }

    const expected = Buffer.from(challenge.code_hash);
    const actual = Buffer.from(this.hashVerificationToken(token));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await pool.query(
        `UPDATE registration_verification_challenges
         SET attempts = attempts + 1
         WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW() AND attempts < 5`,
        [challengeId],
      );
      throw new UnauthorizedException('Invalid or expired email verification link.');
    }

    const consumed = await pool.query<{ email: string; password_hash: string }>(
      `UPDATE registration_verification_challenges
       SET consumed_at = NOW()
       WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW() AND attempts < 5
       RETURNING email, password_hash`,
      [challengeId],
    );
    if (!consumed.rows[0]) {
      throw new UnauthorizedException('Invalid or expired email verification link.');
    }

    const user = await pool.query<UserRow>(
      `INSERT INTO users (email, password_hash)
       VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING
       RETURNING *`,
      [consumed.rows[0].email, consumed.rows[0].password_hash],
    );
    if (!user.rows[0]) throw new ConflictException('An account with that email already exists');
    return this.buildAuthResponse(user.rows[0]);
  }

  async login(email: string, password: string): Promise<AuthResponse> {
    const user = await this.authenticate(email, password);
    return this.buildAuthResponse(user);
  }

  async requestPasswordReset(email: string): Promise<{ expiresInSeconds: number }> {
    const normalized = email.trim().toLowerCase();
    const userResult = await pool.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1',
      [normalized],
    );
    if (!userResult.rows[0]) return { expiresInSeconds: 600 };
    if (!this.emailTransporter) {
      throw new ServiceUnavailableException('Email password reset is not configured. Set the SMTP environment variables.');
    }

    const recent = await pool.query(
      `SELECT id FROM password_reset_challenges
       WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 minute'
       LIMIT 1`,
      [userResult.rows[0].id],
    );
    if (recent.rowCount) {
      throw new HttpException(
        'Please wait one minute before requesting another reset link.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const token = randomBytes(32).toString('hex');
    const challenge = await pool.query<{ id: string }>(
      `INSERT INTO password_reset_challenges (user_id, code_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
       RETURNING id`,
      [userResult.rows[0].id, this.hashVerificationToken(token)],
    );
    const baseUrl = env.appBaseUrl.replace(/\/+$/, '');
    const resetLink = `${baseUrl}/?resetChallengeId=${encodeURIComponent(challenge.rows[0].id)}&resetToken=${encodeURIComponent(token)}`;

    await pool.query(
      `UPDATE password_reset_challenges
       SET consumed_at = NOW()
       WHERE user_id = $1 AND id <> $2 AND consumed_at IS NULL`,
      [userResult.rows[0].id, challenge.rows[0].id],
    );

    try {
      await this.emailTransporter.sendMail({
        from: env.smtp.from,
        to: normalized,
        subject: 'Reset your DocuVault password',
        text: `Reset your password using this link (expires in 10 minutes):\n\n${resetLink}`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="margin: 0 0 12px;">Reset your DocuVault password</h2>
            <p>Use the button below to choose a new password. This link expires in 10 minutes.</p>
            <p style="margin: 24px 0;">
              <a href="${resetLink}" style="background: #2563eb; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">
                Reset password
              </a>
            </p>
          </div>
        `,
      });
    } catch (error) {
      await pool.query('DELETE FROM password_reset_challenges WHERE id = $1', [challenge.rows[0].id]);
      console.error('[auth] Password reset email delivery failed:', error);
      throw new ServiceUnavailableException('Could not send the password reset email. Check the SMTP configuration.');
    }

    return { expiresInSeconds: 600 };
  }

  async resetPassword(
    challengeId: string,
    token: string,
    newPassword: string,
  ): Promise<{ success: boolean }> {
    const result = await pool.query<{ id: string; user_id: string; code_hash: string; attempts: number }>(
      `SELECT id, user_id, code_hash, attempts
       FROM password_reset_challenges
       WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW()`,
      [challengeId],
    );
    const challenge = result.rows[0];
    if (!challenge || challenge.attempts >= 5) {
      throw new UnauthorizedException('Invalid or expired password reset link.');
    }

    const expected = Buffer.from(challenge.code_hash);
    const actual = Buffer.from(this.hashVerificationToken(token));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await pool.query(
        `UPDATE password_reset_challenges
         SET attempts = attempts + 1
         WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW() AND attempts < 5`,
        [challengeId],
      );
      throw new UnauthorizedException('Invalid or expired password reset link.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const consumed = await pool.query(
      `UPDATE password_reset_challenges
       SET consumed_at = NOW()
       WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW() AND attempts < 5
       RETURNING id`,
      [challengeId],
    );
    if (!consumed.rows[0]) throw new UnauthorizedException('Invalid or expired password reset link.');

    await pool.query(
      'UPDATE users SET password_hash = $1 WHERE id = $2',
      [passwordHash, challenge.user_id],
    );
    await pool.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [challenge.user_id],
    );
    return { success: true };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(refreshToken, this.privateKey, {
        algorithms: ['RS256'],
        issuer: 'docusoace',
        audience: 'docusoace-api',
      }) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.type !== 'refresh') throw new UnauthorizedException('Not a refresh token');

    // Stored values are bcrypt hashes, so find the matching row by comparison,
    // then revoke it. This makes refresh tokens single-use (rotation).
    const candidates = await pool.query(
      'SELECT id, token_hash FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL',
      [payload.sub],
    );
    let matched = false;
    for (const candidate of candidates.rows) {
      if (await bcrypt.compare(refreshToken, candidate.token_hash)) {
        await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [candidate.id]);
        matched = true;
        break;
      }
    }
    if (!matched) throw new UnauthorizedException('Refresh token has already been used or revoked');

    const user = await this.getById(payload.sub);
    return this.issueTokens(user);
  }

  async getById(id: string): Promise<UserDto> {
    const result = await pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
    if (!result.rows[0]) throw new NotFoundException('User not found');
    return this.toDto(result.rows[0]);
  }

  async verifyInternal(userId: string): Promise<VerifyResponse> {
    const user = await this.getById(userId);
    return { userId: user.id, email: user.email };
  }

  private async authenticate(email: string, password: string): Promise<UserRow> {
    const result = await pool.query<UserRow>(
      'SELECT * FROM users WHERE email = $1',
      [email.trim().toLowerCase()],
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return user;
  }

  private async buildAuthResponse(user: UserRow): Promise<AuthResponse> {
    return { user: this.toDto(user), tokens: await this.issueTokens(this.toDto(user)) };
  }

  private async issueTokens(user: UserDto): Promise<AuthTokens> {
    const common = { issuer: 'docusoace', audience: 'docusoace-api', algorithm: 'RS256' as const };
    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, type: 'access' },
      this.privateKey,
      { ...common, expiresIn: env.accessTtl as jwt.SignOptions['expiresIn'] },
    );
    const refreshToken = jwt.sign(
      { sub: user.id, type: 'refresh' },
      this.privateKey,
      { ...common, expiresIn: env.refreshTtl as jwt.SignOptions['expiresIn'] },
    );

    await pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
      [user.id, await bcrypt.hash(refreshToken, 10)],
    );

    return { accessToken, refreshToken };
  }

  private hashVerificationToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private toDto(row: UserRow): UserDto {
    return { id: row.id, email: row.email, createdAt: row.created_at.toISOString() };
  }
}
