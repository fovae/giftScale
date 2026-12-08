import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from './AdminApp';
import {
  ClsBadge, Conf, DIM_RU, Dist, DistLegend, EffectBadge, EffectBar, Empty, Evidence, IndexBar, REACTION_RU, Section, StatusBadge, Tile, TYPE_RU, useSort,
} from './ui';
import type { CategoryResult, Pattern, TagResult } from './types';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const STAGE_RU: Record<number, string> = { 1: 'Этап 1 · обзор', 3: 'Этап 3 · углубление', 4: 'Этап 4 · проверка гипотез', 5: 'Этап 5 · итог' };
const BUCKET_RU: Record<string, string> = { balanced: 'равномерный обзор', promising: 'перспективное', underexplored: 'мало изучено', validation: 'проверка гипотезы' };

// ───────────────────────── Overview ─────────────────────────

export function Overview() {
  const { analysis: a } = useAdmin();
  const o = a!.overview;
  const n = a!.nextPreview;
  const topCats = a!.categories.filter((c) => c.stat.n > 0).slice(0, 5);
  const topTags = a!.tags.filter((t) => t.effect.cls === 'driver+' || t.effect.cls === 'lean+').slice(0, 6);
  return (
    <>
      <header className="page-head">
        <h1>{a!.recipient.name}: обзор</h1>
        <p className="hint">Всё пересчитывается из исходных ответов при каждом открытии.</p>
      </header>
      {o.responses === 0 ? <Empty>Ответов пока нет. Отправьте ссылку из раздела <Link to="/fovaepannel/profiles">«Профили и ссылки»</Link>.</Empty> : null}
      <div className="tiles">
        <Tile label="Просмотрено карточек" value={o.viewed} />
        <Tile label="Ответов" value={o.responses} sub={`${o.love} «очень хочу»`} />
        <Tile label="Нравится" value={o.positive} sub={o.responses ? pct(o.positive / o.responses) : '—'} />
        <Tile label="Нейтрально" value={o.neutral} sub={o.responses ? pct(o.neutral / o.responses) : '—'} />
        <Tile label="Не нравится" value={o.negative} sub={o.responses ? pct(o.negative / o.responses) : '—'} />
        <Tile label="Категорий изучено" value={`${o.categoriesAnalyzed} / ${a!.categories.length}`} sub="≥ 3 ответа" />
        <Tile label="Закономерностей" value={o.patterns} />
        <Tile label="Объяснено признаками" value={pct(a!.model.r2)} sub={`R² модели · базовая оценка ${a!.model.baseline}`} />
        <Tile label="Покрытие" value={pct(o.coverage.overall)}
          sub={<>карточки {pct(o.coverage.cards)} · категории {pct(o.coverage.categories)} · признаки {pct(o.coverage.tags)}</>} />
      </div>

      <div className="grid-2">
        <Section title="Сильнейшие категории" actions={<Link to="/fovaepannel/categories" className="link-quiet">все →</Link>}>
          {topCats.length ? <table className="tbl compact"><tbody>
            {topCats.map((c) => <tr key={c.id}><td>{c.icon} {c.name}</td><td><IndexBar value={c.stat.index} n={c.stat.n} /></td><td><Conf stat={c.stat} /></td></tr>)}
          </tbody></table> : <Empty>Нет данных</Empty>}
        </Section>
        <Section title="Что повышает симпатию" hint="Чистый эффект признака при прочих равных." actions={<Link to="/fovaepannel/portrait" className="link-quiet">портрет →</Link>}>
          {topTags.length ? <table className="tbl compact"><tbody>
            {topTags.map((t) => <tr key={t.id}><td>{t.name} <span className="muted small">{DIM_RU[t.dimension]}</span></td><td><EffectBar e={t.effect} width={140} /></td><td><EffectBadge cls={t.effect.cls} /></td></tr>)}
          </tbody></table> : <Empty>Пока ни один признак не набрал достаточно наблюдений.</Empty>}
        </Section>
      </div>

      <div className="grid-2">
        <Section title="Формат подарка" hint="Вещи, впечатления и идеи: какой формат ближе.">
          <table className="tbl compact"><tbody>
            {a!.types.map((t) => <tr key={t.type}><td>{TYPE_RU[t.type]}</td><td><IndexBar value={t.stat.index} n={t.stat.n} /></td><td><EffectBar e={t.effect} width={120} /></td><td className="num">n={t.stat.n}</td></tr>)}
          </tbody></table>
        </Section>
        <Section title="Адаптивный подбор" hint="Что движок покажет получателю следующим и почему.">
          <dl className="kv">
            <dt>Этап</dt><dd>{STAGE_RU[n.stage] ?? n.stage}</dd>
            {n.kind === 'card' && <><dt>Карточка</dt><dd>{n.title}</dd><dt>Корзина</dt><dd>{BUCKET_RU[n.bucket!]}</dd><dt>Причина</dt><dd>{n.why}</dd></>}
            {n.kind === 'compare' && <><dt>Сравнение</dt><dd>{n.titles?.join(' ↔ ')}</dd><dt>Измерение</dt><dd>{n.dimension}</dd></>}
            {n.kind === 'done' && <><dt>Статус</dt><dd>Все активные карточки показаны</dd></>}
          </dl>
          <p className="hint">Распределение: {pct(a!.settings.distribution.promising)} перспективное · {pct(a!.settings.distribution.underexplored)} мало изученное · {pct(a!.settings.distribution.validation)} проверка гипотез.</p>
        </Section>
      </div>

      <div className="grid-2">
        <Section title="Бюджет" hint="Анализируется отдельно от симпатий: реакция на дорогую вещь не означает ожидания дорогого подарка.">
          <table className="tbl compact">
            <thead><tr><th>Диапазон</th><th>Индекс симпатии</th><th className="num">n</th><th>Комфорт</th></tr></thead>
            <tbody>{a!.budget.bands.map((b) => (
              <tr key={b.id}><td>{b.label}</td><td><IndexBar value={b.stat.index} n={b.stat.n} /></td><td className="num">{b.stat.n}</td>
                <td>{b.comfort == null ? <span className="muted">не спрашивали</span> : b.comfort}</td></tr>
            ))}</tbody>
          </table>
          <p className="interp">{a!.budget.interpretation}</p>
          <p className="hint">Корреляция цены и оценки: {a!.budget.correlation ?? '—'} · «слишком дорого»: {a!.budget.tooExpensive} · нравятся вещи от €200: {a!.budget.expensiveLiked}</p>
        </Section>
        <Section title="Сравнения" hint="Хранятся отдельно и не перезаписывают прямые оценки. Выбор одного не значит неприятие другого.">
          {a!.comparisons.decided === 0 ? <Empty>Сравнений пока не было.</Empty> : <>
            <p className="hint">Решено {a!.comparisons.decided} из {a!.comparisons.total}. Признаки, которые чаще «выигрывают»:</p>
            <table className="tbl compact"><tbody>
              {a!.comparisons.tags.slice(0, 6).map((t) => <tr key={t.id}><td>{t.name}</td><td className="num">+{t.wins} / −{t.losses}</td></tr>)}
            </tbody></table>
            <details><summary>Все сравнения</summary><ul className="plain">
              {a!.comparisons.items.map((x, i) => <li key={i}>{x.left} ↔ {x.right}: <b>{x.chosen ?? 'сложно выбрать'}</b></li>)}
            </ul></details>
          </>}
        </Section>
      </div>
    </>
  );
}

