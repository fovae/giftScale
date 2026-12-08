import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAdmin } from './AdminApp';
import { DIM_RU, Empty, Section, TYPE_RU } from './ui';
import { Icon } from '../icons';

// ───────────────────────── Profiles ─────────────────────────

export function Profiles() {
  const { recipients, reloadRecipients, reload, setRid } = useAdmin();
  const [name, setName] = useState('');
  const [link, setLink] = useState<{ id: number; url: string } | null>(null);
  const [err, setErr] = useState('');
  const show = (id: number, path: string) => setLink({ id, url: `${location.origin}${path}` });
  return (
    <>
      <header className="page-head"><h1>Профили и ссылки</h1>
        <p className="hint">Получатель заходит по личной секретной ссылке, пароль не нужен. Ссылка показывается один раз. Если она потерялась или попала не туда, выпустите новую: старая сразу перестанет работать.</p></header>
      {link && (
        <div className="link-box">
          <div><b>Личная ссылка</b> (скопируйте сейчас, больше она показана не будет):</div>
          <code>{link.url}</code>
          <button className="btn small primary" onClick={() => navigator.clipboard.writeText(link.url)}><Icon name="link" size={16} />Копировать</button>
          <button className="link-btn" onClick={() => setLink(null)}>Скрыть</button>
        </div>
      )}
      <Section title="Новый профиль">
        <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api.post<{ id: number; linkPath: string }>('/admin/recipients', { name });
            show(r.id, r.linkPath); setName(''); await reloadRecipients(); setRid(r.id);
          } catch (x) { setErr((x as Error).message); }
        }}>
          <input placeholder="Имя получателя" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          <button className="btn primary">Создать и получить ссылку</button>
        </form>
        {err && <p className="error">{err}</p>}
      </Section>
      {recipients.map((r) => <ProfileRow key={r.id} r={r} onLink={(p) => show(r.id, p)} onChange={async () => { await reloadRecipients(); await reload(); }} />)}
    </>
  );
}

function ProfileRow({ r, onLink, onChange }: { r: ReturnType<typeof useAdmin>['recipients'][number]; onLink: (p: string) => void; onChange: () => Promise<void> }) {
  const [min, setMin] = useState(r.budget_min?.toString() ?? '');
  const [max, setMax] = useState(r.budget_max?.toString() ?? '');
  const [saved, setSaved] = useState(false);
  return (
    <Section title={r.name} hint={<>Ответов: {r.answered} · согласие: {r.consent_at ?? 'ещё не открывали'} · последняя активность: {r.last_active ?? '—'}</>}
      actions={<div className="row">
        <button className="btn small" onClick={async () => {
          if (!confirm('Выпустить новую ссылку? Старая перестанет работать.')) return;
          onLink((await api.post<{ linkPath: string }>(`/admin/recipients/${r.id}/link`)).linkPath);
        }}>Новая ссылка</button>
        <button className="btn small danger" onClick={async () => {
          if (!confirm(`Удалить ВСЕ ответы профиля «${r.name}»? Это нельзя отменить. Сначала можно сделать экспорт.`)) return;
          await api.del(`/admin/recipients/${r.id}/responses`); await onChange();
        }}>Сбросить ответы</button>
      </div>}>
      <form className="row" onSubmit={async (e) => {
        e.preventDefault();
        await api.patch(`/admin/recipients/${r.id}`, { budgetMin: min === '' ? null : Number(min), budgetMax: max === '' ? null : Number(max) });
        setSaved(true); setTimeout(() => setSaved(false), 1500); await onChange();
      }}>
        <span>Бюджет для рекомендаций, €</span>
        <input type="number" min={0} placeholder="от" value={min} onChange={(e) => setMin(e.target.value)} className="w-num" />
        <input type="number" min={0} placeholder="до" value={max} onChange={(e) => setMax(e.target.value)} className="w-num" />
        <button className="btn small">{saved ? '✓ Сохранено' : 'Сохранить'}</button>
      </form>
    </Section>
  );
}

