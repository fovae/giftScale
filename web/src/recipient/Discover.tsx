import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { Icon, type IconName } from '../icons';

type Reaction = 'dislike' | 'neutral' | 'like' | 'love';
interface Card {
  id: number; title: string; description: string; type: 'product' | 'experience' | 'concept'; category: string;
  icon: string; coverFrom: string; coverTo: string; imageUrl: string | null;
}
interface Progress { answered: number; target: number; stage: number; stage1Size: number }
interface Reason { code: string; polarity: 'negative' | 'positive'; label: string }
type Step =
  | { kind: 'card'; card: Card }
  | { kind: 'compare'; left: Card; right: Card; dimension: string }
  | { kind: 'done' };

const TYPE_LABEL = { product: 'Вещь', experience: 'Впечатление', concept: 'Идея / хобби' };
const REACTIONS: { r: Reaction; label: string; icon: IconName; key: string }[] = [
  { r: 'dislike', label: 'Не моё', icon: 'x', key: '←' },
  { r: 'neutral', label: 'Всё равно', icon: 'minus', key: '↓' },
  { r: 'like', label: 'Нравится', icon: 'heart', key: '→' },
  { r: 'love', label: 'Очень хочу', icon: 'star', key: '↑' },
];

export function Discover() {
  const [state, setState] = useState<{ name: string; consented: boolean; reasons: Reason[] } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [keepGoing, setKeepGoing] = useState(false);
  const [reasonFor, setReasonFor] = useState<{ cardId: number; title: string; polarity: 'negative' | 'positive' } | null>(null);
  const [interstitial, setInterstitial] = useState(false);
  const closeReason = useCallback(() => setReasonFor(null), []);

  const load = useCallback(async (more = keepGoing) => {
    const n = await api.get<Step & { progress: Progress }>(`/r/next${more ? '?more=1' : ''}`);
    setProgress(n.progress);
    setStep(n);
  }, [keepGoing]);

  useEffect(() => {
    api.get<{ name: string; consented: boolean; reasons: Reason[]; canUndo: boolean }>('/r/state')
      .then((s) => {
        setState(s);
        setCanUndo(s.canUndo);
        if (s.consented) return load();
      })
      .catch((e) => setError(e instanceof ApiError && e.status === 401 ? 'Страница пока не готова. Загляните чуть позже.' : e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guard = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const respond = (card: Card, reaction: Reaction) => guard(async () => {
    const r = await api.post<{ progress: Progress; askReason: boolean }>('/r/respond', { cardId: card.id, reaction });
    setCanUndo(true);
    // "Why?" appears only when the engine says the answer is informative — not after every card.
    setReasonFor(r.askReason && reaction !== 'neutral'
      ? { cardId: card.id, title: card.title, polarity: reaction === 'dislike' ? 'negative' : 'positive' } : null);
    const s1 = r.progress.stage1Size;
    if (r.progress.answered === s1 && !localStorage.getItem('gs_stage2_seen')) {
      localStorage.setItem('gs_stage2_seen', '1');
      setInterstitial(true);
    }
    await load();
  });

  const undo = () => guard(async () => {
    const r = await api.post<{ card: Card; progress: Progress }>('/r/undo');
    setReasonFor(null);
    setProgress(r.progress);
    setStep({ kind: 'card', card: r.card });
    const s = await api.get<{ canUndo: boolean }>('/r/state');
    setCanUndo(s.canUndo);
  });

  if (error) return <Notice icon="lock" title="Что-то пошло не так" text={error} />;
  if (!state) return <Notice icon="gift" title="" text="Загружаем…" />;

  if (!state.consented) {
    return (
      <main className="center-screen">
        <div className="notice-card intro">
          <div className="big-emoji"><Icon name="gift" /></div>
          <h1>Привет{state.name ? <>, <span className="gradient-text">{state.name}</span></> : ''}!</h1>
          <p className="muted">Сейчас будут карточки с идеями: вещи, впечатления, хобби. Просто отмечайте, как вам каждая. Думать долго не нужно, первая реакция самая честная.</p>
          <ul className="howto">
            <li><span className="key" style={{ '--tint': 'var(--danger)' } as React.CSSProperties}><Icon name="x" /></span>Свайп влево — не моё</li>
            <li><span className="key" style={{ '--tint': 'var(--lav)' } as React.CSSProperties}><Icon name="heart" /></span>Вправо — нравится</li>
            <li><span className="key" style={{ '--tint': 'var(--g1)' } as React.CSSProperties}><Icon name="star" /></span>Вверх — очень хочу</li>
            <li><span className="key tint-gray" style={{ '--tint': '#a59cae' } as React.CSSProperties}><Icon name="minus" /></span>Или просто кнопки внизу</li>
          </ul>
          <p className="privacy"><Icon name="lock" />Ваши ответы увидит только тот, кто прислал эту ссылку: результаты нужны, чтобы лучше понять ваши вкусы. Больше их никто не видит.</p>
          <button className="btn primary wide" onClick={() => guard(async () => {
            await api.post('/r/consent');
            setState({ ...state, consented: true });
            await load();
          })}>Понятно, начнём</button>
        </div>
      </main>
    );
  }

  if (paused) {
    return <Notice icon="coffee" title="Перерыв" text="Ответы сохранены. Можно вернуться в любой момент по той же ссылке."
      action={<button className="btn primary wide" onClick={() => { setPaused(false); guard(() => load()); }}>Продолжить</button>} />;
  }

  if (interstitial) {
    return <Notice icon="sparkles" title="Отличное начало!" text="Дальше подборка будет подстраиваться под ваши ответы, и карточки станут точнее."
      action={<button className="btn primary wide" onClick={() => setInterstitial(false)}>Дальше</button>} />;
  }

  return (
    <div className="discover">
      <header className="discover-top">
        <button className="icon-btn" disabled={!canUndo || busy} onClick={undo} title="Отменить последний ответ" aria-label="Отменить последний ответ"><Icon name="undo" /></button>
        {progress && (
          <div className="progress" aria-label={`Отвечено ${progress.answered} из ${progress.target}`}>
            <div className="progress-bar"><div style={{ width: `${Math.min(100, (progress.answered / progress.target) * 100)}%` }} /></div>
            <span>{progress.answered} из {progress.target}</span>
          </div>
        )}
        <button className="icon-btn" onClick={() => guard(async () => { await api.post('/r/pause'); setPaused(true); })} title="Сделать перерыв" aria-label="Сделать перерыв"><Icon name="pause" /></button>
      </header>

      <main className="discover-main">
        {step?.kind === 'card' && <CardStage key={step.card.id} card={step.card} busy={busy} onReact={(r) => respond(step.card, r)} />}
        {step?.kind === 'compare' && <Compare step={step} busy={busy} onChoose={(chosenId) => guard(async () => {
          await api.post('/r/compare', { leftId: step.left.id, rightId: step.right.id, chosenId, dimension: step.dimension });
          setReasonFor(null);
          await load();
        })} />}
        {step?.kind === 'done' && (
          <div className="notice-card">
            <div className="big-emoji"><Icon name="heart" /></div>
            <h1>Спасибо!</h1>
            <p>Вы ответили на все основные карточки, этого уже достаточно. Если хочется, можно продолжить: каждая новая карточка уточняет картину.</p>
            <button className="btn primary wide" onClick={() => { setKeepGoing(true); guard(() => load(true)); }}>Продолжить</button>
          </div>
        )}
      </main>

      {reasonFor && (
        <ReasonBar key={reasonFor.cardId} item={reasonFor} reasons={state.reasons.filter((r) => r.polarity === reasonFor.polarity)}
          onClose={closeReason} />
      )}
    </div>
  );
}

function Notice({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return (
    <main className="center-screen">
      <div className="notice-card">
        <div className="big-emoji"><Icon name={icon} /></div>
        {title && <h1>{title}</h1>}
        <p className="muted">{text}</p>
        {action}
      </div>
    </main>
  );
}

function Cover({ card, compact }: { card: Card; compact?: boolean }) {
  return (
    <div className={`cover${compact ? ' compact' : ''}`} style={{ background: `linear-gradient(135deg, ${card.coverFrom}, ${card.coverTo})` }}>
      {card.imageUrl ? <img src={card.imageUrl} alt="" referrerPolicy="no-referrer" /> : <span className="cover-icon" aria-hidden>{card.icon}</span>}
      <span className="chip type">{TYPE_LABEL[card.type]}</span>
    </div>
  );
}

const THRESH = 90;

function CardStage({ card, busy, onReact }: { card: Card; busy: boolean; onReact: (r: Reaction) => void }) {
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [leaving, setLeaving] = useState<Reaction | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const decide = useCallback((r: Reaction) => {
    if (busy || leaving) return;
    setLeaving(r);
    setTimeout(() => onReact(r), 220);
  }, [busy, leaving, onReact]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName) && e.key === ' ') return;
      const map: Record<string, Reaction> = { ArrowLeft: 'dislike', ArrowRight: 'like', ArrowUp: 'love', ArrowDown: 'neutral' };
      if (map[e.key]) { e.preventDefault(); decide(map[e.key]); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [decide]);

  const hint: Reaction | null = drag.y < -THRESH && Math.abs(drag.y) > Math.abs(drag.x) ? 'love'
    : drag.x > THRESH ? 'like' : drag.x < -THRESH ? 'dislike' : null;

  const fly: Record<Reaction, string> = {
    dislike: 'translate(-140%, 0) rotate(-18deg)', like: 'translate(140%, 0) rotate(18deg)',
    love: 'translate(0, -140%)', neutral: 'translate(0, 40%) scale(.9)',
  };
  const transform = leaving ? fly[leaving] : `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`;

  return (
    <>
      <div className="card-area">
        <article
          className={`swipe-card${drag.active ? ' dragging' : ''}${leaving ? ' leaving' : ''}`}
          style={{ transform, opacity: leaving ? 0 : 1 }}
          onPointerDown={(e) => {
            if (busy || leaving) return;
            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
            start.current = { x: e.clientX, y: e.clientY };
            setDrag({ x: 0, y: 0, active: true });
          }}
          onPointerMove={(e) => start.current && setDrag({ x: e.clientX - start.current.x, y: e.clientY - start.current.y, active: true })}
          onPointerUp={() => {
            start.current = null;
            if (hint) decide(hint);
            setDrag({ x: 0, y: 0, active: false });
          }}
          onPointerCancel={() => { start.current = null; setDrag({ x: 0, y: 0, active: false }); }}
        >
          <Cover card={card} />
          <div className="card-body">
            <div className="card-meta"><span>{card.category}</span></div>
            <h2>{card.title}</h2>
            <p>{card.description}</p>
          </div>
          {hint && <div className={`stamp stamp-${hint}`}>{REACTIONS.find((x) => x.r === hint)!.label}</div>}
        </article>
      </div>
      <div className="reaction-bar" role="group" aria-label="Ваша реакция">
        {REACTIONS.map((x) => (
          <button key={x.r} className={`react react-${x.r}`} disabled={busy || !!leaving} onClick={() => decide(x.r)} aria-keyshortcuts={x.key}>
            <span className="react-icon" aria-hidden><Icon name={x.icon} /></span>
            <span className="react-label">{x.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function Compare({ step, busy, onChoose }: { step: Extract<Step, { kind: 'compare' }>; busy: boolean; onChoose: (id: number | null) => void }) {
  return (
    <div className="compare">
      <h2 className="compare-title">Если выбирать одно, что ближе?</h2>
      <div className="compare-grid">
        {[step.left, step.right].map((c) => (
          <button key={c.id} className="compare-card" disabled={busy} onClick={() => onChoose(c.id)}>
            <Cover card={c} compact />
            <div className="card-body">
              <h3>{c.title}</h3>
              <p>{c.description}</p>
            </div>
          </button>
        ))}
      </div>
      <button className="btn ghost" disabled={busy} onClick={() => onChoose(null)}>Сложно выбрать</button>
    </div>
  );
}

function ReasonBar({ item, reasons, onClose }: {
  item: { cardId: number; title: string; polarity: 'negative' | 'positive' }; reasons: Reason[]; onClose: () => void;
}) {
  const [sent, setSent] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  useEffect(() => {
    if (other) return;
    const t = setTimeout(onClose, sent ? 900 : 7000);
    return () => clearTimeout(t);
  }, [sent, other, onClose]);
  const send = async (code: string, t?: string) => {
    setSent(code);
    setOther(false);
    try { await api.post('/r/reason', { cardId: item.cardId, reasonCode: code, text: t }); } catch { /* optional */ }
  };
  return (
    <aside className="reason-bar" aria-live="polite">
      <div className="reason-head">
        <span>{sent ? <>Спасибо, учтено <Icon name="check" size={15} /></> : <>Почему? <em>необязательно</em></>}</span>
        <button className="icon-btn small" onClick={onClose} aria-label="Закрыть"><Icon name="x" size={14} /></button>
      </div>
      {!sent && !other && (
        <div className="reason-chips">
          {reasons.map((r) => (
            <button key={r.code} className="chip-btn" onClick={() => (r.code.startsWith('other') ? setOther(true) : send(r.code))}>{r.label}</button>
          ))}
        </div>
      )}
      {other && (
        <form className="reason-other" onSubmit={(e) => { e.preventDefault(); send(reasons.find((r) => r.code.startsWith('other'))!.code, text); }}>
          <input autoFocus maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="Пара слов…" />
          <button className="btn primary small">Ок</button>
        </form>
      )}
    </aside>
  );
}
