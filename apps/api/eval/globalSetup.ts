import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrate } from '../src/db/migrate';
import { readEnvFile } from '../test/env';
import { EVAL_DATABASE, evalEnv } from './env';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

async function withClient(url: string, work: (client: pg.Client) => Promise<void>): Promise<void> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
  } catch {
    throw new Error('The database is unreachable. Start it with `docker compose up db`.');
  }
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

export default async function setup(): Promise<void> {
  const serverUrl = readEnvFile().DATABASE_URL ?? '';
  const evalUrl = evalEnv().DATABASE_URL ?? '';
  await withClient(serverUrl, async (client) => {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      EVAL_DATABASE,
    ]);
    if (rowCount === 0) await client.query(`CREATE DATABASE ${EVAL_DATABASE}`);
  });
  // chat_eval is disposable: every run starts from the migrations and the generated eval set.
  await withClient(evalUrl, async (client) => {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(client, migrationsDir);
  });
}
