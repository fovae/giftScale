import type { DB } from './db';
import type { ECard, EngineInput, Reaction } from '../engine';

/** Load everything the engine needs for one recipient. Raw rows in, no cached analytics. */
export function loadEngineInput(d: DB, recipientId: number): EngineInput {
  const categories = d.prepare('SELECT id, slug, name, icon FROM categories WHERE active = 1 ORDER BY sort, id').all() as unknown as EngineInput['categories'];
  const subcategories = (d.prepare('SELECT id, category_id, name FROM subcategories WHERE active = 1').all() as { id: number; category_id: number; name: string }[])
    .map((s) => ({ id: s.id, categoryId: s.category_id, name: s.name }));
  const tags = d.prepare('SELECT id, slug, name, dimension FROM tags WHERE active = 1').all() as unknown as EngineInput['tags'];
  const occasions = d.prepare('SELECT id, slug, name FROM occasions ORDER BY id').all() as unknown as EngineInput['occasions'];
  const budgets = d.prepare('SELECT id, slug, label, min, max FROM budgets ORDER BY min').all() as unknown as EngineInput['budgets'];

  const cards = new Map<number, ECard>();
  for (const r of d.prepare(`SELECT id, title, type, category_id, subcategory_id, family, price_min, price_max, gift_suitability,
      practicality, active FROM cards`).all() as Record<string, any>[]) {
    cards.set(r.id, {
      id: r.id, title: r.title, type: r.type, categoryId: r.category_id, categoryIds: [r.category_id],
      subcategoryId: r.subcategory_id, family: r.family ?? null, tagIds: [], inferredTagIds: [], priceMin: r.price_min, priceMax: r.price_max,
      gift: r.gift_suitability, practicality: r.practicality, occasions: {}, active: !!r.active,
    });
  }
  const activeTags = new Set(tags.map((t) => t.id));
  for (const r of d.prepare('SELECT card_id, tag_id, source FROM card_tags').all() as { card_id: number; tag_id: number; source: string }[]) {
    const c = cards.get(r.card_id);
    if (!c || !activeTags.has(r.tag_id)) continue;
    (r.source === 'inferred' ? c.inferredTagIds : c.tagIds).push(r.tag_id);
  }
  const activeCats = new Set(categories.map((c) => c.id));
  for (const r of d.prepare('SELECT card_id, category_id FROM card_categories').all() as { card_id: number; category_id: number }[]) {
    const c = cards.get(r.card_id);
    if (c && activeCats.has(r.category_id) && !c.categoryIds.includes(r.category_id)) c.categoryIds.push(r.category_id);
  }
  for (const r of d.prepare('SELECT card_id, occasion_id, suitability FROM card_occasions').all() as { card_id: number; occasion_id: number; suitability: number }[]) {
    const c = cards.get(r.card_id);
    if (c) c.occasions[r.occasion_id] = r.suitability;
  }
  // Cards in a deactivated category are not shown, but their history still counts.
  for (const c of cards.values()) if (!activeCats.has(c.categoryId)) c.active = false;

  const responses = (d.prepare('SELECT card_id, reaction, score, reason_code, updated_at FROM responses WHERE recipient_id = ? ORDER BY updated_at, id')
    .all(recipientId) as { card_id: number; reaction: Reaction; score: number; reason_code: string | null; updated_at: string }[])
    .map((r) => ({ cardId: r.card_id, reaction: r.reaction, score: r.score, reasonCode: r.reason_code, at: r.updated_at }));
  const comparisons = (d.prepare('SELECT left_card_id, right_card_id, chosen_card_id, dimension FROM comparisons WHERE recipient_id = ? ORDER BY id')
    .all(recipientId) as { left_card_id: number; right_card_id: number; chosen_card_id: number | null; dimension: string | null }[])
    .map((r) => ({ leftId: r.left_card_id, rightId: r.right_card_id, chosenId: r.chosen_card_id, dimension: r.dimension }));
  const budgetAnswers = (d.prepare('SELECT budget_id, comfort FROM budget_answers WHERE recipient_id = ?').all(recipientId) as { budget_id: number; comfort: number }[])
    .map((r) => ({ budgetId: r.budget_id, comfort: r.comfort }));
  const profile = d.prepare('SELECT budget_min, budget_max FROM recipient_profiles WHERE id = ?').get(recipientId) as
    { budget_min: number | null; budget_max: number | null } | undefined;

  return {
    categories, subcategories, tags, occasions, budgets, cards: [...cards.values()], responses, comparisons, budgetAnswers,
    budget: { min: profile?.budget_min ?? null, max: profile?.budget_max ?? null },
  };
}

export function viewedCount(d: DB, recipientId: number): number {
  return (d.prepare("SELECT COUNT(DISTINCT card_id) AS n FROM response_events WHERE recipient_id = ? AND action IN ('answer','change')")
    .get(recipientId) as { n: number }).n;
}

/** Public card shape for the recipient: no tags, scores or internal interpretation. */
export function recipientCard(d: DB, id: number) {
  const r = d.prepare(`SELECT c.id, c.title, c.description, c.type, c.cover_icon, c.cover_from, c.cover_to,
      c.image_url, cat.name AS category FROM cards c JOIN categories cat ON cat.id = c.category_id WHERE c.id = ?`).get(id) as Record<string, any> | undefined;
  if (!r) return null;
  return {
    id: r.id, title: r.title, description: r.description, type: r.type, category: r.category,
    icon: r.cover_icon, coverFrom: r.cover_from, coverTo: r.cover_to, imageUrl: r.image_url,
  };
}

export function touchSession(d: DB, recipientId: number): number {
  const row = d.prepare(`SELECT id FROM discovery_sessions WHERE recipient_id = ? AND ended_at IS NULL
      AND last_active_at > datetime('now', '-2 hours') ORDER BY id DESC LIMIT 1`).get(recipientId) as { id: number } | undefined;
  if (row) {
    d.prepare("UPDATE discovery_sessions SET last_active_at = datetime('now') WHERE id = ?").run(row.id);
    return row.id;
  }
  d.prepare("UPDATE discovery_sessions SET ended_at = last_active_at WHERE recipient_id = ? AND ended_at IS NULL").run(recipientId);
  return Number(d.prepare('INSERT INTO discovery_sessions(recipient_id) VALUES (?)').run(recipientId).lastInsertRowid);
}