// ───────────────────────── Categories ─────────────────────────

export function Categories() {
  const { analysis: a } = useAdmin();
  const [minN, setMinN] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const rows = a!.categories.filter((c) => c.stat.n >= minN);
  const { sorted, th } = useSort<CategoryResult>(rows, { key: 'index', dir: -1 }, {
    name: (c) => c.name, index: (c) => c.stat.index, effect: (c) => c.effect.beta, pos: (c) => c.stat.posRatio, neg: (c) => c.stat.negRatio, n: (c) => c.stat.n, conf: (c) => c.stat.confidence,
  });
  return (
    <>
      <header className="page-head">
        <h1>Категории</h1>
        <p className="hint">Индекс = средняя оценка, переведённая в шкалу −100…+100 (0 — нейтрально). «Чистый эффект» — влияние самой категории при прочих равных (стиль, материал, тема карточек учтены отдельно), в баллах; усики — 95% интервал.</p>
      </header>
      <div className="filters">
        <label>Мин. наблюдений <input type="number" min={0} value={minN} onChange={(e) => setMinN(Number(e.target.value))} /></label>
        <DistLegend />
      </div>
      <table className="tbl">
        <thead><tr>{th('name', 'Категория')}{th('index', 'Индекс')}{th('effect', 'Чистый эффект')}<th>Распределение</th>{th('pos', '👍 %')}{th('neg', '👎 %')}{th('n', 'n')}{th('conf', 'Уверенность')}<th>Сильные подкатегории</th><th>Слабые</th></tr></thead>
        <tbody>
          {sorted.map((c) => (
            <Fragment key={c.id}>
              <tr className="clickable" onClick={() => setOpen(open === c.id ? null : c.id)}>
                <td>{open === c.id ? '▾' : '▸'} {c.icon} {c.name}</td>
                <td><IndexBar value={c.stat.index} n={c.stat.n} /></td>
                <td><EffectBar e={c.effect} width={140} /></td>
                <td><Dist stat={c.stat} /></td>
                <td className="num">{c.stat.n ? pct(c.stat.posRatio) : '—'}</td>
                <td className="num">{c.stat.n ? pct(c.stat.negRatio) : '—'}</td>
                <td className="num">{c.stat.n}</td>
                <td><Conf stat={c.stat} /></td>
                <td className="small">{c.strongest.map((s) => s.name).join(', ') || '—'}</td>
                <td className="small">{c.weakest.map((s) => s.name).join(', ') || '—'}</td>
              </tr>
              {open === c.id && (
                <tr className="expand"><td colSpan={10}>
                  <div className="grid-2">
                    <div>
                      <h4>Подкатегории</h4>
                      <table className="tbl compact"><tbody>
                        {c.subcategories.map((s) => <tr key={s.id}><td>{s.name}</td><td><IndexBar value={s.stat.index} n={s.stat.n} width={130} /></td><td className="num">n={s.stat.n}</td></tr>)}
                      </tbody></table>
                    </div>
                    <div><h4>Ответы, из которых сложился индекс</h4><Evidence items={c.evidence} limit={12} /></div>
                  </div>
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </>
  );
}

// ───────────────────────── Attributes ─────────────────────────

export function Attributes() {
  const { analysis: a } = useAdmin();
  const [dim, setDim] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const s = a!.settings;
  const rows = a!.tags.filter((t) => !dim || t.dimension === dim);
  const { sorted, th } = useSort<TagResult>(rows, { key: 'effect', dir: -1 }, {
    name: (t) => t.name, effect: (t) => t.effect.beta, index: (t) => (t.stat.n ? t.stat.index : -999), n: (t) => t.stat.n, cats: (t) => t.categoryCount, conf: (t) => t.stat.confidence,
  });
  const insufficient = a!.tags.filter((t) => t.stat.n < s.minTagObs);
  return (
    <>
      <header className="page-head">
        <h1>Признаки</h1>
        <p className="hint">Две оценки рядом. «Индекс» — простое среднее по карточкам с признаком: его легко исказить, если признак часто встречается вместе с любимой категорией. «Чистый эффект» — влияние признака при прочих равных (модель учитывает все признаки сразу), в баллах; усики — 95% интервал. Вывод делается по чистому эффекту. Значок ⚠ отмечает признаки, где простое среднее вводит в заблуждение.</p>
      </header>
      <div className="filters">
        <label>Измерение <select value={dim} onChange={(e) => setDim(e.target.value)}>
          <option value="">все</option>{Object.entries(DIM_RU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <DistLegend />
      </div>
      <table className="tbl">
        <thead><tr>{th('name', 'Признак')}<th>Измерение</th>{th('index', 'Индекс')}{th('effect', 'Чистый эффект')}<th>Распределение</th>{th('n', 'n')}{th('cats', 'Категорий')}<th>Вывод</th></tr></thead>
        <tbody>
          {sorted.map((t) => (
            <Fragment key={t.id}>
              <tr className="clickable" onClick={() => setOpen(open === t.id ? null : t.id)}>
                <td>{open === t.id ? '▾' : '▸'} {t.name}{t.confound && <span className="badge hypothesis small" data-tip={t.confound}>⚠</span>}{t.hypothesis && <span className="badge hypothesis small" data-tip="Большинство наблюдений по автоматически выведенному признаку">выведен</span>}</td>
                <td className="small">{DIM_RU[t.dimension]}</td>
                <td><IndexBar value={t.stat.index} n={t.stat.n} /></td>
                <td><EffectBar e={t.effect} width={140} /></td>
                <td><Dist stat={t.stat} /></td>
                <td className="num" data-tip={`явно: ${t.explicitN}, выведено: ${t.inferredN}`}>{t.stat.n}</td>
                <td className="num">{t.categoryCount}</td>
                <td>{t.stat.n < s.minTagObs ? <ClsBadge cls="insufficient" /> : <EffectBadge cls={t.effect.cls} />}</td>
              </tr>
              {open === t.id && <tr className="expand"><td colSpan={8}>{t.confound && <p className="confound">{t.confound}</p>}<Evidence items={t.evidence} limit={15} /></td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>

      <Section title="Сочетания признаков" hint={`Пары признаков на одной карточке, ≥ ${s.minComboObs} наблюдений. «Синергия» — на сколько баллов пара оценивается выше, чем предсказывает сумма эффектов её признаков (± стандартная ошибка).`}>
        {a!.combos.length === 0 ? <Empty>Пока нет пар с достаточным числом наблюдений.</Empty> : (
          <table className="tbl">
            <thead><tr><th>Сочетание</th><th>Индекс</th><th className="num">n</th><th className="num">Синергия</th><th>Уверенность</th><th></th></tr></thead>
            <tbody>{a!.combos.slice(0, 25).map((cb) => (
              <tr key={cb.tagIds.join()}>
                <td>{cb.names[0]} + {cb.names[1]}</td><td><IndexBar value={cb.stat.index} n={cb.stat.n} /></td><td className="num">{cb.stat.n}</td>
                <td className="num">{cb.residual > 0 ? '+' : ''}{cb.residual} <span className="muted small">±{cb.residualSe}</span></td><td><Conf stat={cb.stat} /></td>
                <td>{cb.synergy && <span className="badge measured">синергия</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Section>

      <Section title="Мало данных" hint="Эти признаки ещё не набрали минимум наблюдений, выводы по ним делать рано.">
        <div className="chips">{insufficient.map((t) => <span key={t.id} className="chip">{t.name} <span className="muted">n={t.stat.n}</span></span>)}</div>
      </Section>
    </>
  );
}

// ───────────────────────── Patterns ─────────────────────────

const KIND_RU: Record<Pattern['kind'], string> = {
  interest: 'Интерес', 'cross-category': 'Между категориями', driver: 'Признак', combination: 'Сочетание', format: 'Формат', clarification: 'Уточнение', negative: 'Неприятие',
};

export function Patterns() {
  const { analysis: a, reasons } = useAdmin();
  const [kind, setKind] = useState('');
  const list = a!.patterns.filter((p) => !kind || p.kind === kind);
  return (
    <>
      <header className="page-head">
        <h1>Закономерности</h1>
        <p className="hint">Повторяющиеся реакции, найденные автоматически. Каждая показана с доказательствами. Это наблюдения о вкусах, а не психологические характеристики. «Гипотеза» значит, что данных пока мало.</p>
      </header>
      <div className="filters">
        <label>Тип <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">все</option>{Object.entries(KIND_RU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      </div>
      {list.length === 0 && <Empty>Закономерностей пока нет: нужно больше ответов.</Empty>}
      <div className="pattern-list">
        {list.map((p) => (
          <article key={p.id} className={`pattern kind-${p.kind}`}>
            <header>
              <span className="badge kind">{KIND_RU[p.kind]}</span>
              <StatusBadge status={p.status} />
            </header>
            <h3>{p.title}</h3>
            <p className="interp">{p.interpretation}</p>
            <dl className="kv inline">
              <dt>Наблюдений</dt><dd>{p.n}</dd>
              {p.effect && <><dt>Чистый эффект</dt><dd><EffectBar e={p.effect} width={120} /></dd></>}
              <dt>Индекс</dt><dd><IndexBar value={p.index} n={p.n} width={120} /></dd>
              <dt>Средняя оценка</dt><dd>{p.mean.toFixed(2)} <span className="muted small">из −2…+3</span></dd>
              <dt>Уверенность</dt><dd><Conf stat={{ confidence: p.confidence, confidenceLabel: p.confidenceLabel, n: p.n }} /></dd>
              {p.categoryNames.length > 0 && <><dt>Категории</dt><dd>{p.categoryNames.join(', ')}</dd></>}
            </dl>
            {p.evidence.length > 0 && <details><summary>Подтверждающие карточки ({p.evidence.length})</summary><Evidence items={p.evidence} limit={20} reasons={reasons} /></details>}
          </article>
        ))}
      </div>
    </>
  );
}

// ───────────────────────── Dislikes ─────────────────────────

const REJ_RU = { category: 'Вся тема', attribute: 'Исполнение', specific: 'Конкретный предмет', 'already-have': 'Уже есть' } as const;

export function Dislikes() {
  const { analysis: a, reasons } = useAdmin();
  const ng = a!.negatives;
  const [kind, setKind] = useState('');
  const strongTags = Object.values(ng.tagsByDimension).flat();
  return (
    <>
      <header className="page-head">
        <h1>Антипатии</h1>
        <p className="hint">Отрицательные реакции разбираются отдельно. Нелюбовь к одному золотому кольцу не означает нелюбви ко всем украшениям, поэтому каждое «не моё» отнесено к одной из причин. Если получатель указал причину, модель винит только эту часть карточки (например, материал), а «уже есть» вообще не считается антипатией.</p>
      </header>
      <div className="tiles">
        {(Object.keys(REJ_RU) as (keyof typeof REJ_RU)[]).map((k) => <Tile key={k} label={REJ_RU[k]} value={ng.kindCounts[k] ?? 0} />)}
      </div>
      <div className="grid-2">
        <Section title="Нелюбимые категории">
          {ng.categories.length === 0 ? <Empty>Нет категорий с отрицательным индексом.</Empty> : (
            <table className="tbl compact"><tbody>{ng.categories.map((c) => (
              <tr key={c.id}><td>{c.icon} {c.name}</td><td><IndexBar value={c.stat.index} n={c.stat.n} /></td><td><EffectBar e={c.effect} width={130} /></td>
                <td><EffectBadge cls={c.effect.cls} /></td></tr>
            ))}</tbody></table>
          )}
        </Section>
        <Section title="Нелюбимые признаки" hint="По измерениям: материалы, цвета, стили и т. д.">
          {strongTags.length === 0 ? <Empty>Нет признаков с устойчиво отрицательной оценкой.</Empty> : (
            <table className="tbl compact"><tbody>{Object.entries(ng.tagsByDimension).flatMap(([d, ts]) => ts.map((t) => (
              <tr key={t.id}><td className="small muted">{DIM_RU[d]}</td><td>{t.name}</td><td><EffectBar e={t.effect} width={140} /></td><td><EffectBadge cls={t.effect.cls} /></td></tr>
            )))}</tbody></table>
          )}
        </Section>
      </div>
      <Section title="Причины отказа" hint="Указываются получателем по желанию.">
        {ng.reasons.length === 0 ? <Empty>Причины не указывались.</Empty> : (
          <div className="chips">{ng.reasons.map((r) => <span key={r.code} className="chip">{reasons[r.code] ?? r.code} <b>{r.count}</b></span>)}</div>
        )}
      </Section>
      <Section title="Все отказы" actions={<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">все типы</option>
        {Object.entries(REJ_RU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}>
        <table className="tbl">
          <thead><tr><th>Карточка</th><th>Тип</th><th>Объяснение</th><th>Причина</th></tr></thead>
          <tbody>{ng.rejections.filter((r) => !kind || r.kind === kind).map((r) => (
            <tr key={r.card.id}><td>{r.card.title}</td><td><span className={`badge rej-${r.kind}`}>{REJ_RU[r.kind]}</span></td>
              <td className="small">{r.explanation}</td><td className="small">{r.card.reasonCode ? reasons[r.card.reasonCode] : '—'}</td></tr>
          ))}</tbody>
        </table>
      </Section>
    </>
  );
}

// ───────────────────────── Wishlist ─────────────────────────

export function Wishlist() {
  const { analysis: a, reasons } = useAdmin();
  const w = a!.wishlist;
  const cols: [keyof typeof w, string, string][] = [
    ['favorites', 'Абсолютные фавориты', '«Очень хочу» и явное желание получить или высокая уместность как подарка'],
    ['strong', 'Сильные кандидаты', '«Очень хочу» или «нравится» с желанием иметь'],
    ['ideas', 'Интересные идеи', 'Понравилось'],
    ['surprises', 'Возможные сюрпризы', 'Понравилось вопреки сдержанному отношению к категории'],
  ];
  return (
    <>
      <header className="page-head"><h1>Вишлист</h1><p className="hint">Собирается автоматически из положительно оценённых карточек.</p></header>
      <div className="wish-grid">
        {cols.map(([k, title, hint]) => (
          <section key={k} className="panel wish-col">
            <h2>{title} <span className="count">{w[k].length}</span></h2>
            <p className="hint">{hint}</p>
            {w[k].length === 0 ? <Empty>Пусто</Empty> : (
              <ul className="wish-list">{w[k].map((it) => (
                <li key={it.card.id}>
                  <div><span className={`r-icon r-${it.card.reaction}`}>{REACTION_RU[it.card.reaction].icon}</span> <b>{it.card.title}</b></div>
                  <div className="small muted">{it.categoryName}{it.card.reasonCode ? ` · «${reasons[it.card.reasonCode]}»` : ''}</div>
                  <div className="small">{it.why}</div>
                </li>
              ))}</ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

