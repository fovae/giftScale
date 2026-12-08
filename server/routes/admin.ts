import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { analyze, nextStep, portrait, recommend, DEFAULT_SETTINGS, COMPARISON_DIMENSIONS } from '../../engine';
import {
  createOwnerSession, destroyOwnerSession, hashPassword, newToken, rateLimit, requireOwner, sha256, verifyPassword, type OwnerVars,
} from '../auth';
import { db, getSettings, saveSettings, tx } from '../db';
import { loadEngineInput, recipientCard, viewedCount } from '../repo';
import { clean, parse } from '../validate';

export const adminApi = new Hono<OwnerVars>();

// ── Authentication ──

adminApi.post('/login', async (c) => {
  rateLimit(`login:${c.req.header('x-forwarded-for') ?? 'local'}`);
  const { username, password } = parse(z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200) }), await c.req.json());
  const u = db().prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username) as { id: number; password_hash: string } | undefined;
  // Verify against a dummy hash when the user is unknown so timing does not reveal valid usernames.
  const ok = verifyPassword(password, u?.password_hash ?? DUMMY_HASH) && !!u;
  if (!ok) throw new HTTPException(401, { message: 'Неверный логин или пароль' });
  createOwnerSession(c, u!.id);
  return c.json({ ok: true });
});
const DUMMY_HASH = hashPassword(newToken());

adminApi.post('/logout', (c) => {
  destroyOwnerSession(c);
  return c.json({ ok: true });
});

adminApi.use('*', async (c, next) => {
  if (c.req.path.endsWith('/login') || c.req.path.endsWith('/logout')) return next();
  return requireOwner(c, next);
});

adminApi.get('/me', (c) => {
  const u = db().prepare('SELECT id, username FROM users WHERE id = ?').get(c.get('ownerId'));
  return c.json(u);
});

// ── Recipients ──

/** Ensure the recipient belongs to the signed-in owner (ready for multiple owners). */
function ownRecipient(ownerId: number, rid: string | number) {
  const id = Number(rid);
  const r = db().prepare('SELECT id, name, budget_min, budget_max, consent_at, created_at FROM recipient_profiles WHERE id = ? AND owner_id = ?')
    .get(id, ownerId) as Record<string, any> | undefined;
  if (!r) throw new HTTPException(404, { message: 'Профиль не найден' });
  return r;
}

adminApi.get('/recipients', (c) => {
  const rows = db().prepare(`SELECT p.id, p.name, p.budget_min, p.budget_max, p.consent_at, p.created_at,
      (SELECT COUNT(*) FROM responses r WHERE r.recipient_id = p.id) AS answered,
      (SELECT MAX(last_active_at) FROM discovery_sessions s WHERE s.recipient_id = p.id) AS last_active
      FROM recipient_profiles p WHERE owner_id = ? ORDER BY p.id`).all(c.get('ownerId'));
  return c.json(rows);
});

adminApi.post('/recipients', async (c) => {
  const { name } = parse(z.object({ name: z.string().min(1).max(80) }), await c.req.json());
  const token = newToken();
  const id = Number(db().prepare('INSERT INTO recipient_profiles(owner_id, name, access_token_hash) VALUES (?, ?, ?)')
    .run(c.get('ownerId'), clean(name), sha256(token)).lastInsertRowid);
  return c.json({ id, linkPath: `/r/${token}` });
});

adminApi.post('/recipients/:id/link', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('id'));
  const token = newToken();
  db().prepare('UPDATE recipient_profiles SET access_token_hash = ? WHERE id = ?').run(sha256(token), r.id);
  return c.json({ linkPath: `/r/${token}` });
});

adminApi.patch('/recipients/:id', async (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('id'));
  const b = parse(z.object({
    name: z.string().min(1).max(80).optional(),
    budgetMin: z.number().int().min(0).nullable().optional(),
    budgetMax: z.number().int().min(0).nullable().optional(),
  }), await c.req.json());
  const d = db();
  if (b.name) d.prepare('UPDATE recipient_profiles SET name = ? WHERE id = ?').run(clean(b.name), r.id);
  if (b.budgetMin !== undefined) d.prepare('UPDATE recipient_profiles SET budget_min = ? WHERE id = ?').run(b.budgetMin, r.id);
  if (b.budgetMax !== undefined) d.prepare('UPDATE recipient_profiles SET budget_max = ? WHERE id = ?').run(b.budgetMax, r.id);
  return c.json({ ok: true });
});

