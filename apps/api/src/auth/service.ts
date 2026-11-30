import type {
  AuthResponse,
  AuthTokens,
  LoginInput,
  PublicUser,
  RegisterInput,
} from '@bibleapp/shared';
import type { Db } from '../db';
import { AppError, unauthorized } from '../errors';
import { Prisma, type User } from '../generated/prisma/client';
import { hashPassword, verifyAgainstDummy, verifyPassword } from './password';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS, type TokenService } from './tokens';

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    locale: user.locale,
    track: user.track,
    role: user.role,
    churchId: user.churchId,
    reminderTime: user.reminderTime,
    timeZone: user.timeZone,
  };
}

export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly tokens: TokenService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.db.user.create({
        data: {
          email: input.email,
          passwordHash,
          displayName: input.displayName,
          locale: input.locale,
          track: input.track ?? null,
          role: 'visitor',
        },
      });
      return { user: toPublicUser(user), tokens: await this.issueTokens(user.id) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'errors.emailTaken');
      }
      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.db.user.findUnique({ where: { email: input.email } });
    const valid = user
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyAgainstDummy(input.password);
    if (!user || !valid) throw new AppError(401, 'errors.invalidCredentials');
    return { user: toPublicUser(user), tokens: await this.issueTokens(user.id) };
  }

  /**
   * Rotates the refresh token. Presenting a token that was already rotated or
   * revoked is treated as theft: every session of that user is revoked.
   */
  async refresh(refreshToken: string): Promise<AuthResponse> {
    const claims = await this.tokens.verifyRefreshToken(refreshToken);
    if (!claims) throw unauthorized();

    const stored = await this.db.refreshToken.findUnique({ where: { id: claims.tokenId } });
    if (!stored || stored.userId !== claims.userId) throw unauthorized();
    if (stored.revokedAt) {
      await this.revokeAllForUser(stored.userId);
      throw unauthorized();
    }
    if (stored.expiresAt <= new Date()) throw unauthorized();

    const user = await this.db.user.findUnique({ where: { id: stored.userId } });
    if (!user) throw unauthorized();

    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    const next = await this.db.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({ data: { userId: user.id, expiresAt } });
      const { count } = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedBy: created.id },
      });
      // Another request rotated this token first: treat it as reuse.
      if (count === 0) throw unauthorized();
      return created;
    });

    return {
      user: toPublicUser(user),
      tokens: {
        accessToken: await this.tokens.signAccessToken(user.id),
        refreshToken: await this.tokens.signRefreshToken(user.id, next.id, expiresAt),
        accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
      },
    };
  }

  /** Revokes the given refresh token. Invalid tokens are ignored. */
  async logout(refreshToken: string): Promise<void> {
    const claims = await this.tokens.verifyRefreshToken(refreshToken);
    if (!claims) return;
    await this.db.refreshToken.updateMany({
      where: { id: claims.tokenId, userId: claims.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Store requirement: the user deletes their own account. Answers, prayer
   * requests, reactions, progress and devices go with it (cascades); a church
   * application still pending is withdrawn. The last pastor must hand over first.
   */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw unauthorized();
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw new AppError(403, 'errors.wrongPassword');
    }
    if (user.role === 'pastor' && user.churchId) {
      const pastors = await this.db.user.count({
        where: { churchId: user.churchId, role: 'pastor' },
      });
      if (pastors <= 1) throw new AppError(409, 'errors.lastPastor');
    }
    await this.db.$transaction([
      this.db.church.deleteMany({ where: { applicantId: userId, status: 'pending' } }),
      this.db.user.delete({ where: { id: userId } }),
    ]);
  }

  private async revokeAllForUser(userId: string): Promise<void> {
    await this.db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(userId: string): Promise<AuthTokens> {
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    const stored = await this.db.refreshToken.create({ data: { userId, expiresAt } });
    return {
      accessToken: await this.tokens.signAccessToken(userId),
      refreshToken: await this.tokens.signRefreshToken(userId, stored.id, expiresAt),
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}
