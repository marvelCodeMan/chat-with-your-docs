import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrate } from '../src/db/migrate';
import { testEnv } from './env';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

export default async function setup(): Promise<void> {
  const url = testEnv().TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is not set. Copy .env.example to .env.');
  }
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
  } catch {
    throw new Error('The test database is unreachable. Start it with `docker compose up db`.');
  }
  try {
    // chat_test is disposable: rebuild it from the migrations on every run.
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(client, migrationsDir);
  } finally {
    await client.end();
  }
}
