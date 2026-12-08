import { describe, expect, it } from 'vitest';
import { SEED_CARDS } from './cards';
import { CATEGORIES, TAGS } from './taxonomy';

// Quality gates for the card set: they protect the statistics, not just the data shape.
const dim = Object.fromEntries(TAGS.map(([s, , d]) => [s, d]));
const subs = new Set(CATEGORIES.flatMap((c) => c.subs.map(([s]) => `${c.slug}/${s}`)));

describe('seed card set', () => {
  it('uses only known tags and subcategories, no duplicate titles', () => {
    for (const c of SEED_CARDS) {
      for (const t of c.tags) expect(dim[t], `${t} on ${c.title}`).toBeDefined();
      expect(subs.has(`${c.category}/${c.sub}`), `${c.category}/${c.sub}`).toBe(true);
    }
    const titles = SEED_CARDS.map((c) => c.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('experiences carry no material or colour tags (nothing to see)', () => {
    for (const c of SEED_CARDS.filter((x) => x.type === 'experience'))
      expect(c.tags.filter((t) => dim[t] === 'material' || dim[t] === 'color'), c.title).toEqual([]);
  });

  it('keeps per-card tagging disciplined', () => {
    for (const c of SEED_CARDS) {
      const count = (d: string) => c.tags.filter((t) => dim[t] === d).length;
      expect(count('aesthetic'), c.title).toBeLessThanOrEqual(2);
      expect(count('color'), c.title).toBeLessThanOrEqual(1);
      expect(c.tags.length, c.title).toBeGreaterThanOrEqual(2);
      expect(c.tags.length, c.title).toBeLessThanOrEqual(7);
    }
  });

  it('gives every tag enough cards across enough categories to be measurable', () => {
    for (const [slug] of TAGS) {
      const cards = SEED_CARDS.filter((c) => c.tags.includes(slug));
      expect(cards.length, slug).toBeGreaterThanOrEqual(6);
      expect(new Set(cards.map((c) => c.category)).size, slug).toBeGreaterThanOrEqual(3);
    }
  });

  it('has no near-perfect tag confounds (the model could not separate them)', () => {
    for (const [a] of TAGS) {
      const A = SEED_CARDS.filter((c) => c.tags.includes(a));
      for (const [b] of TAGS) {
        if (a === b) continue;
        const both = A.filter((c) => c.tags.includes(b)).length;
        expect(both / A.length, `${a} → ${b}`).toBeLessThan(0.85);
      }
    }
  });

  it('family members differ in at least two tags', () => {
    const fam = new Map<string, typeof SEED_CARDS>();
    for (const c of SEED_CARDS) if (c.family) fam.set(c.family, [...(fam.get(c.family) ?? []), c]);
    for (const [f, cs] of fam) {
      expect(cs.length, f).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < cs.length; i++)
        for (let j = i + 1; j < cs.length; j++) {
          const diff = cs[i].tags.filter((t) => !cs[j].tags.includes(t)).length + cs[j].tags.filter((t) => !cs[i].tags.includes(t)).length;
          expect(diff, `${cs[i].title} vs ${cs[j].title}`).toBeGreaterThanOrEqual(2);
        }
    }
  });
});
