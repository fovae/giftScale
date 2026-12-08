// Replace the card set and taxonomy with the current seed (v2), keeping the owner account and recipient profiles.
// Answers, comparisons and sessions are tied to the old cards, so they are removed — after a full backup.
//   npm run reseed            → asks for confirmation
//   npm run reseed -- --yes   → no question
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { CONTENT_VERSION, DB_PATH, openDb, SCHEMA_SQL, contentVersion } from '../db';
import { seedTaxonomyAndCards } from '../seed/run';

const { values } = parseArgs({ options: { yes: { type: 'boolean', default: false } } });
if (!existsSync(DB_PATH)) {
  console.log(`Базы ${DB_PATH} ещё нет — она будет создана с новыми карточками при первом запуске. Ничего делать не нужно.`);
  process.exit(0);
}
const d = openDb(DB_PATH, { allowOutdated: true });
const count = (t: string) => (d.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
const responses = count('responses'), comparisons = count('comparisons'), cards = count('cards');
console.log(`База: ${DB_PATH} (версия контента ${contentVersion(d)} → ${CONTENT_VERSION})`);
console.log(`Будут удалены: карточек ${cards}, ответов ${responses}, сравнений ${comparisons}, а также категории и теги.`);
console.log('Сохранятся: владелец, вход, профили получателей и их ссылки, настройки.');

if (!values.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question('Продолжить? Сначала будет сделана резервная копия. [y/N] ')).trim().toLowerCase();
  rl.close();
  if (a !== 'y' && a !== 'yes' && a !== 'д' && a !== 'да') { console.log('Отменено.'); process.exit(0); }
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backup = join(dirname(DB_PATH), `backup-${stamp}.db`);
d.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
console.log(`✓ Резервная копия: ${backup}`);

const CONTENT = [
  'budget_answers', 'comparisons', 'response_events', 'responses', 'discovery_sessions', 'response_reasons',
  'card_occasions', 'card_tags', 'card_categories', 'cards', 'budgets', 'occasions', 'tags', 'subcategories', 'categories',
];
d.exec('PRAGMA foreign_keys = OFF');
d.exec('BEGIN');
try {
  for (const t of CONTENT) d.exec(`DROP TABLE IF EXISTS ${t}`);
  d.exec(SCHEMA_SQL());
  seedTaxonomyAndCards(d);
  // The recipient sees the new card set from the start, including the intro screen.
  d.exec('UPDATE recipient_profiles SET consent_at = NULL');
  d.exec("DELETE FROM settings WHERE key IN ('budgetStage')");
  d.exec(`PRAGMA user_version = ${CONTENT_VERSION}`);
  d.exec('COMMIT');
} catch (e) {
  d.exec('ROLLBACK');
  console.error('Ошибка, база не изменена:', (e as Error).message);
  process.exit(1);
}
d.exec('PRAGMA foreign_keys = ON');
const fk = d.prepare('PRAGMA foreign_key_check').all();
if (fk.length) console.warn('⚠ Нарушения внешних ключей:', fk);
console.log(`✓ Готово: ${count('cards')} карточек, ${count('categories')} категорий, ${count('tags')} признаков.`);
