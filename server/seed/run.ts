import type { DatabaseSync } from 'node:sqlite';
import { BUDGETS, CATEGORIES, CATEGORY_PALETTE, OCCASIONS, REASONS, TAGS, TAG_PALETTE } from './taxonomy';
import { SEED_CARDS } from './cards';

// Inferred attributes: derived from card fields rather than assigned by hand.
// They are stored with source='inferred' and treated as hypotheses by the engine.
function inferTags(card: (typeof SEED_CARDS)[number], explicit: Set<string>): string[] {
  const out: string[] = [];
  if (card.practicality >= 5 && !explicit.has('practical')) out.push('practical');
  if (card.practicality <= 1 && card.type === 'product' && !explicit.has('decorative') && !explicit.has('practical')) out.push('decorative');
  return out;
}

function cover(category: string, tags: string[]): [string, string] {
  for (const t of ['gold', 'silver', 'dark', 'bright', 'pastel', 'monochrome', 'warm', 'cool', 'neutral']) {
    if (tags.includes(t)) return TAG_PALETTE[t];
  }
  return CATEGORY_PALETTE[category] ?? ['#f3e7e9', '#e3eeff'];
}

export function seedTaxonomyAndCards(db: DatabaseSync) {
  // Joins an outer transaction (reseed) instead of opening its own.
  const own = !db.isTransaction;
  if (own) db.exec('BEGIN');
  try {
    const catIds = new Map<string, number>();
    const subIds = new Map<string, number>();
    const insCat = db.prepare('INSERT INTO categories(slug, name, icon, sort) VALUES (?, ?, ?, ?)');
    const insSub = db.prepare('INSERT INTO subcategories(category_id, slug, name) VALUES (?, ?, ?)');
    CATEGORIES.forEach((c, i) => {
      const id = Number(insCat.run(c.slug, c.name, c.icon, i).lastInsertRowid);
      catIds.set(c.slug, id);
      for (const [slug, name] of c.subs) subIds.set(`${c.slug}/${slug}`, Number(insSub.run(id, slug, name).lastInsertRowid));
    });

    const tagIds = new Map<string, number>();
    const insTag = db.prepare('INSERT INTO tags(slug, name, dimension, hint) VALUES (?, ?, ?, ?)');
    for (const [slug, name, dim, hint] of TAGS) tagIds.set(slug, Number(insTag.run(slug, name, dim, hint).lastInsertRowid));

    const occIds = new Map<string, number>();
    const insOcc = db.prepare('INSERT INTO occasions(slug, name) VALUES (?, ?)');
    for (const [code, slug, name] of OCCASIONS) occIds.set(code, Number(insOcc.run(slug, name).lastInsertRowid));

    const insBudget = db.prepare('INSERT INTO budgets(slug, label, min, max) VALUES (?, ?, ?, ?)');
    for (const [slug, label, min, max] of BUDGETS) insBudget.run(slug, label, min, max);

    const insReason = db.prepare('INSERT INTO response_reasons(code, polarity, label, sort) VALUES (?, ?, ?, ?)');
    REASONS.forEach(([code, pol, label], i) => insReason.run(code, pol, label, i));

    const tagName = new Map(TAGS.map(([s, n, d]) => [s, { n, d }]));
    const insCard = db.prepare(`INSERT INTO cards(slug, title, description, type, category_id, subcategory_id, family, price_min, price_max,
      personalizable, practicality, gift_suitability, material, style, color, functionality, cover_icon, cover_from, cover_to)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insCardTag = db.prepare('INSERT INTO card_tags(card_id, tag_id, source) VALUES (?, ?, ?)');
    const insCardOcc = db.prepare('INSERT INTO card_occasions(card_id, occasion_id, suitability) VALUES (?, ?, ?)');

    SEED_CARDS.forEach((card, i) => {
      const catId = catIds.get(card.category);
      const subId = subIds.get(`${card.category}/${card.sub}`);
      if (!catId || !subId) throw new Error(`Unknown category/sub for "${card.title}": ${card.category}/${card.sub}`);
      for (const t of card.tags) if (!tagIds.has(t)) throw new Error(`Unknown tag "${t}" on "${card.title}"`);
      const byDim = (dim: string) => card.tags.filter((t) => tagName.get(t)?.d === dim).map((t) => tagName.get(t)!.n).join(', ') || null;
      const [from, to] = cover(card.category, card.tags);
      const id = Number(insCard.run(
        `${card.category}-${card.sub}-${i + 1}`, card.title, card.description, card.type, catId, subId, card.family,
        card.priceMin, card.priceMax, card.tags.includes('customizable') ? 1 : 0, card.practicality, card.gift,
        byDim('material'), byDim('aesthetic'), byDim('color'), byDim('functional'), card.icon, from, to,
      ).lastInsertRowid);
      const explicit = new Set(card.tags);
      for (const t of explicit) insCardTag.run(id, tagIds.get(t)!, 'explicit');
      for (const t of inferTags(card, explicit)) insCardTag.run(id, tagIds.get(t)!, 'inferred');
      for (const code of card.occasions) {
        const oid = occIds.get(code);
        if (!oid) throw new Error(`Unknown occasion code "${code}" on "${card.title}"`);
        insCardOcc.run(id, oid, 1);
      }
    });
    if (own) db.exec('COMMIT');
  } catch (e) {
    if (own) db.exec('ROLLBACK');
    throw e;
  }
}
