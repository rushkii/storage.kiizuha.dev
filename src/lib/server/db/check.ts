import postgres from 'postgres';
import journal from '../../../../drizzle/meta/_journal.json' with { type: 'json' };

// Loaded by `vite.config.ts`, so it can't import `$app/*` or `#lib/*` modules.

// The production image has no drizzle-kit, so it ships its own migration script.
const MIGRATE = '`pnpm db:migrate` (in the Docker image: `node scripts/migrate.js`)';

/** The database can't serve the app yet. The message says what is wrong and how to fix it. */
export class DatabaseNotReadyError extends Error {
  constructor(problem: string, fix: string) {
    super(`Database is not ready: ${problem}\n${fix}`);
    this.name = 'DatabaseNotReadyError';
    this.stack = this.message;
  }
}

const errorCode = (error: unknown) =>
  error instanceof Error && 'code' in error ? String(error.code) : undefined;

const DROPPED_CONNECTION = ['ECONNRESET', 'CONNECTION_CLOSED'];

/** When the newest applied migration was generated, or 0 if none has been applied. */
const lastAppliedMigration = async (client: postgres.Sql, retries = 5): Promise<number> => {
  try {
    const [row] = await client<{ created_at: string }[]>`
      select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1
    `;
    return Number(row?.created_at ?? 0);
  } catch (error) {
    // Undefined table or schema: the migrator has never run on this database.
    if (['42P01', '3F000'].includes(errorCode(error) ?? '')) return 0;
    // On Windows, Postgres can drop a refused connection before its reason arrives (e.g. the
    // database doesn't exist). Asking again gets the reason.
    if (retries > 0 && DROPPED_CONNECTION.includes(errorCode(error) ?? '')) {
      return lastAppliedMigration(client, retries - 1);
    }
    throw error;
  }
};

/**
 * Throws unless the database is reachable and has every migration this version of the app needs.
 * Only reads. A database with newer migrations passes, so an older release can still start.
 */
export const assertDatabaseReady = async (url: string | undefined) => {
  if (!url) throw new DatabaseNotReadyError('DATABASE_URL is not set.', 'Set it in `.env`.');

  const client = postgres(url, { max: 1, connect_timeout: 10 });
  const { host, port, database } = client.options;
  const server = `${host[0]}:${port[0]}`;

  try {
    const lastApplied = await lastAppliedMigration(client);
    const pending = journal.entries.filter(({ when }) => when > lastApplied);
    if (pending.length > 0) {
      throw new DatabaseNotReadyError(
        `"${database}" on ${server} is missing ${pending.length} of ${journal.entries.length} migrations.`,
        `Run ${MIGRATE}.`
      );
    }
  } catch (error) {
    switch (errorCode(error)) {
      case '3D000':
        throw new DatabaseNotReadyError(
          `"${database}" does not exist on ${server}.`,
          `Create it or fix DATABASE_URL, then run ${MIGRATE}.`
        );
      case '28P01':
      case '28000':
        throw new DatabaseNotReadyError(
          `${server} rejected the login.`,
          'Check the user and password in DATABASE_URL.'
        );
      case 'ECONNREFUSED':
      case 'ECONNRESET':
      case 'CONNECTION_CLOSED':
      case 'ENOTFOUND':
      case 'CONNECT_TIMEOUT':
        throw new DatabaseNotReadyError(
          `can't connect to ${server}.`,
          'Start Postgres or fix DATABASE_URL.'
        );
      default:
        throw error;
    }
  } finally {
    await client.end({ timeout: 1 });
  }
};
