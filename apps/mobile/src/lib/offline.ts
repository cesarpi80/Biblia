import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { z } from 'zod';

/** CLAUDE.md section 11: saved content lives on the device for 30 days at most. */
export const OFFLINE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const envelopeSchema = z.object({
  userId: z.string(),
  savedAt: z.number(),
  expiresAt: z.number(),
  data: z.unknown(),
});

function directory(): Directory {
  return new Directory(Paths.document, 'offline');
}

async function fileFor(userId: string, key: string): Promise<File> {
  const name = await digestStringAsync(CryptoDigestAlgorithm.SHA256, `${userId}:${key}`);
  return new File(directory(), `${name}.json`);
}

function readEnvelope(file: File, text: string) {
  try {
    const parsed = envelopeSchema.safeParse(JSON.parse(text));
    if (parsed.success) return parsed.data;
  } catch {
    // A damaged file is dropped below.
  }
  file.delete();
  return null;
}

/**
 * Keeps a copy for offline reading. `expiresAt` can only shorten the 30 days
 * (scripture expires 30 days after the server fetched it). Best effort: a
 * full disk never breaks the screen that asked.
 */
export async function saveOffline(
  userId: string,
  key: string,
  data: unknown,
  expiresAt: number = Date.now() + OFFLINE_MAX_AGE_MS,
): Promise<void> {
  try {
    const dir = directory();
    if (!dir.exists) dir.create({ intermediates: true });
    const savedAt = Date.now();
    const envelope = {
      userId,
      savedAt,
      expiresAt: Math.min(expiresAt, savedAt + OFFLINE_MAX_AGE_MS),
      data,
    };
    await (await fileFor(userId, key)).write(JSON.stringify(envelope));
  } catch {
    // Offline copies are a convenience; the online path already succeeded.
  }
}

/** The saved copy, or null when there is none or it expired (expired copies are deleted). */
export async function readOffline(userId: string, key: string): Promise<unknown> {
  try {
    const file = await fileFor(userId, key);
    if (!file.exists) return null;
    const envelope = readEnvelope(file, await file.text());
    if (!envelope || envelope.userId !== userId) return null;
    if (envelope.expiresAt <= Date.now()) {
      file.delete();
      return null;
    }
    return envelope.data;
  } catch {
    return null;
  }
}

export async function removeOffline(userId: string, key: string): Promise<void> {
  try {
    const file = await fileFor(userId, key);
    if (file.exists) file.delete();
  } catch {
    // Nothing to remove.
  }
}

/** Deletes every expired copy; run at startup so nothing outlives 30 days. */
export function purgeExpiredOffline(): void {
  try {
    const dir = directory();
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      const envelope = readEnvelope(entry, entry.textSync());
      if (envelope && envelope.expiresAt <= Date.now()) entry.delete();
    }
  } catch {
    // Retried on the next start.
  }
}

/** Removes everything saved for offline use (sign-out and account deletion). */
export function clearOffline(): void {
  try {
    const dir = directory();
    if (dir.exists) dir.delete();
  } catch {
    // Nothing saved.
  }
}
