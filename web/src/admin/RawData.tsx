import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAdmin } from './AdminApp';
import { Empty, REACTION_RU, Section, TYPE_RU } from './ui';
import { Icon } from '../icons';

interface Row {
  id: number; card_id: number; card: string; reaction: string; score: number; reason: string | null; reason_text: string | null;
  session_id: number; changed: number; previous_reaction: string | null; created_at: string; updated_at: string; category: string; type: string; tags: string | null;
}
interface Data {
  responses: Row[];
  comparisons: { id: number; left_title: string; right_title: string; chosen: string | null; dimension: string | null; created_at: string }[];
  events: { id: number; card: string; action: string; reaction: string | null; prev_reaction: string | null; reason_code: string | null; undone: number; created_at: string }[];
}
const ACTION_RU: Record<string, string> = { answer: 'ответ', change: 'изменение', reason: 'причина', undo: 'отмена' };

export function RawData() {
  const { rid, analysis } = useAdmin();
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState('');
  const [reaction, setReaction] = useState('');
  const [category, setCategory] = useState('');
  useEffect(() => {
    if (rid) api.get<Data>(`/admin/responses/${rid}`).then(setData);
  }, [rid, analysis]);

  const rows = useMemo(() => (data?.responses ?? []).filter((r) =>
    (!reaction || r.reaction === reaction) && (!category || r.category === category)
    && (!q || `${r.card} ${r.tags ?? ''} ${r.reason ?? ''} ${r.reason_text ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [data, q, reaction, category]);
  const cats = [...new Set((data?.responses ?? []).map((r) => r.category))].sort();

  return (
    <>
      <header className="page-head">
        <h1>Сырые данные</h1>
        <p className="hint">Исходные ответы — единственный источник истины. Вся аналитика пересчитывается из них. На каждую карточку хранится один актуальный ответ, вся история изменений лежит в журнале ниже.</p>
      </header>
      <div className="filters">
        <input placeholder="Поиск: карточка, тег, причина…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={reaction} onChange={(e) => setReaction(e.target.value)}><option value="">все реакции</option>
          {Object.entries(REACTION_RU).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">все категории</option>
          {cats.map((c) => <option key={c}>{c}</option>)}</select>
        <span className="spacer" />
        <a className="btn small" href={`/api/admin/export/${rid}?format=csv`}><Icon name="download" size={16} />CSV</a>
        <a className="btn small" href={`/api/admin/export/${rid}?format=json`}><Icon name="download" size={16} />JSON + анализ</a>
      </div>
      {!data ? <p className="muted">Загрузка…</p> : rows.length === 0 ? <Empty>Нет ответов.</Empty> : (
        <div className="tbl-wrap">
          <table className="tbl dense">
            <thead><tr><th>Карточка</th><th>Реакция</th><th className="num">Балл</th><th>Причина</th><th>Категория</th><th>Формат</th><th>Теги</th><th className="num">Сессия</th><th>Изменён</th><th>Время</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td>{r.card}</td>
                <td><span className={`r-tag r-${r.reaction}`}>{REACTION_RU[r.reaction].icon} {REACTION_RU[r.reaction].label}</span></td>
                <td className="num">{r.score > 0 ? '+' : ''}{r.score}</td>
                <td className="small">{r.reason ?? '—'}{r.reason_text ? `: «${r.reason_text}»` : ''}</td>
                <td className="small">{r.category}</td>
                <td className="small">{TYPE_RU[r.type]}</td>
                <td className="small muted">{r.tags}</td>
                <td className="num">{r.session_id}</td>
                <td className="small">{r.changed ? `было: ${REACTION_RU[r.previous_reaction!]?.label}` : ''}</td>
                <td className="small nowrap">{r.updated_at}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="hint">Показано {rows.length} из {data?.responses.length ?? 0}.</p>

      <div className="grid-2">
        <Section title="Сравнения">
          {!data?.comparisons.length ? <Empty>Нет</Empty> : <table className="tbl compact"><tbody>{data.comparisons.map((c) => (
            <tr key={c.id}><td className="small">{c.left_title} ↔ {c.right_title}</td><td className="small"><b>{c.chosen ?? 'сложно выбрать'}</b></td><td className="small nowrap muted">{c.created_at}</td></tr>
          ))}</tbody></table>}
        </Section>
        <Section title="Журнал событий" hint="Последние 500 действий, включая отмены.">
          {!data?.events.length ? <Empty>Нет</Empty> : <div className="tbl-wrap short"><table className="tbl compact"><tbody>{data.events.map((e) => (
            <tr key={e.id} className={e.undone ? 'undone' : ''}><td className="small nowrap">{e.created_at}</td><td className="small">{ACTION_RU[e.action]}</td>
              <td className="small">{e.card}</td><td className="small">{e.reaction ? REACTION_RU[e.reaction]?.label : e.reason_code ?? ''}{e.prev_reaction ? ` (было: ${REACTION_RU[e.prev_reaction]?.label})` : ''}{e.undone ? ' · отменено' : ''}</td></tr>
          ))}</tbody></table></div>}
        </Section>
      </div>
    </>
  );
}
