import type { Db } from '../db';

/**
 * The central church filter (CLAUDE.md section 4): every community table is
 * read and written through this client, which forces `church_id` into the
 * where clause of every query and into the data of every create. Routes never
 * filter by church by hand.
 *
 * Writes must use scalar ids (`userId`, not `user: { connect }`) so the
 * injected `churchId` stays valid.
 */
const SCOPED_MODELS = new Set([
  'Announcement',
  'Sermon',
  'PrayerRequest',
  'PrayerReaction',
  'Event',
  'ContactRequest',
  'Report',
]);

const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
]);

type Args = Record<string, unknown>;

const asArgs = (value: unknown): Args =>
  typeof value === 'object' && value !== null ? (value as Args) : {};

function withChurch(value: unknown, churchId: string): Args {
  return { ...asArgs(value), churchId };
}

export function scopeArgs(operation: string, rawArgs: unknown, churchId: string): Args {
  const args = { ...asArgs(rawArgs) };
  if (WHERE_OPERATIONS.has(operation)) {
    args.where = withChurch(args.where, churchId);
  } else if (operation === 'create') {
    args.data = withChurch(args.data, churchId);
  } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
    args.data = Array.isArray(args.data)
      ? args.data.map((row) => withChurch(row, churchId))
      : withChurch(args.data, churchId);
  } else if (operation === 'upsert') {
    args.where = withChurch(args.where, churchId);
    args.create = withChurch(args.create, churchId);
  } else {
    throw new Error(`Unsupported operation on a church-scoped model: ${operation}`);
  }
  return args;
}

export function churchScoped(db: Db, churchId: string) {
  return db.$extends({
    name: 'church-scope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!SCOPED_MODELS.has(model)) return query(args);
          return query(scopeArgs(operation, args, churchId));
        },
      },
    },
  });
}

export type ChurchDb = ReturnType<typeof churchScoped>;
