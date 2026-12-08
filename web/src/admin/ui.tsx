import { useState, type ReactNode } from 'react';
import type { CardRef, ConfidenceLabel, EffectClass, EffectSummary, Stat, TagClass } from './types';

export const CONF_RU: Record<ConfidenceLabel, string> = {
  'very-low': 'Очень низкая', low: 'Низкая', moderate: 'Средняя', high: 'Высокая', 'very-high': 'Очень высокая',
};
const CONF_STEPS: ConfidenceLabel[] = ['very-low', 'low', 'moderate', 'high', 'very-high'];

export const CLS_RU: Record<TagClass, string> = {
  'strong-positive': 'Сильная симпатия', 'weak-positive': 'Слабая симпатия', neutral: 'Нейтрально',
  'weak-negative': 'Слабое неприятие', 'strong-negative': 'Сильное неприятие', insufficient: 'Мало данных',
};

export const REACTION_RU: Record<string, { label: string; icon: string }> = {
  love: { label: 'Очень хочу', icon: '★' }, like: { label: 'Нравится', icon: '♥' },
  neutral: { label: 'Всё равно', icon: '–' }, dislike: { label: 'Не моё', icon: '✕' },
};

export const TYPE_RU: Record<string, string> = { product: 'Вещь', experience: 'Впечатление', concept: 'Идея / хобби' };
export const DIM_RU: Record<string, string> = {
  aesthetic: 'Стиль', material: 'Материал', color: 'Цвет', functional: 'Функция', emotional: 'Эмоции', lifestyle: 'Образ жизни', interest: 'Интерес',
};

export const EFFECT_RU: Record<EffectClass, string> = {
  'driver+': 'Повышает симпатию', 'lean+': 'Скорее плюс', indifferent: 'Не влияет', unclear: 'Неясно', 'lean-': 'Скорее минус', 'driver-': 'Отталкивает',
};
const fmt = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

/**
 * Net effect in score points on a fixed −2..+2 axis: bar = estimate, whisker = 95% interval.
 * Blue raises liking, red lowers it; a whisker crossing the midline means "not yet distinguishable from zero".
 */
export function EffectBar({ e, width = 170 }: { e: EffectSummary; width?: number }) {
  const R = 2;
  const x = (v: number) => (Math.max(-R, Math.min(R, v)) / R) * 50 + 50;
  const tip = `Чистый эффект ${fmt(e.beta)} балла (95%: ${fmt(e.low)} … ${fmt(e.high)}). Влияние признака при прочих равных.`;
  const lo = x(e.beta < 0 ? e.beta : 0), hi = x(e.beta < 0 ? 0 : e.beta);
  return (
    <span className="effect-bar" style={{ width }} data-tip={tip} aria-label={tip}>
      <span className="track" />
      <span className="mid" />
      <span className={`fill ${e.beta >= 0 ? 'pos' : 'neg'}`} style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
      <span className="ci" style={{ left: `${x(e.low)}%`, width: `${x(e.high) - x(e.low)}%` }} />
      <span className={`index-val ${e.beta >= 0 ? 'right' : 'left'}`}>{fmt(e.beta)}</span>
    </span>
  );
}

export function EffectBadge({ cls }: { cls: EffectClass }) {
  return <span className={`badge eff-${cls.replace('+', 'p').replace('-', 'm')}`}>{EFFECT_RU[cls]}</span>;
}

/** Diverging bar on −100..+100: blue for liking, red for disliking, gray track as the neutral midpoint. */
export function IndexBar({ value, n, width = 160 }: { value: number; n?: number; width?: number }) {
  const v = Math.max(-100, Math.min(100, value));
  const pct = Math.abs(v) / 2;
  const tip = `Индекс ${v > 0 ? '+' : ''}${v}${n != null ? ` · ${n} набл.` : ''}`;
  return (
    <span className="index-bar" style={{ width }} data-tip={tip} aria-label={tip}>
      <span className="track" />
      <span className="mid" />
      {n !== 0 && <span className={`fill ${v >= 0 ? 'pos' : 'neg'}`} style={v >= 0 ? { left: '50%', width: `${pct}%` } : { right: '50%', width: `${pct}%` }} />}
      <span className={`index-val ${v >= 0 ? 'right' : 'left'}`}>{n === 0 ? '—' : `${v > 0 ? '+' : ''}${Math.round(v)}`}</span>
    </span>
  );
}