adminApi.delete('/recipients/:id/responses', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('id'));
  const d = db();
  tx(d, () => {
    for (const t of ['responses', 'response_events', 'comparisons', 'budget_answers', 'discovery_sessions'])
      d.prepare(`DELETE FROM ${t} WHERE recipient_id = ?`).run(r.id);
  });
  return c.json({ ok: true });
});

// ── Analysis (always recalculated from raw responses) ──

adminApi.get('/analysis/:rid', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('rid'));
  const d = db();
  const s = getSettings(d);
  const input = loadEngineInput(d, r.id);
  const analysis = analyze(input, s, viewedCount(d, r.id));
  const step = nextStep(input, analysis, s, { seed: r.id, keepGoing: true });
  const nextPreview = step.kind === 'card'
    ? { kind: 'card', stage: step.stage, bucket: step.bucket, why: step.why, title: recipientCard(d, step.cardId)?.title }
    : step.kind === 'compare'
      ? { kind: 'compare', stage: step.stage, dimension: step.dimension, titles: [recipientCard(d, step.leftId)?.title, recipientCard(d, step.rightId)?.title] }
      : { kind: step.kind, stage: step.stage };
  const { cardSignals: _omit, ...rest } = analysis;
  return c.json({ recipient: r, settings: s, nextPreview, portrait: portrait(input, analysis), ...rest });
});

adminApi.get('/recommendations/:rid', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('rid'));
  const d = db();
  const s = getSettings(d);
  const input = loadEngineInput(d, r.id);
  const occ = c.req.query('occasion');
  const result = recommend(input, analyze(input, s), s, { occasionId: occ ? Number(occ) : null, limit: 60 });
  return c.json(result);
});

const RAW_SQL = `SELECT r.id, r.card_id, c.title AS card, r.reaction, r.score, r.reason_code, rr.label AS reason, r.reason_text,
    r.session_id, r.changed, r.previous_reaction, r.created_at, r.updated_at, cat.name AS category, c.type,
    (SELECT GROUP_CONCAT(t.name, ', ') FROM card_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.card_id = c.id AND ct.source = 'explicit') AS tags
  FROM responses r JOIN cards c ON c.id = r.card_id JOIN categories cat ON cat.id = c.category_id
  LEFT JOIN response_reasons rr ON rr.code = r.reason_code
  WHERE r.recipient_id = ? ORDER BY r.updated_at DESC, r.id DESC`;

adminApi.get('/responses/:rid', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('rid'));
  const d = db();
  return c.json({
    responses: d.prepare(RAW_SQL).all(r.id),
    comparisons: d.prepare(`SELECT cm.id, l.title AS left_title, rt.title AS right_title, ch.title AS chosen, cm.dimension, cm.created_at
        FROM comparisons cm JOIN cards l ON l.id = cm.left_card_id JOIN cards rt ON rt.id = cm.right_card_id
        LEFT JOIN cards ch ON ch.id = cm.chosen_card_id WHERE cm.recipient_id = ? ORDER BY cm.id DESC`).all(r.id),
    events: d.prepare(`SELECT e.id, c.title AS card, e.action, e.reaction, e.prev_reaction, e.reason_code, e.undone, e.created_at
        FROM response_events e JOIN cards c ON c.id = e.card_id WHERE e.recipient_id = ? ORDER BY e.id DESC LIMIT 500`).all(r.id),
  });
});

