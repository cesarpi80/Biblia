import { jwtVerify, SignJWT } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const ISSUER = 'bibleapp';
const ACCESS_AUDIENCE = 'bibleapp:access';
const REFRESH_AUDIENCE = 'bibleapp:refresh';

export interface TokenSecrets {
  access: string;
  refresh: string;
}

export class TokenService {
  private readonly accessKey: Uint8Array;
  private readonly refreshKey: Uint8Array;

  constructor(secrets: TokenSecrets) {
    const encoder = new TextEncoder();
    this.accessKey = encoder.encode(secrets.access);
    this.refreshKey = encoder.encode(secrets.refresh);
  }

  signAccessToken(userId: string): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(ACCESS_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.accessKey);
  }

  /** Returns the user id, or null when the token is invalid or expired. */
  async verifyAccessToken(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: ISSUER,
        audience: ACCESS_AUDIENCE,
        algorithms: ['HS256'],
      });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }

  signRefreshToken(userId: string, tokenId: string, expiresAt: Date): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setJti(tokenId)
      .setIssuer(ISSUER)
      .setAudience(REFRESH_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.refreshKey);
  }

  async verifyRefreshToken(token: string): Promise<{ userId: string; tokenId: string } | null> {
    try {
      const { payload } = await jwtVerify(token, this.refreshKey, {
        issuer: ISSUER,
        audience: REFRESH_AUDIENCE,
        algorithms: ['HS256'],
      });
      if (!payload.sub || !payload.jti) return null;
      return { userId: payload.sub, tokenId: payload.jti };
    } catch {
      return null;
    }
  }
}
