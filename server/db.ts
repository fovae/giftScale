import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SETTINGS, type EngineSettings } from '../engine/settings';
import { seedTaxonomyAndCards } from './seed/run';

const here = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.GIFTSCALE_DB ?? join(here, '..', 'data', 'giftscale.db');

export type DB = DatabaseSync;
let instance: DB | null = null;

/** Bumped when the card set / taxonomy changes incompatibly. Old databases must be reseeded explicitly. */
export const CONTENT_VERSION = 2;
export const SCHEMA_SQL = () => readFileSync(join(here, 'schema.sql'), 'utf8');

export class OutdatedDbError extends Error {}

export function contentVersion(db: DB): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

export function openDb(path = DB_PATH, opts: { allowOutdated?: boolean } = {}): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const fresh = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'categories'").get();
  if (!fresh && contentVersion(db) < CONTENT_VERSION) {
    if (opts.allowOutdated) return db;
    throw new OutdatedDbError(
      `База ${path} создана для старого набора карточек (версия ${contentVersion(db)}, нужна ${CONTENT_VERSION}).\n` +
      'Выполните «npm run reseed»: будет сделана резервная копия, затем карточки и ответы заменятся новыми. Владелец и профили сохранятся.');
  }
  db.exec(SCHEMA_SQL());
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM categories').get() as { n: number };
  if (n === 0) {
    seedTaxonomyAndCards(db);
    db.exec(`PRAGMA user_version = ${CONTENT_VERSION}`);
  }
  return db;
}

export function db(): DB {
  if (!instance) instance = openDb();
  return instance;
}

let txDepth = 0;
/** Transaction helper; nested calls become savepoints so an outer transaction stays atomic. */
export function tx<T>(d: DB, fn: () => T): T {
  const sp = `sp${txDepth}`;
  const nested = d.isTransaction;
  d.exec(nested ? `SAVEPOINT ${sp}` : 'BEGIN');
  txDepth++;
  try {
    const r = fn();
    d.exec(nested ? `RELEASE ${sp}` : 'COMMIT');
    return r;
  } catch (e) {
    d.exec(nested ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK');
    throw e;
  } finally {
    txDepth--;
  }
}

export function getSettings(d: DB): EngineSettings {
  const rows = d.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const stored = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    weights: { ...DEFAULT_SETTINGS.weights, ...(stored.weights ?? {}) },
    distribution: { ...DEFAULT_SETTINGS.distribution, ...(stored.distribution ?? {}) },
    ridge: { ...DEFAULT_SETTINGS.ridge, ...(stored.ridge ?? {}) },
  };
}

export function saveSettings(d: DB, s: Partial<EngineSettings>) {
  const stmt = d.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  tx(d, () => {
    for (const [k, v] of Object.entries(s)) stmt.run(k, JSON.stringify(v));
  });
}