function csvCell(v: unknown) {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

adminApi.get('/export/:rid', (c) => {
  const r = ownRecipient(c.get('ownerId'), c.req.param('rid'));
  const d = db();
  const rows = d.prepare(RAW_SQL).all(r.id) as Record<string, unknown>[];
  const fmt = c.req.query('format') ?? 'csv';
  const stamp = new Date().toISOString().slice(0, 10);
  if (fmt === 'json') {
    const s = getSettings(d);
    const input = loadEngineInput(d, r.id);
    const analysis = analyze(input, s, viewedCount(d, r.id));
    c.header('Content-Disposition', `attachment; filename="giftscale-${r.id}-${stamp}.json"`);
    return c.json({ exportedAt: new Date().toISOString(), recipient: r, settings: s, responses: rows, comparisons: input.comparisons, analysis });
  }
  const cols = ['card_id', 'card', 'category', 'type', 'tags', 'reaction', 'score', 'reason', 'reason_text', 'session_id', 'changed', 'previous_reaction', 'created_at', 'updated_at'];
  const csv = '﻿' + [cols.join(','), ...rows.map((row) => cols.map((k) => csvCell(row[k])).join(','))].join('\n');
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="giftscale-${r.id}-${stamp}.csv"`);
  return c.body(csv);
});

// ── Taxonomy & cards management ──

adminApi.get('/taxonomy', (c) => {
  const d = db();
  return c.json({
    categories: d.prepare('SELECT * FROM categories ORDER BY sort, id').all(),
    subcategories: d.prepare('SELECT * FROM subcategories ORDER BY category_id, id').all(),
    tags: d.prepare(`SELECT t.*, (SELECT COUNT(*) FROM card_tags ct WHERE ct.tag_id = t.id) AS cards FROM tags t ORDER BY dimension, name`).all(),
    occasions: d.prepare('SELECT * FROM occasions ORDER BY id').all(),
    budgets: d.prepare('SELECT * FROM budgets ORDER BY min').all(),
    reasons: d.prepare('SELECT * FROM response_reasons ORDER BY sort').all(),
    comparisonDimensions: COMPARISON_DIMENSIONS.map((x) => x.id),
  });
});

const slug = z.string().min(1).max(60).regex(/^[a-z0-9-]+$/, 'латиница, цифры и дефис');
const DIMENSIONS = ['aesthetic', 'material', 'color', 'functional', 'emotional', 'lifestyle'] as const;

adminApi.post('/categories', async (c) => {
  const b = parse(z.object({ slug, name: z.string().min(1).max(80), icon: z.string().max(8).default('🎁') }), await c.req.json());
  const id = db().prepare('INSERT INTO categories(slug, name, icon, sort) VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM categories))')
    .run(b.slug, clean(b.name), b.icon).lastInsertRowid;
  return c.json({ id: Number(id) });
});

adminApi.put('/categories/:id', async (c) => {
  const b = parse(z.object({ name: z.string().min(1).max(80), icon: z.string().max(8), active: z.boolean() }), await c.req.json());
  db().prepare('UPDATE categories SET name = ?, icon = ?, active = ? WHERE id = ?').run(clean(b.name), b.icon, b.active ? 1 : 0, Number(c.req.param('id')));
  return c.json({ ok: true });
});

adminApi.post('/subcategories', async (c) => {
  const b = parse(z.object({ categoryId: z.number().int(), slug, name: z.string().min(1).max(80) }), await c.req.json());
  const id = db().prepare('INSERT INTO subcategories(category_id, slug, name) VALUES (?, ?, ?)').run(b.categoryId, b.slug, clean(b.name)).lastInsertRowid;
  return c.json({ id: Number(id) });
});

adminApi.put('/subcategories/:id', async (c) => {
  const b = parse(z.object({ name: z.string().min(1).max(80), active: z.boolean() }), await c.req.json());
  db().prepare('UPDATE subcategories SET name = ?, active = ? WHERE id = ?').run(clean(b.name), b.active ? 1 : 0, Number(c.req.param('id')));
  return c.json({ ok: true });
});

adminApi.post('/tags', async (c) => {
  const b = parse(z.object({ slug, name: z.string().min(1).max(60), dimension: z.enum(DIMENSIONS) }), await c.req.json());
  const id = db().prepare('INSERT INTO tags(slug, name, dimension) VALUES (?, ?, ?)').run(b.slug, clean(b.name), b.dimension).lastInsertRowid;
  return c.json({ id: Number(id) });
});

adminApi.put('/tags/:id', async (c) => {
  const b = parse(z.object({ name: z.string().min(1).max(60), dimension: z.enum(DIMENSIONS), active: z.boolean() }), await c.req.json());
  db().prepare('UPDATE tags SET name = ?, dimension = ?, active = ? WHERE id = ?').run(clean(b.name), b.dimension, b.active ? 1 : 0, Number(c.req.param('id')));
  return c.json({ ok: true });
});

adminApi.get('/cards', (c) => {
  const d = db();
  const cards = d.prepare(`SELECT c.*, (SELECT COUNT(*) FROM responses r WHERE r.card_id = c.id) AS responses FROM cards c ORDER BY c.category_id, c.id`).all() as Record<string, any>[];
  const tags = d.prepare('SELECT card_id, tag_id, source FROM card_tags').all() as { card_id: number; tag_id: number; source: string }[];
  const cats = d.prepare('SELECT card_id, category_id FROM card_categories').all() as { card_id: number; category_id: number }[];
  const occ = d.prepare('SELECT card_id, occasion_id FROM card_occasions').all() as { card_id: number; occasion_id: number }[];
  const group = <T extends { card_id: number }>(rows: T[], f: (r: T) => boolean = () => true) => {
    const m = new Map<number, T[]>();
    for (const r of rows) if (f(r)) m.set(r.card_id, [...(m.get(r.card_id) ?? []), r]);
    return m;
  };
  const tExp = group(tags, (t) => t.source === 'explicit'), tInf = group(tags, (t) => t.source === 'inferred'), cg = group(cats), og = group(occ);
  return c.json(cards.map((card) => ({
    ...card,
    tagIds: (tExp.get(card.id) ?? []).map((t) => t.tag_id),
    inferredTagIds: (tInf.get(card.id) ?? []).map((t) => t.tag_id),
    extraCategoryIds: (cg.get(card.id) ?? []).map((x) => x.category_id),
    occasionIds: (og.get(card.id) ?? []).map((x) => x.occasion_id),
  })));
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const cardSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(600),
  type: z.enum(['product', 'experience', 'concept']),
  categoryId: z.number().int(),
  subcategoryId: z.number().int().nullable(),
  family: z.string().trim().max(40).regex(/^[a-z0-9-]*$/, 'латиница, цифры и дефис').nullable().optional(),
  priceMin: z.number().int().min(0).max(100000),
  priceMax: z.number().int().min(0).max(100000),
  practicality: z.number().int().min(1).max(5),
  giftSuitability: z.number().int().min(1).max(5),
  coverIcon: z.string().min(1).max(8),
  coverFrom: hex,
  coverTo: hex,
  imageUrl: z.string().url().max(500).regex(/^https:\/\//, 'только https').nullable(),
  tagIds: z.array(z.number().int()).max(20),
  extraCategoryIds: z.array(z.number().int()).max(6),
  occasionIds: z.array(z.number().int()).max(20),
  active: z.boolean(),
}).refine((x) => x.priceMax >= x.priceMin, { message: 'Максимальная цена меньше минимальной', path: ['priceMax'] });

function saveCard(id: number | null, b: z.infer<typeof cardSchema>): number {
  const d = db();
  return tx(d, () => {
    const tagRows = d.prepare('SELECT id, slug, name, dimension FROM tags').all() as { id: number; slug: string; name: string; dimension: string }[];
    const sel = tagRows.filter((t) => b.tagIds.includes(t.id));
    const byDim = (dim: string) => sel.filter((t) => t.dimension === dim).map((t) => t.name).join(', ') || null;
    const vals = [clean(b.title), clean(b.description), b.type, b.categoryId, b.subcategoryId, b.priceMin, b.priceMax,
      sel.some((t) => t.slug === 'customizable') ? 1 : 0, b.practicality, b.giftSuitability,
      byDim('material'), byDim('aesthetic'), byDim('color'), byDim('functional'), b.coverIcon, b.coverFrom, b.coverTo, b.imageUrl, b.active ? 1 : 0, b.family || null];
    let cardId = id;
    if (cardId == null) {
      cardId = Number(d.prepare(`INSERT INTO cards(title, description, type, category_id, subcategory_id, price_min, price_max, personalizable,
          practicality, gift_suitability, material, style, color, functionality, cover_icon, cover_from, cover_to, image_url, active, family, slug)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...vals, `custom-${newToken().slice(0, 10)}`).lastInsertRowid);
    } else {
      const res = d.prepare(`UPDATE cards SET title = ?, description = ?, type = ?, category_id = ?, subcategory_id = ?, price_min = ?, price_max = ?,
          personalizable = ?, practicality = ?, gift_suitability = ?, material = ?, style = ?, color = ?, functionality = ?, cover_icon = ?,
          cover_from = ?, cover_to = ?, image_url = ?, active = ?, family = ?, updated_at = datetime('now') WHERE id = ?`).run(...vals, cardId);
      if (!res.changes) throw new HTTPException(404, { message: 'Карточка не найдена' });
    }
    // Explicit tags are replaced; inferred ones the owner explicitly assigned get promoted.
    d.prepare("DELETE FROM card_tags WHERE card_id = ? AND source = 'explicit'").run(cardId);
    const insTag = d.prepare("INSERT INTO card_tags(card_id, tag_id, source) VALUES (?, ?, 'explicit') ON CONFLICT(card_id, tag_id) DO UPDATE SET source = 'explicit'");
    for (const t of new Set(b.tagIds)) insTag.run(cardId, t);
    d.prepare('DELETE FROM card_categories WHERE card_id = ?').run(cardId);
    for (const x of new Set(b.extraCategoryIds)) if (x !== b.categoryId) d.prepare('INSERT INTO card_categories(card_id, category_id) VALUES (?, ?)').run(cardId, x);
    d.prepare('DELETE FROM card_occasions WHERE card_id = ?').run(cardId);
    for (const o of new Set(b.occasionIds)) d.prepare('INSERT INTO card_occasions(card_id, occasion_id, suitability) VALUES (?, ?, 1)').run(cardId, o);
    return cardId;
  });
}