// ───────────────────────── Cards ─────────────────────────

interface AdminCard {
  id: number; title: string; description: string; type: 'product' | 'experience' | 'concept'; category_id: number; subcategory_id: number | null; family: string | null;
  price_min: number; price_max: number; practicality: number; gift_suitability: number; cover_icon: string; cover_from: string; cover_to: string;
  image_url: string | null; active: number; responses: number; tagIds: number[]; inferredTagIds: number[]; extraCategoryIds: number[]; occasionIds: number[];
}

const blank = (categoryId: number): AdminCard => ({
  id: 0, title: '', description: '', type: 'product', category_id: categoryId, subcategory_id: null, family: null, price_min: 20, price_max: 60,
  practicality: 3, gift_suitability: 3, cover_icon: '🎁', cover_from: '#f3e7e9', cover_to: '#e3eeff', image_url: null, active: 1,
  responses: 0, tagIds: [], inferredTagIds: [], extraCategoryIds: [], occasionIds: [],
});

export function CardsManager() {
  const { taxonomy, reload } = useAdmin();
  const [cards, setCards] = useState<AdminCard[]>([]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [edit, setEdit] = useState<AdminCard | null>(null);
  const load = () => api.get<AdminCard[]>('/admin/cards').then(setCards);
  useEffect(() => { load(); }, []);
  const tagName = useMemo(() => new Map(taxonomy?.tags.map((t) => [t.id, t.name])), [taxonomy]);
  const catName = useMemo(() => new Map(taxonomy?.categories.map((c) => [c.id, `${c.icon} ${c.name}`])), [taxonomy]);
  if (!taxonomy) return null;
  const rows = cards.filter((c) => (showInactive || c.active) && (!cat || c.category_id === Number(cat)) && (!q || c.title.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <header className="page-head"><h1>Карточки</h1><p className="hint">Всего {cards.length}, активных {cards.filter((c) => c.active).length}. Отключённая карточка больше не показывается, но ответы на неё остаются в анализе.</p></header>
      <div className="filters">
        <input placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">все категории</option>
          {taxonomy.categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
        <label className="check"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> показывать отключённые</label>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEdit(blank(taxonomy.categories[0].id))}>
          <Icon name="plus" size={18} />Новая карточка</button>
      </div>
      <div className="tbl-wrap">
        <table className="tbl dense">
          <thead><tr><th></th><th>Название</th><th>Категория</th><th>Формат</th><th>Цена</th><th>Теги</th><th className="num">Ответов</th><th></th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} className={c.active ? '' : 'undone'}>
              <td><span className="mini-cover" style={{ background: `linear-gradient(135deg, ${c.cover_from}, ${c.cover_to})` }}>{c.cover_icon}</span></td>
              <td>{c.title}</td>
              <td className="small">{catName.get(c.category_id)}</td>
              <td className="small">{TYPE_RU[c.type]}</td>
              <td className="small nowrap">€{c.price_min}–{c.price_max}</td>
              <td className="small muted">{c.tagIds.map((t) => tagName.get(t)).join(', ')}{c.inferredTagIds.length ? <i> + выведено: {c.inferredTagIds.map((t) => tagName.get(t)).join(', ')}</i> : null}</td>
              <td className="num">{c.responses}</td>
              <td><button className="link-btn" onClick={() => setEdit(c)}>Изменить</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {edit && <CardEditor card={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); await reload(); }} />}
    </>
  );
}

