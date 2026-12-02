import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import { Client } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

export const EXIT_CODES = {
  SUCCESS: 0,
  CONFIG_ERROR: 1,
  QUERY_ERROR: 2,
  UNREACHABLE_HOST: 3,
};

const UNREACHABLE_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'EAI_AGAIN',
  'ENOTFOUND',
]);

const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;

/**
 * Extracts hostname from a Postgres connection string safely.
 *
 * @param {string} connectionString - Postgres connection URI
 * @returns {string} Parsed hostname or empty string when invalid
 */
export const parseConnectionHostname = (connectionString) => {
  try {
    return new URL(connectionString).hostname.toLowerCase();
  } catch {
    return '';
  }
};

/**
 * Detects whether a hostname points to the Cloudflare-proxied Supabase REST API
 * (`<project-ref>.supabase.co`) instead of Postgres (`db.<ref>.supabase.co` or `*.pooler.supabase.com`).
 *
 * @param {string} hostname - Target hostname
 * @returns {boolean} True when hostname is the Supabase API proxy domain
 */
export const isSupabaseCloudflareApiHost = (hostname) => {
  if (!hostname) {
    return false;
  }
  return /^[a-z0-9-]+\.supabase\.co$/i.test(hostname) && !/^db\./i.test(hostname);
};

/**
 * Checks if an error (including Node AggregateError) indicates an unreachable host or DNS/network timeout.
 *
 * @param {unknown} err - Caught error value
 * @returns {boolean} True when error represents an unreachable network endpoint
 */
export const isUnreachableNetworkError = (err) => {
  if (!err || typeof err !== 'object') {
    return false;
  }

  const record = /** @type {{ code?: unknown; errors?: unknown; cause?: unknown }} */ (err);
  if (typeof record.code === 'string' && UNREACHABLE_ERROR_CODES.has(record.code)) {
    return true;
  }

  if (Array.isArray(record.errors) && record.errors.some((nested) => isUnreachableNetworkError(nested))) {
    return true;
  }

  if (record.cause && isUnreachableNetworkError(record.cause)) {
    return true;
  }

  return false;
};

/**
 * Builds pg Client options with fast connection timeout and SSL handling for remote Supabase hosts.
 *
 * @param {string} connectionString - Postgres connection URI
 * @returns {import('pg').ClientConfig} Client configuration
 */
export const buildClientConfig = (connectionString) => {
  const hostname = parseConnectionHostname(connectionString);
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  let sslMode = '';
  try {
    sslMode = new URL(connectionString).searchParams.get('sslmode') ?? '';
  } catch {
    sslMode = '';
  }

  const useSsl = !isLocalHost && sslMode !== 'disable';

  return {
    connectionString,
    connectionTimeoutMillis: DEFAULT_CONNECT_TIMEOUT_MS,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
};

const outDir = path.resolve(process.cwd(), 'docs');
const today = new Date().toISOString().slice(0, 10);
const datedFile = path.join(outDir, `supabase_inspection_results_${today}.json`);
const latestFile = path.join(outDir, `supabase_inspection_results_latest.json`);
const previousFile = path.join(outDir, `supabase_inspection_results_previous.json`);

/**
 * Lista todas as tabelas no schema `public`.
 * @param {Client} client
 * @returns {Promise<string[]>}
 */
const listTables = async (client) => {
  const res = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type='BASE TABLE' ORDER BY table_name;`
  );
  return res.rows.map((r) => r.table_name);
};

/**
 * Retorna colunas de uma tabela.
 * @param {Client} client
 * @param {string} table
 * @returns {Promise<object[]>}
 */
const getColumns = async (client, table) => {
  const res = await client.query(
    `SELECT column_name, data_type, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_schema='public' AND table_name = $1
     ORDER BY ordinal_position;`,
    [table]
  );
  return res.rows;
};

/**
 * Retorna chaves primárias de uma tabela.
 * @param {Client} client
 * @param {string} table
 * @returns {Promise<string[]>}
 */
const getPrimaryKeys = async (client, table) => {
  const res = await client.query(
    `SELECT kcu.column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
     WHERE tc.table_schema='public' AND tc.table_name = $1 AND tc.constraint_type = 'PRIMARY KEY';`,
    [table]
  );
  return res.rows.map((r) => r.column_name);
};

/**
 * Retorna foreign keys de uma tabela.
 * @param {Client} client
 * @param {string} table
 * @returns {Promise<object[]>}
 */
const getForeignKeys = async (client, table) => {
  const res = await client.query(
    `SELECT
       kcu.column_name,
       ccu.table_schema AS foreign_table_schema,
       ccu.table_name AS foreign_table_name,
       ccu.column_name AS foreign_column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
     JOIN information_schema.constraint_column_usage ccu
       ON ccu.constraint_name = tc.constraint_name
     WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema='public' AND tc.table_name=$1;`,
    [table]
  );
  return res.rows;
};

/**
 * Retorna índices da tabela.
 * @param {Client} client
 * @param {string} table
 * @returns {Promise<object[]>}
 */
const getIndexes = async (client, table) => {
  const res = await client.query(
    `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' AND tablename=$1;`,
    [table]
  );
  return res.rows;
};

