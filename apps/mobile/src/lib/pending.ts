import { type BlockAnswer, blockAnswerSchema } from '@bibleapp/shared';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import type { ClientResult } from './api';

/**
 * Journal answers written offline wait in the system's secure storage
 * (Keychain / Keystore), never in plain files, and leave it once sent.
 * Secure storage holds small values, so each answer is split into chunks.
 */
const INDEX_KEY = 'bibleapp.pendingAnswers';
/** 600 UTF-16 units stay under the 2 KB per-value limit even at 3 bytes per character. */
const CHUNK = 600;

const indexSchema = z.array(
  z.object({ userId: z.string(), blockId: z.string(), chunks: z.number().int() }),
);
type PendingIndex = z.infer<typeof indexSchema>;

const chunkKey = (blockId: string, index: number) => `bibleapp.pendingAnswer.${blockId}.${index}`;

async function readIndex(): Promise<PendingIndex> {
  const raw = await SecureStore.getItemAsync(INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = indexSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function writeIndex(index: PendingIndex): Promise<void> {
  if (index.length === 0) await SecureStore.deleteItemAsync(INDEX_KEY);
  else await SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(index));
}

async function deleteChunks(blockId: string, chunks: number): Promise<void> {
  for (let i = 0; i < chunks; i += 1) await SecureStore.deleteItemAsync(chunkKey(blockId, i));
}

/** Keeps the latest answer for a block until it can be sent. */
export async function queueAnswer(
  userId: string,
  blockId: string,
  answer: BlockAnswer,
): Promise<void> {
  const index = await readIndex();
  const previous = index.find((entry) => entry.blockId === blockId);
  if (previous) await deleteChunks(blockId, previous.chunks);
  const text = JSON.stringify(answer);
  const chunks = Math.max(1, Math.ceil(text.length / CHUNK));
  for (let i = 0; i < chunks; i += 1) {
    await SecureStore.setItemAsync(chunkKey(blockId, i), text.slice(i * CHUNK, (i + 1) * CHUNK));
  }
  await writeIndex([
    ...index.filter((entry) => entry.blockId !== blockId),
    { userId, blockId, chunks },
  ]);
}

async function readAnswer(blockId: string, chunks: number): Promise<BlockAnswer | null> {
  let text = '';
  for (let i = 0; i < chunks; i += 1) {
    const part = await SecureStore.getItemAsync(chunkKey(blockId, i));
    if (part === null) return null;
    text += part;
  }
  try {
    const parsed = blockAnswerSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Answer still waiting to be sent for this block, if any. */
export async function pendingAnswer(userId: string, blockId: string): Promise<BlockAnswer | null> {
  const entry = (await readIndex()).find(
    (item) => item.blockId === blockId && item.userId === userId,
  );
  return entry ? readAnswer(blockId, entry.chunks) : null;
}

type Send = (blockId: string, answer: BlockAnswer) => Promise<ClientResult<unknown>>;

let flushing: Promise<void> | null = null;

/**
 * Sends the user's waiting answers. Stops at the first network failure; an
 * answer the server rejects (for example, its block was removed) is dropped.
 */
export function flushAnswers(userId: string, send: Send): Promise<void> {
  flushing ??= (async () => {
    try {
      for (const entry of await readIndex()) {
        if (entry.userId !== userId) continue;
        const answer = await readAnswer(entry.blockId, entry.chunks);
        if (answer) {
          const result = await send(entry.blockId, answer);
          if (!result.ok && result.error.code === 'errors.network') return;
          if (!result.ok && result.status === 401) return;
        }
        await deleteChunks(entry.blockId, entry.chunks);
        await writeIndex((await readIndex()).filter((item) => item.blockId !== entry.blockId));
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Removes every waiting answer (sign-out and account deletion). */
export async function clearPendingAnswers(): Promise<void> {
  for (const entry of await readIndex()) await deleteChunks(entry.blockId, entry.chunks);
  await writeIndex([]);
}