function CardEditor({ card, onClose, onSaved }: { card: AdminCard; onClose: () => void; onSaved: () => Promise<void> }) {
  const { taxonomy } = useAdmin();
  const [c, setC] = useState(card);
  const [err, setErr] = useState('');
  const set = <K extends keyof AdminCard>(k: K, v: AdminCard[K]) => setC({ ...c, [k]: v });
  const toggle = (k: 'tagIds' | 'extraCategoryIds' | 'occasionIds', id: number) =>
    set(k, c[k].includes(id) ? c[k].filter((x) => x !== id) : [...c[k], id]);
  const subs = taxonomy!.subcategories.filter((s) => s.category_id === c.category_id);
  const dims = Object.keys(DIM_RU);
  const save = async () => {
    setErr('');
    const body = {
      title: c.title, description: c.description, type: c.type, categoryId: c.category_id, subcategoryId: c.subcategory_id, family: c.family || null,
      priceMin: c.price_min, priceMax: c.price_max, practicality: c.practicality, giftSuitability: c.gift_suitability,
      coverIcon: c.cover_icon, coverFrom: c.cover_from, coverTo: c.cover_to, imageUrl: c.image_url || null,
      tagIds: c.tagIds, extraCategoryIds: c.extraCategoryIds, occasionIds: c.occasionIds, active: !!c.active,
    };
    try {
      if (c.id) await api.put(`/admin/cards/${c.id}`, body);
      else await api.post('/admin/cards', body);
      await onSaved();
    } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <header className="modal-head"><h2>{c.id ? 'Карточка' : 'Новая карточка'}</h2><button className="icon-btn small" onClick={onClose} aria-label="Закрыть"><Icon name="x" size={16} /></button></header>
        <div className="editor">
          <div className="editor-preview">
            <div className="cover" style={{ background: `linear-gradient(135deg, ${c.cover_from}, ${c.cover_to})` }}>
              {c.image_url ? <img src={c.image_url} alt="" referrerPolicy="no-referrer" /> : <span className="cover-icon">{c.cover_icon}</span>}
            </div>
            <div className="row">
              <label>Иконка<input value={c.cover_icon} onChange={(e) => set('cover_icon', e.target.value)} maxLength={8} className="w-num" /></label>
              <label>Цвет 1<input type="color" value={c.cover_from} onChange={(e) => set('cover_from', e.target.value)} /></label>
              <label>Цвет 2<input type="color" value={c.cover_to} onChange={(e) => set('cover_to', e.target.value)} /></label>
            </div>
            <label>Картинка (https-ссылка, необязательно)<input value={c.image_url ?? ''} onChange={(e) => set('image_url', e.target.value || null)} placeholder="https://…" /></label>
          </div>
          <div className="editor-fields">
            <label>Название<input value={c.title} onChange={(e) => set('title', e.target.value)} maxLength={120} /></label>
            <label>Описание<textarea rows={3} value={c.description} onChange={(e) => set('description', e.target.value)} maxLength={600} /></label>
            <div className="row">
              <label>Формат<select value={c.type} onChange={(e) => set('type', e.target.value as AdminCard['type'])}>
                {Object.entries(TYPE_RU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Категория<select value={c.category_id} onChange={(e) => setC({ ...c, category_id: Number(e.target.value), subcategory_id: null })}>
                {taxonomy!.categories.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}</select></label>
              <label>Подкатегория<select value={c.subcategory_id ?? ''} onChange={(e) => set('subcategory_id', e.target.value ? Number(e.target.value) : null)}>
                <option value="">—</option>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <label data-tip="Карточки с одинаковым кодом — один и тот же предмет в разном исполнении (например, necklace). Их сравнение показывает, что именно решает: материал, цвет или стиль.">
                Семейство<input value={c.family ?? ''} onChange={(e) => set('family', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') || null)} placeholder="напр. necklace" className="w-num" style={{ width: 130 }} /></label>
            </div>
            <div className="row">
              <label>Цена от, €<input type="number" min={0} value={c.price_min} onChange={(e) => set('price_min', Number(e.target.value))} className="w-num" /></label>
              <label>до, €<input type="number" min={0} value={c.price_max} onChange={(e) => set('price_max', Number(e.target.value))} className="w-num" /></label>
              <label>Практичность 1–5<input type="number" min={1} max={5} value={c.practicality} onChange={(e) => set('practicality', Number(e.target.value))} className="w-num" /></label>
              <label>Уместность как подарка 1–5<input type="number" min={1} max={5} value={c.gift_suitability} onChange={(e) => set('gift_suitability', Number(e.target.value))} className="w-num" /></label>
            </div>
            <fieldset><legend>Теги</legend>
              {dims.map((d) => (
                <div key={d} className="tag-group"><span className="muted small">{DIM_RU[d]}</span>
                  {taxonomy!.tags.filter((t) => t.dimension === d && t.active).map((t) => (
                    <button type="button" key={t.id} className={`chip-btn${c.tagIds.includes(t.id) ? ' on' : ''}`} onClick={() => toggle('tagIds', t.id)}>{t.name}</button>
                  ))}
                </div>
              ))}
            </fieldset>
            <fieldset><legend>Дополнительные категории (для анализа)</legend>
              {taxonomy!.categories.filter((x) => x.id !== c.category_id).map((x) => (
                <button type="button" key={x.id} className={`chip-btn${c.extraCategoryIds.includes(x.id) ? ' on' : ''}`} onClick={() => toggle('extraCategoryIds', x.id)}>{x.icon} {x.name}</button>
              ))}
            </fieldset>
            <fieldset><legend>Поводы</legend>
              {taxonomy!.occasions.map((o) => (
                <button type="button" key={o.id} className={`chip-btn${c.occasionIds.includes(o.id) ? ' on' : ''}`} onClick={() => toggle('occasionIds', o.id)}>{o.name}</button>
              ))}
            </fieldset>
            <label className="check"><input type="checkbox" checked={!!c.active} onChange={(e) => set('active', e.target.checked ? 1 : 0)} /> Активна (показывается получателю)</label>
          </div>
        </div>
        {err && <p className="error">{err}</p>}
        <footer className="modal-foot"><button className="btn" onClick={onClose}>Отмена</button><button className="btn primary" onClick={save}>Сохранить</button></footer>
      </div>
    </div>
  );
}

// ───────────────────────── Taxonomy ─────────────────────────

export function TaxonomyManager() {
  const { taxonomy, reload } = useAdmin();
  const [err, setErr] = useState('');
  if (!taxonomy) return null;
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await reload(); } catch (x) { setErr((x as Error).message); } };
  return (
    <>
      <header className="page-head"><h1>Категории и теги</h1><p className="hint">Удаления нет, только отключение: так сохраняется история ответов.</p></header>
      {err && <p className="error">{err}</p>}
      <Section title="Категории и подкатегории">
        {taxonomy.categories.map((c) => (
          <div key={c.id} className={`tax-cat${c.active ? '' : ' undone'}`}>
            <InlineEdit value={c.name} icon={c.icon} active={!!c.active} onSave={(name, icon, active) => run(() => api.put(`/admin/categories/${c.id}`, { name, icon: icon ?? c.icon, active }))} />
            <div className="chips">
              {taxonomy.subcategories.filter((s) => s.category_id === c.id).map((s) => (
                <InlineEdit key={s.id} small value={s.name} active={!!s.active} onSave={(name, _i, active) => run(() => api.put(`/admin/subcategories/${s.id}`, { name, active }))} />
              ))}
              <AddForm placeholder="+ подкатегория" onAdd={(name, slug) => run(() => api.post('/admin/subcategories', { categoryId: c.id, name, slug }))} />
            </div>
          </div>
        ))}
        <AddForm placeholder="+ новая категория" withIcon onAdd={(name, slug, icon) => run(() => api.post('/admin/categories', { name, slug, icon }))} />
      </Section>
      <Section title="Теги" hint="Число рядом с тегом показывает, на скольких карточках он стоит.">
        {Object.entries(DIM_RU).map(([d, label]) => (
          <div key={d} className="tag-group">
            <h4>{label}</h4>
            <div className="chips">
              {taxonomy.tags.filter((t) => t.dimension === d).map((t) => (
                <InlineEdit key={t.id} small value={t.name} suffix={String(t.cards)} active={!!t.active} onSave={(name, _i, active) => run(() => api.put(`/admin/tags/${t.id}`, { name, dimension: d, active }))} />
              ))}
              <AddForm placeholder="+ тег" onAdd={(name, slug) => run(() => api.post('/admin/tags', { name, slug, dimension: d }))} />
            </div>
          </div>
        ))}
      </Section>
    </>
  );
}

function slugify(s: string) {
  const map: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ы: 'y', э: 'e', ю: 'yu', я: 'ya' };
  return s.toLowerCase().split('').map((ch) => map[ch] ?? ch).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || `item-${Date.now()}`;
}

function AddForm({ placeholder, onAdd, withIcon }: { placeholder: string; onAdd: (name: string, slug: string, icon?: string) => void; withIcon?: boolean }) {
  const [v, setV] = useState('');
  const [icon, setIcon] = useState('🎁');
  return (
    <form className="add-form" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v.trim(), slugify(v), icon); setV(''); } }}>
      {withIcon && <input value={icon} onChange={(e) => setIcon(e.target.value)} className="w-icon" maxLength={8} />}
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} maxLength={80} />
    </form>
  );
}