/**
 * Gera snapshot do schema e escreve arquivos em `docs/`.
 * @param {Client} client
 */
const inspect = async (client) => {
  const tables = await listTables(client);
  const result = { generated_at: new Date().toISOString(), tables: {} };

  for (const tableName of tables) {
    const [columns, pks, fks, indexes] = await Promise.all([
      getColumns(client, tableName),
      getPrimaryKeys(client, tableName),
      getForeignKeys(client, tableName),
      getIndexes(client, tableName),
    ]);
    result.tables[tableName] = { columns, primary_keys: pks, foreign_keys: fks, indexes };
  }

  await fs.mkdir(outDir, { recursive: true });

  // keep previous latest as backup if exists
  try {
    await fs.access(latestFile);
    await fs.rename(latestFile, previousFile);
  } catch {
    // ignore when latestFile does not exist
  }

  await fs.writeFile(datedFile, JSON.stringify(result, null, 2), 'utf8');
  await fs.writeFile(latestFile, JSON.stringify(result, null, 2), 'utf8');
  console.log('Wrote schema snapshot to', datedFile);
  console.log('Latest snapshot written to', latestFile);
};

/**
 * Entrypoint for CLI execution.
 *
 * Sets `process.exitCode` according to `EXIT_CODES`:
 * - `0` (`SUCCESS`): schema snapshot generated
 * - `1` (`CONFIG_ERROR`): `DATABASE_URL` and `SUPABASE_DB_URL` missing
 * - `2` (`QUERY_ERROR`): unexpected SQL, authentication, or filesystem failure
 * - `3` (`UNREACHABLE_HOST`): Cloudflare API proxy host or network/DNS timeout
 *
 * @returns {Promise<void>} Resolves once schema inspection and cleanup complete
 */
export const main = async () => {
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) {
    console.error('ERROR: set DATABASE_URL or SUPABASE_DB_URL (Postgres connection string with sufficient privileges)');
    process.exitCode = EXIT_CODES.CONFIG_ERROR;
    return;
  }

  const hostname = parseConnectionHostname(databaseUrl);
  if (isSupabaseCloudflareApiHost(hostname)) {
    console.error(
      `Supabase host "${hostname}" points to the REST/Cloudflare API proxy and does not expose PostgreSQL on port 5432. Configure the Supabase IPv4 Session Pooler (*.pooler.supabase.com:5432) instead.`
    );
    process.exitCode = EXIT_CODES.UNREACHABLE_HOST;
    return;
  }

  const client = new Client(buildClientConfig(databaseUrl));

  try {
    await client.connect();
    await inspect(client);
  } catch (err) {
    console.error('Failed to inspect schema:', err && typeof err === 'object' && 'message' in err && err.message ? err.message : err);
    process.exitCode = isUnreachableNetworkError(err)
      ? EXIT_CODES.UNREACHABLE_HOST
      : EXIT_CODES.QUERY_ERROR;
  } finally {
    try {
      await client.end();
    } catch (endErr) {
      console.warn(
        'Warning: failed to close Postgres client cleanly:',
        endErr && typeof endErr === 'object' && 'message' in endErr && endErr.message ? endErr.message : endErr
      );
    }
  }
};

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  await main();
}
