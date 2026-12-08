import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { analyze, nextStep, REACTION_SCORE, shouldAskReason, stageFor, type Reaction } from '../../engine';
import { findRecipientByToken, rateLimit, requireRecipient, setRecipientCookie, type RecipientVars } from '../auth';
import { db, getSettings, tx } from '../db';
import { loadEngineInput, recipientCard, touchSession } from '../repo';
import { parse } from '../validate';

// Everything here is scoped to the recipient taken from the cookie — never from the request body —
// and returns only what the discovery UI needs. No scores, tags or analysis leave this router.
export const recipientApi = new Hono<RecipientVars>();

recipientApi.post('/enter', async (c) => {
  rateLimit(`enter:${c.req.header('x-forwarded-for') ?? 'local'}`, 30);
  const { token } = parse(z.object({ token: z.string().min(10).max(200) }), await c.req.json());
  const r = findRecipientByToken(token);
  if (!r) throw new HTTPException(404, { message: 'Ссылка недействительна' });
  setRecipientCookie(c, token);
  return c.json({ ok: true });
});

recipientApi.use('*', async (c, next) => {
  if (c.req.path.endsWith('/enter')) return next();
  return requireRecipient(c, next);
});

function progress(recipientId: number) {
  const d = db();
  const s = getSettings(d);
  const answered = (d.prepare('SELECT COUNT(*) AS n FROM responses r JOIN cards c ON c.id = r.card_id WHERE r.recipient_id = ?')
    .get(recipientId) as { n: number }).n;
  const total = (d.prepare('SELECT COUNT(*) AS n FROM cards WHERE active = 1').get() as { n: number }).n;
  return { answered, target: Math.min(s.targetAnswers, total), stage: stageFor(answered, s), stage1Size: s.stage1Size };
}

recipientApi.get('/state', (c) => {
  const id = c.get('recipientId');
  const p = db().prepare('SELECT name, consent_at FROM recipient_profiles WHERE id = ?').get(id) as { name: string; consent_at: string | null };
  const canUndo = !!db().prepare("SELECT 1 FROM response_events WHERE recipient_id = ? AND action IN ('answer','change') AND undone = 0 LIMIT 1").get(id);
  const reasons = db().prepare('SELECT code, polarity, label FROM response_reasons ORDER BY sort').all();
  return c.json({ name: p.name, consented: !!p.consent_at, progress: progress(id), canUndo, reasons });
});

recipientApi.post('/consent', (c) => {
  db().prepare("UPDATE recipient_profiles SET consent_at = COALESCE(consent_at, datetime('now')) WHERE id = ?").run(c.get('recipientId'));
  return c.json({ ok: true });
});

recipientApi.get('/next', (c) => {
  const id = c.get('recipientId');
  const d = db();
  const s = getSettings(d);
  const input = loadEngineInput(d, id);
  const step = nextStep(input, analyze(input, s), s, { seed: id, keepGoing: c.req.query('more') === '1' });
  const base = { progress: progress(id) };
  switch (step.kind) {
    case 'card':
      return c.json({ ...base, kind: 'card', card: recipientCard(d, step.cardId) });
    case 'compare':
      return c.json({ ...base, kind: 'compare', left: recipientCard(d, step.leftId), right: recipientCard(d, step.rightId), dimension: step.dimension });
    default:
      return c.json({ ...base, kind: 'done' });
  }
});

const reactionSchema = z.enum(['dislike', 'neutral', 'like', 'love']);

recipientApi.post('/respond', async (c) => {
  const id = c.get('recipientId');
  const { cardId, reaction } = parse(z.object({ cardId: z.number().int().positive(), reaction: reactionSchema }), await c.req.json());
  const d = db();
  const card = d.prepare('SELECT id FROM cards WHERE id = ? AND active = 1').get(cardId);
  if (!card) throw new HTTPException(404, { message: 'Карточка не найдена' });
  const score = REACTION_SCORE[reaction as Reaction];
  let changed = true;
  tx(d, () => {
    const session = touchSession(d, id);
    const prev = d.prepare('SELECT reaction, reason_code FROM responses WHERE recipient_id = ? AND card_id = ?').get(id, cardId) as
      { reaction: Reaction; reason_code: string | null } | undefined;
    if (prev) {
      if (prev.reaction === reaction) { changed = false; return; }
      // One observation per card: a changed answer replaces the old one; history goes to response_events.
      d.prepare(`UPDATE responses SET reaction = ?, score = ?, reason_code = NULL, reason_text = NULL, changed = 1,
          previous_reaction = ?, session_id = ?, updated_at = datetime('now') WHERE recipient_id = ? AND card_id = ?`)
        .run(reaction, score, prev.reaction, session, id, cardId);
      d.prepare(`INSERT INTO response_events(recipient_id, card_id, session_id, action, reaction, prev_reaction, prev_reason)
          VALUES (?, ?, ?, 'change', ?, ?, ?)`).run(id, cardId, session, reaction, prev.reaction, prev.reason_code);
    } else {
      d.prepare('INSERT INTO responses(recipient_id, card_id, session_id, reaction, score) VALUES (?, ?, ?, ?, ?)')
        .run(id, cardId, session, reaction, score);
      d.prepare("INSERT INTO response_events(recipient_id, card_id, session_id, action, reaction) VALUES (?, ?, ?, 'answer', ?)")
        .run(id, cardId, session, reaction);
    }
  });
  let askReason = false;
  if (changed) {
    const s = getSettings(d);
    const input = loadEngineInput(d, id);
    askReason = shouldAskReason(input, analyze(input, s), s, cardId, reaction as Reaction);
  }
  return c.json({ ok: true, progress: progress(id), askReason });
});