/** Positive / neutral / negative split as a stacked bar with surface gaps. */
export function Dist({ stat, width = 120 }: { stat: Pick<Stat, 'pos' | 'neu' | 'neg' | 'n'>; width?: number }) {
  if (!stat.n) return <span className="muted">—</span>;
  const tip = `👍 ${stat.pos} · нейтр. ${stat.neu} · 👎 ${stat.neg}`;
  return (
    <span className="dist" style={{ width }} data-tip={tip} aria-label={tip}>
      {stat.pos > 0 && <span className="seg pos" style={{ flexGrow: stat.pos }} />}
      {stat.neu > 0 && <span className="seg neu" style={{ flexGrow: stat.neu }} />}
      {stat.neg > 0 && <span className="seg neg" style={{ flexGrow: stat.neg }} />}
    </span>
  );
}

export function DistLegend() {
  return (
    <span className="legend">
      <span><i className="sw pos" />нравится</span><span><i className="sw neu" />нейтрально</span><span><i className="sw neg" />не нравится</span>
    </span>
  );
}

export function Conf({ stat }: { stat: Pick<Stat, 'confidence' | 'confidenceLabel' | 'n'> }) {
  const lvl = CONF_STEPS.indexOf(stat.confidenceLabel);
  const tip = `C = n/(n+k) = ${stat.confidence} при n=${stat.n}. Это зрелость данных, а не вероятность.`;
  return (
    <span className="conf" data-tip={tip}>
      <span className="dots" aria-hidden>{CONF_STEPS.map((_, i) => <i key={i} className={i <= lvl ? 'on' : ''} />)}</span>
      <span className="conf-label">{CONF_RU[stat.confidenceLabel]}</span>
    </span>
  );
}

export function ClsBadge({ cls }: { cls: TagClass }) {
  return <span className={`badge cls-${cls}`}>{CLS_RU[cls]}</span>;
}

export function StatusBadge({ status }: { status: 'measured' | 'hypothesis' }) {
  return status === 'measured'
    ? <span className="badge measured" data-tip="Достаточно наблюдений, вывод устойчивый">✓ Подтверждено</span>
    : <span className="badge hypothesis" data-tip="Мало данных или выведено автоматически: это гипотеза, её стоит проверить">? Гипотеза</span>;
}

export function Evidence({ items, limit = 6, reasons }: { items: CardRef[]; limit?: number; reasons?: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return <span className="muted">нет наблюдений</span>;
  const shown = open ? items : items.slice(0, limit);
  return (
    <div className="evidence">
      <ul>
        {shown.map((e, i) => (
          <li key={`${e.id}-${i}`}>
            <span className={`r-icon r-${e.reaction}`} title={REACTION_RU[e.reaction].label}>{REACTION_RU[e.reaction].icon}</span>
            <span>{e.title}</span>
            {e.reasonCode && reasons?.[e.reasonCode] && <span className="muted small"> · {reasons[e.reasonCode]}</span>}
          </li>
        ))}
      </ul>
      {items.length > limit && <button className="link-btn" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : `Ещё ${items.length - limit}`}</button>}
    </div>
  );
}

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="tile">
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {sub && <div className="tile-sub">{sub}</div>}
    </div>
  );
}

export function Section({ title, hint, children, actions, className }: { title: string; hint?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`panel${className ? ` ${className}` : ''}`}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {hint && <p className="hint">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Meter({ value, label }: { value: number; label?: string }) {
  return (
    <span className="meter" data-tip={label ?? `${Math.round(value * 100)}%`}>
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  );
}

export function useSort<T>(rows: T[], initial: { key: string; dir: 1 | -1 }, getters: Record<string, (r: T) => number | string>) {
  const [sort, setSort] = useState(initial);
  const sorted = [...rows].sort((a, b) => {
    const g = getters[sort.key];
    const x = g(a), y = g(b);
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
  });
  const th = (key: string, label: string) => (
    <th className="sortable" onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : -1 })}
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      {label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
    </th>
  );
  return { sorted, th };
}
