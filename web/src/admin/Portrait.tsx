import { Link } from 'react-router-dom';
import { useAdmin } from './AdminApp';
import { DIM_RU, EffectBadge, EffectBar, Empty, REACTION_RU, Section, Tile } from './ui';
import type { Trait } from './types';

const GROUP_RU: Record<string, string> = { ...DIM_RU, category: 'Категория' };
const pct = (v: number) => `${Math.round(v * 100)}%`;

function Traits({ items, empty }: { items: Trait[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>;
  return (
    <ul className="trait-list">
      {items.map((t) => (
        <li key={`${t.group}-${t.label}`}>
          <span>
            <b>{t.label}</b> <span className="sub">{GROUP_RU[t.group] ?? t.group} · {t.n} отв.</span>
            {!t.solid && <span className="badge hypothesis small">гипотеза</span>}
          </span>
          <EffectBar e={t.effect} width={150} />
        </li>
      ))}
    </ul>
  );
}

export function Portrait() {
  const { analysis: a } = useAdmin();
  const p = a!.portrait;
  const m = a!.model;
  return (
    <>
      <header className="page-head">
        <div className="portrait-head">
          <h1>{a!.recipient.name}: портрет вкуса</h1>
          <span className={`readiness ${p.readiness.level}`}>{p.readiness.label}</span>
        </div>
        <p className="hint">
          {p.readiness.note} Эффекты — «чистое» влияние признака при прочих равных, в баллах шкалы −2…+3: модель оценивает все признаки
          одновременно, поэтому «золото» не получает чужую заслугу «украшений». Полоска — оценка, усики — 95% интервал.
        </p>
      </header>

      <Section title="Главное" className="hero">
        <ul className="headline">{p.headline.map((h, i) => <li key={i}>{h}</li>)}</ul>
      </Section>

      <div className="grid-2">
        <Section title="Что повышает симпатию" hint="Признаки и категории с положительным чистым эффектом.">
          <Traits items={p.drivers} empty="Пока ничего не выделяется." />
        </Section>
        <Section title="Что отталкивает" hint="Лучше обходить при выборе подарка.">
          <Traits items={p.turnOffs} empty="Устойчивых антипатий не найдено." />
        </Section>
      </div>

      <div className="grid-2">
        <Section title="Интересы" hint="Темы, а не предметы: интерес к теме переносится на любой формат подарка.">
          <Traits items={[...p.interests.likes, ...p.interests.dislikes]} empty="Интересы пока не определились." />
        </Section>
        <Section title="Формат подарка" hint={p.format.summary}>
          {p.format.ranking.length === 0 ? <Empty>Нет данных</Empty> : (
            <ul className="trait-list">{p.format.ranking.map((f) => (
              <li key={f.type}><span><b>{f.label}</b> <span className="sub">{f.n} отв.</span></span><EffectBar e={f.effect} width={150} /></li>
            ))}</ul>
          )}
        </Section>
      </div>

      <Section title="Эстетический профиль" hint="По каждому измерению отдельно. «Не влияет» — тоже полезный вывод: на этом можно не экономить внимание.">
        <div className="dim-grid">
          {p.dimensions.map((d) => (
            <div key={d.dimension} className={`dim-card ${d.indifferent ? 'indifferent' : ''}`}>
              <h4>{d.label}</h4>
              <p className="small">{d.summary}</p>
              {[...d.likes.slice(0, 3), ...d.dislikes.slice(0, 2)].map((t) => (
                <div key={t.label} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <span>{t.label}</span><EffectBadge cls={t.effect.cls} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </Section>

      {p.clarifications.length > 0 && (
        <Section title="Уточнения" hint="Где простые средние вводят в заблуждение: признак выглядит любимым или нелюбимым, но реакцию объясняет другое.">
          {p.clarifications.map((c, i) => <p key={i} className="confound">{c}</p>)}
        </Section>
      )}

      {p.families.length > 0 && (
        <Section title="Один предмет — разное исполнение" hint="Варианты одной и той же вещи с разными материалами, цветами и стилем. Самое чистое доказательство того, что решает исполнение.">
          {p.families.map((f) => (
            <div key={f.family} className="family">
              <p className="small">{f.interpretation}</p>
              <ol>{f.members.map((x) => (
                <li key={x.card.id}>
                  <span className={`r-icon r-${x.card.reaction}`}>{REACTION_RU[x.card.reaction].icon}</span> {x.card.title}
                  {x.distinct.length > 0 && <span className="muted small"> · {x.distinct.join(', ')}</span>}
                </li>
              ))}</ol>
            </div>
          ))}
        </Section>
      )}

      <div className="grid-2">
        <Section title="Открытые вопросы" hint="Где следующие ответы дадут больше всего. Подбор карточек сам направляется сюда.">
          {p.openQuestions.length === 0 ? <Empty>Существенных пробелов нет.</Empty> : (
            <table className="tbl compact"><tbody>{p.openQuestions.map((q) => (
              <tr key={q.label}><td>{q.label}</td><td className="small muted">{GROUP_RU[q.group] ?? q.group}</td><td className="small">{q.why}</td><td className="num">n={q.n}</td></tr>
            ))}</tbody></table>
          )}
        </Section>
        <Section title="Надёжность модели">
          <div className="tiles">
            <Tile label="Ответов в модели" value={m.n} sub={m.excluded ? `${m.excluded} «уже есть» не учтены` : undefined} />
            <Tile label="Объяснено признаками" value={pct(m.r2)} sub="доля разброса ответов (R²)" />
            <Tile label="С причиной" value={pct(p.consistency.reasonsShare)} sub={`${m.scoped} отказов уточнены причиной`} />
            {p.consistency.comparisonsAgree != null && <Tile label="Сравнения" value={pct(p.consistency.comparisonsAgree)} sub={`совпали с прогнозом из ${p.consistency.comparisonsDecided}`} />}
          </div>
          <p className="interp">{p.consistency.summary}</p>
          <p className="hint">Подробности — в разделах <Link to="/fovaepannel/attributes">«Признаки»</Link> и <Link to="/fovaepannel/patterns">«Закономерности»</Link>.</p>
        </Section>
      </div>
    </>
  );
}
