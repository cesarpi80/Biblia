import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { z } from 'zod';

/**
 * Encryption at rest for sensitive data (journal answers, private prayer
 * requests): AES-256-GCM with a server-only key. The stored envelope never
 * contains the plain value.
 */
const envelopeSchema = z.object({
  v: z.literal(1),
  iv: z.string(),
  tag: z.string(),
  data: z.string(),
});
export type SealedEnvelope = z.infer<typeof envelopeSchema>;

export class Sealer {
  private readonly key: Buffer;

  /** @param hexKey 32-byte key as 64 hex characters (DATA_ENCRYPTION_KEY). */
  constructor(hexKey: string) {
    this.key = Buffer.from(hexKey, 'hex');
    if (this.key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes (64 hex)');
  }

  seal(value: unknown): SealedEnvelope {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return {
      v: 1,
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      data: data.toString('base64'),
    };
  }

  /** Returns the decrypted value, or null if the envelope is malformed or was tampered with. */
  open(stored: unknown): unknown {
    const envelope = envelopeSchema.safeParse(stored);
    if (!envelope.success) return null;
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key,
        Buffer.from(envelope.data.iv, 'base64'),
      );
      decipher.setAuthTag(Buffer.from(envelope.data.tag, 'base64'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(envelope.data.data, 'base64')),
        decipher.final(),
      ]);
      return JSON.parse(plain.toString('utf8')) as unknown;
    } catch {
      return null;
    }
  }
}