adminApi.post('/cards', async (c) => c.json({ id: saveCard(null, parse(cardSchema, await c.req.json())) }));
adminApi.put('/cards/:id', async (c) => c.json({ id: saveCard(Number(c.req.param('id')), parse(cardSchema, await c.req.json())) }));
adminApi.get('/cards/:id/preview', (c) => c.json(recipientCard(db(), Number(c.req.param('id')))));

// ── Settings ──

adminApi.get('/settings', (c) => c.json({ settings: getSettings(db()), defaults: DEFAULT_SETTINGS }));

adminApi.put('/settings', async (c) => {
  const pos = z.number().min(0).max(1);
  const b = parse(z.object({
    k: z.number().min(1).max(100),
    minTagObs: z.number().int().min(2).max(50),
    minComboObs: z.number().int().min(2).max(50),
    comboLift: z.number().min(0).max(5),
    minPatternCategories: z.number().int().min(2).max(12),
    strongIndex: z.number().min(1).max(100),
    weakIndex: z.number().min(1).max(100),
    stage1Size: z.number().int().min(4).max(200),
    targetAnswers: z.number().int().min(10).max(1000),
    comparisonEvery: z.number().int().min(0).max(100),
    reasonEvery: z.number().int().min(1).max(50),
    ridge: z.object({ tag: z.number().min(0.1).max(50), category: z.number().min(0.1).max(50), type: z.number().min(0.1).max(50), family: z.number().min(0.1).max(50) }),
    maxSimilarity: pos,
    distribution: z.object({ promising: pos, underexplored: pos, validation: pos }),
    weights: z.object({ category: pos, tag: pos, combination: pos, gift: pos, occasion: pos, budget: pos }),
  }).partial(), await c.req.json());
  saveSettings(db(), b);
  return c.json({ settings: getSettings(db()) });
});