recipientApi.post('/reason', async (c) => {
  const id = c.get('recipientId');
  const body = parse(z.object({
    cardId: z.number().int().positive(),
    reasonCode: z.string().max(40),
    text: z.string().trim().max(300).optional(),
  }), await c.req.json());
  const d = db();
  const resp = d.prepare('SELECT reaction, session_id FROM responses WHERE recipient_id = ? AND card_id = ?').get(id, body.cardId) as
    { reaction: Reaction; session_id: number } | undefined;
  if (!resp) throw new HTTPException(404, { message: 'Сначала оцените карточку' });
  const reason = d.prepare('SELECT polarity FROM response_reasons WHERE code = ?').get(body.reasonCode) as { polarity: string } | undefined;
  const expected = resp.reaction === 'dislike' ? 'negative' : resp.reaction === 'neutral' ? null : 'positive';
  if (!reason || reason.polarity !== expected) throw new HTTPException(400, { message: 'Причина не подходит к реакции' });
  d.prepare("UPDATE responses SET reason_code = ?, reason_text = ?, updated_at = updated_at WHERE recipient_id = ? AND card_id = ?")
    .run(body.reasonCode, body.text || null, id, body.cardId);
  d.prepare("INSERT INTO response_events(recipient_id, card_id, session_id, action, reason_code) VALUES (?, ?, ?, 'reason', ?)")
    .run(id, body.cardId, resp.session_id, body.reasonCode);
  return c.json({ ok: true });
});

recipientApi.post('/undo', (c) => {
  const id = c.get('recipientId');
  const d = db();
  const ev = d.prepare(`SELECT id, card_id, session_id, action, prev_reaction, prev_reason FROM response_events
      WHERE recipient_id = ? AND action IN ('answer','change') AND undone = 0 ORDER BY id DESC LIMIT 1`).get(id) as
    { id: number; card_id: number; session_id: number; action: string; prev_reaction: Reaction | null; prev_reason: string | null } | undefined;
  if (!ev) throw new HTTPException(400, { message: 'Нечего отменять' });
  tx(d, () => {
    if (ev.action === 'answer') {
      d.prepare('DELETE FROM responses WHERE recipient_id = ? AND card_id = ?').run(id, ev.card_id);
    } else {
      const r = ev.prev_reaction!;
      d.prepare(`UPDATE responses SET reaction = ?, score = ?, reason_code = ?, updated_at = datetime('now') WHERE recipient_id = ? AND card_id = ?`)
        .run(r, REACTION_SCORE[r], ev.prev_reason, id, ev.card_id);
    }
    d.prepare('UPDATE response_events SET undone = 1 WHERE id = ?').run(ev.id);
    d.prepare("INSERT INTO response_events(recipient_id, card_id, session_id, action) VALUES (?, ?, ?, 'undo')").run(id, ev.card_id, ev.session_id);
  });
  return c.json({ ok: true, card: recipientCard(d, ev.card_id), progress: progress(id) });
});

recipientApi.post('/compare', async (c) => {
  const id = c.get('recipientId');
  const b = parse(z.object({
    leftId: z.number().int().positive(), rightId: z.number().int().positive(),
    chosenId: z.number().int().positive().nullable(), dimension: z.string().max(60).nullable(),
  }), await c.req.json());
  if (b.chosenId != null && b.chosenId !== b.leftId && b.chosenId !== b.rightId) throw new HTTPException(400, { message: 'Неверный выбор' });
  const d = db();
  const n = (d.prepare('SELECT COUNT(*) AS n FROM cards WHERE id IN (?, ?) AND active = 1').get(b.leftId, b.rightId) as { n: number }).n;
  if (n !== 2 || b.leftId === b.rightId) throw new HTTPException(400, { message: 'Неверная пара' });
  const session = touchSession(d, id);
  d.prepare('INSERT INTO comparisons(recipient_id, session_id, left_card_id, right_card_id, chosen_card_id, dimension) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, session, b.leftId, b.rightId, b.chosenId, b.dimension);
  return c.json({ ok: true });
});

recipientApi.post('/pause', (c) => {
  db().prepare("UPDATE discovery_sessions SET ended_at = datetime('now') WHERE recipient_id = ? AND ended_at IS NULL").run(c.get('recipientId'));
  return c.json({ ok: true });
});
