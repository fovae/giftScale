import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAdmin } from './AdminApp';
import { CONF_RU, Empty, IndexBar, Meter, REACTION_RU, Section, TYPE_RU } from './ui';
import type { Recommendation } from './types';

interface Result {
  occasionId: number | null; items: Recommendation[]; concepts: Recommendation[];
  formula: { parts: { label: string; value: string; effect: number; n: number }[] };
}

const COMP_RU: Record<string, string> = { preference: 'Прогноз симпатии', gift: 'Как подарок', occasion: 'Повод', budget: 'Бюджет' };
const pts = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;

export function Recommendations() {
  const { rid, taxonomy, analysis } = useAdmin();
  const [occasion, setOccasion] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [data, setData] = useState<Result | null>(null);
  useEffect(() => {
    if (!rid) return;
    setData(null);
    api.get<Result>(`/admin/recommendations/${rid}${occasion ? `?occasion=${occasion}` : ''}`).then(setData);
  }, [rid, occasion, analysis]);

  const w = analysis!.settings.weights as Record<string, number>;
  const items = (data?.items ?? []).filter((r) => (!status || r.status === status) && (!type || r.type === type));
  const budget = analysis!.recipient;
  return (
    <>
      <header className="page-head">
        <h1>Рекомендации</h1>
        <p className="hint">
          Оценка = {Math.round((w.category + w.tag + w.combination) * 100)}% прогноз симпатии + {Math.round(w.gift * 100)}% уместность как подарка
          + {Math.round(w.occasion * 100)}% повод + {Math.round(w.budget * 100)}% бюджет. Прогноз берётся осторожный (оценка минус половина
          неопределённости), поэтому хорошо изученные варианты стоят выше рискованных догадок. Бюджет: {budget.budget_min == null && budget.budget_max == null ? 'не задан' : `${budget.budget_min ?? 0}–${budget.budget_max ?? '∞'} €`} (задаётся в «Профилях»).
        </p>
      </header>

      {data && data.formula.parts.length > 0 && (
        <Section title="Формула подарка" hint="Признак с самым сильным чистым эффектом в каждом измерении. Ориентир для поиска подарков за пределами карточек.">
          <div className="formula">{data.formula.parts.map((p) => (
            <div key={p.label} className="formula-part"><span className="muted small">{p.label}</span><b>{p.value}</b><span className="small muted">{pts(p.effect)} · n={p.n}</span></div>
          ))}</div>
        </Section>
      )}

      <div className="filters">
        <label>Повод <select value={occasion} onChange={(e) => setOccasion(e.target.value)}>
          <option value="">любой</option>{taxonomy?.occasions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select></label>
        <label>Статус <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">все</option><option value="rated">оценённые</option><option value="predicted">прогноз (не показывались)</option>
        </select></label>
        <label>Формат <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">все</option>{Object.entries(TYPE_RU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      </div>

      {!data ? <p className="muted">Считаем…</p> : items.length === 0 ? <Empty>Нет рекомендаций под эти фильтры.</Empty> : (
        <ol className="rec-list">{items.map((r, i) => <RecCard key={r.key} r={r} rank={i + 1} />)}</ol>
      )}

      {data && (
        <Section title="Новые идеи вне карточек" hint="Концепции, которых не было среди карточек. Прогноз модели по их признакам.">
          <ol className="rec-list">{data.concepts.slice(0, 8).map((r, i) => <RecCard key={r.key} r={r} rank={i + 1} />)}</ol>
        </Section>
      )}
    </>
  );
}

function RecCard({ r, rank }: { r: Recommendation; rank: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rec">
      <div className="rec-rank">{rank}</div>
      <div className="rec-body">
        <div className="rec-head">
          <h3>{r.title}</h3>
          <div className="rec-score" data-tip="Итоговая оценка 0–100">{Math.round(r.score)}</div>
        </div>
        {r.description && <p className="small">{r.description}</p>}
        <div className="rec-meta">
          <span>{r.categoryName}</span><span>{TYPE_RU[r.type]}</span><span>€{r.priceMin}–{r.priceMax}</span>
          {r.status === 'rated' && r.reaction && <span className={`r-tag r-${r.reaction}`}>{REACTION_RU[r.reaction].icon} {REACTION_RU[r.reaction].label}</span>}
          {r.status === 'predicted' && <span className="badge hypothesis">прогноз</span>}
          {r.status === 'concept' && <span className="badge kind">новая идея</span>}
        </div>
        <div className="rec-stats">
          <span data-tip={`Прогноз ${pts(r.predicted)} балла ± ${r.uncertainty}`}>Ожидаемая реакция <IndexBar value={r.expectedIndex} width={110} /></span>
          <span>Надёжность <b>{CONF_RU[r.reliabilityLabel]}</b></span>
          <span>Бюджет <Meter value={r.budgetFit} label={r.budgetFit === 1 ? 'в бюджете' : r.budgetFit === 0 ? 'дороже бюджета' : 'частично'} /></span>
          {r.occasionFit != null && <span>Повод {r.occasionFit ? '✓' : '✕'}</span>}
        </div>
        {(r.drivers.length > 0 || r.detractors.length > 0) && <div className="chips">
          {r.drivers.slice(0, 5).map((m) => <span key={m.label} className="chip">{m.label} <span style={{ color: 'var(--pos)' }}>{pts(m.effect)}</span></span>)}
          {r.detractors.slice(0, 3).map((m) => <span key={m.label} className="chip">{m.label} <span style={{ color: 'var(--neg)' }}>{pts(m.effect)}</span></span>)}
        </div>}
        <ul className="why">{r.explanation.map((e, i) => <li key={i}>{e}</li>)}{r.penalties.map((p, i) => <li key={`p${i}`} className="penalty">⚠ {p}</li>)}</ul>
        <button className="link-btn" onClick={() => setOpen(!open)}>{open ? 'Скрыть расчёт' : 'Показать расчёт'}</button>
        {open && (
          <table className="tbl compact calc"><tbody>
            {Object.entries(r.components).map(([k, v]) => <tr key={k}><td>{COMP_RU[k]}</td><td className="num">{v}</td></tr>)}
          </tbody></table>
        )}
      </div>
    </li>
  );
}
