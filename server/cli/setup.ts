// Create the owner account and (optionally) a recipient profile with a secret link.
//   npm run setup                              → interactive
//   npm run setup -- --user owner --password '...' --recipient 'Имя' --base http://localhost:5173
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { db } from '../db';
import { hashPassword, newToken, sha256 } from '../auth';

const { values } = parseArgs({
  options: {
    user: { type: 'string', default: 'owner' },
    password: { type: 'string' },
    recipient: { type: 'string' },
    base: { type: 'string', default: process.env.PUBLIC_URL ?? 'http://localhost:5173' },
  },
});

const rl = createInterface({ input: process.stdin, output: process.stdout });
const d = db();

let owner = d.prepare('SELECT id FROM users WHERE username = ?').get(values.user!) as { id: number } | undefined;
const password = values.password ?? (await rl.question(owner ? `Новый пароль для «${values.user}» (пусто — не менять): ` : `Пароль владельца «${values.user}»: `));
if (password) {
  if (password.length < 8) {
    console.error('Пароль должен быть не короче 8 символов.');
    process.exit(1);
  }
  if (owner) d.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), owner.id);
  else owner = { id: Number(d.prepare('INSERT INTO users(username, password_hash) VALUES (?, ?)').run(values.user!, hashPassword(password)).lastInsertRowid) };
  console.log(`✓ Владелец «${values.user}» готов.`);
}
if (!owner) {
  console.error('Владелец не создан.');
  process.exit(1);
}

const name = values.recipient ?? (values.password ? '' : await rl.question('Имя получателя (пусто — пропустить): '));
if (name) {
  const token = newToken();
  d.prepare('INSERT INTO recipient_profiles(owner_id, name, access_token_hash) VALUES (?, ?, ?)').run(owner.id, name, sha256(token));
  console.log(`✓ Профиль «${name}» создан. Личная ссылка (показывается один раз):\n  ${values.base}/r/${token}`);
}
rl.close();