function InlineEdit({ value, icon, active, small, suffix, onSave }: {
  value: string; icon?: string; active: boolean; small?: boolean; suffix?: string; onSave: (name: string, icon: string | undefined, active: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  const [ic, setIc] = useState(icon);
  if (editing) {
    return (
      <form className="inline-edit" onSubmit={(e) => { e.preventDefault(); onSave(v, ic, active); setEditing(false); }}>
        {icon !== undefined && <input value={ic} onChange={(e) => setIc(e.target.value)} className="w-icon" />}
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn small">✓</button>
        <button type="button" className="btn small" onClick={() => onSave(value, icon, !active)}>{active ? 'Отключить' : 'Включить'}</button>
        <button type="button" className="link-btn" onClick={() => setEditing(false)}>отмена</button>
      </form>
    );
  }
  return (
    <button className={`${small ? 'chip-btn' : 'tax-title'}${active ? '' : ' off'}`} onClick={() => setEditing(true)} title="Изменить">
      {icon} {value}{suffix && <span className="muted"> {suffix}</span>}{!active && ' (откл.)'}
    </button>
  );
}

// ───────────────────────── Settings ─────────────────────────

type S = Record<string, any>;
const FIELDS: [string, string, string, number?][] = [
  ['k', 'Параметр стабилизации k', 'C = n/(n+k). Чем больше k, тем больше наблюдений нужно для высокой уверенности.', 1],
  ['minTagObs', 'Мин. наблюдений для признака', 'До этого порога признак не получает оценку.'],
  ['minComboObs', 'Мин. наблюдений для сочетания', ''],
  ['comboLift', 'Порог синергии, баллы', 'На сколько пара должна превосходить сумму эффектов своих признаков.', 0.1],
  ['minPatternCategories', 'Мин. категорий для закономерности', ''],
  ['strongIndex', 'Порог «сильной» оценки', 'По модулю индекса, −100…100.'],
  ['weakIndex', 'Порог «слабой» оценки', ''],
  ['stage1Size', 'Карточек на этапе 1', 'Равномерный обзор перед адаптивным подбором.'],
  ['targetAnswers', 'Цель по ответам', 'После этого получатель видит «Спасибо» и может продолжить.'],
  ['comparisonEvery', 'Сравнение каждые N карточек', '0 — без сравнений.'],
  ['reasonEvery', 'Вопрос «почему?» не чаще, чем раз в N ответов', 'Вопрос появляется только после информативных ответов: отказ, «очень хочу» или неожиданная реакция.'],
];

export function SettingsPage() {
  const { reload } = useAdmin();
  const [s, setS] = useState<S | null>(null);
  const [defaults, setDefaults] = useState<S | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { api.get<{ settings: S; defaults: S }>('/admin/settings').then((r) => { setS(r.settings); setDefaults(r.defaults); }); }, []);
  if (!s || !defaults) return null;
  const save = async (v: S) => {
    setMsg('');
    try {
      const r = await api.put<{ settings: S }>('/admin/settings', v);
      setS(r.settings); setMsg('✓ Сохранено, аналитика пересчитана'); await reload();
    } catch (x) { setMsg((x as Error).message); }
  };
  const num = (path: [string, string?], step = 1) => {
    const [a, b] = path;
    const val = b ? s[a][b] : s[a];
    return <input type="number" step={step} value={val} onChange={(e) => {
      const v = Number(e.target.value);
      setS(b ? { ...s, [a]: { ...s[a], [b]: v } } : { ...s, [a]: v });
    }} className="w-num" />;
  };
  const wSum = Object.values(s.weights as Record<string, number>).reduce((x, y) => x + y, 0);
  const dSum = Object.values(s.distribution as Record<string, number>).reduce((x, y) => x + y, 0);
  return (
    <>
      <header className="page-head"><h1>Настройки движка</h1><p className="hint">Это стартовые значения из ТЗ, а не константы. После изменения вся аналитика пересчитывается из исходных ответов.</p></header>
      <Section title="Анализ и подбор">
        <table className="tbl compact settings"><tbody>
          {FIELDS.map(([k, label, hint, step]) => (
            <tr key={k}><td>{label}<div className="hint">{hint}</div></td><td>{num([k], step ?? 1)}</td><td className="muted small">по умолч. {String(defaults[k])}</td></tr>
          ))}
        </tbody></table>
      </Section>
      <div className="grid-2">
        <Section title="Распределение карточек" hint={`Сумма ${dSum.toFixed(2)} (нормализуется автоматически).`}>
          <table className="tbl compact"><tbody>
            <tr><td>Перспективные интересы</td><td>{num(['distribution', 'promising'], 0.05)}</td></tr>
            <tr><td>Мало изученное</td><td>{num(['distribution', 'underexplored'], 0.05)}</td></tr>
            <tr><td>Проверка гипотез</td><td>{num(['distribution', 'validation'], 0.05)}</td></tr>
          </tbody></table>
        </Section>
        <Section title="Веса рекомендаций" hint={`Сумма ${wSum.toFixed(2)}${Math.abs(wSum - 1) > 0.001 ? ', рекомендуется 1.00' : ''}.`}>
          <table className="tbl compact"><tbody>
            <tr><td>Прогноз симпатии<div className="hint">Предсказание модели для карточки.</div></td><td>
              <input type="number" step={0.05} className="w-num" value={+(s.weights.category + s.weights.tag + s.weights.combination).toFixed(2)}
                onChange={(e) => setS({ ...s, weights: { ...s.weights, category: Number(e.target.value), tag: 0, combination: 0 } })} />
            </td></tr>
            {([['gift', 'Уместность как подарка'], ['occasion', 'Повод'], ['budget', 'Бюджет']] as const).map(([k, l]) => (
              <tr key={k}><td>{l}</td><td>{num(['weights', k], 0.05)}</td></tr>
            ))}
          </tbody></table>
        </Section>
      </div>
      <Section title="Модель предпочтений" hint="Сила «притяжения к нулю» для каждой группы признаков, в условных наблюдениях. Больше — осторожнее выводы: эффекту нужно больше подтверждений.">
        <table className="tbl compact"><tbody>
          {([['tag', 'Признаки'], ['category', 'Категории'], ['type', 'Формат'], ['family', 'Похожие предметы']] as const).map(([k, l]) => (
            <tr key={k}><td>{l}</td><td>{num(['ridge', k], 0.5)}</td><td className="muted small">по умолч. {defaults.ridge[k]}</td></tr>
          ))}
        </tbody></table>
      </Section>
      <div className="row">
        <button className="btn primary" onClick={() => save(s)}>Сохранить</button>
        <button className="btn" onClick={() => { if (confirm('Вернуть все значения по умолчанию?')) save(defaults); }}>Сбросить к умолчаниям</button>
        <span>{msg}</span>
      </div>
      {!defaults && <Empty>…</Empty>}
    </>
  );
}
