import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../icons';
import { api, ApiError } from '../api';
import type { Analysis, Taxonomy } from './types';
import { Overview, Categories, Attributes, Patterns, Dislikes, Wishlist } from './analytics';
import { Recommendations } from './Recommendations';
import { Portrait } from './Portrait';
import { RawData } from './RawData';
import { CardsManager, TaxonomyManager, Profiles, SettingsPage } from './manage';

interface Recipient { id: number; name: string; answered: number; last_active: string | null; consent_at: string | null; budget_min: number | null; budget_max: number | null }
interface Ctx {
  recipients: Recipient[]; rid: number | null; setRid: (id: number) => void;
  analysis: Analysis | null; taxonomy: Taxonomy | null; reasons: Record<string, string>;
  reload: () => Promise<void>; reloadRecipients: () => Promise<void>;
}
const AdminCtx = createContext<Ctx>(null!);
export const useAdmin = () => useContext(AdminCtx);

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => {
    api.get('/admin/me').then(() => setAuthed(true)).catch(() => setAuthed(false));
  }, []);
  if (authed === null) return <div className="center-screen muted">Загрузка…</div>;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  return <Shell onLogout={() => setAuthed(false)} />;
}

function Login({ onDone }: { onDone: () => void }) {
  const [username, setU] = useState('owner');
  const [password, setP] = useState('');
  const [err, setErr] = useState('');
  return (
    <main className="center-screen">
      <form className="notice-card login" onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        try { await api.post('/admin/login', { username, password }); onDone(); } catch (x) { setErr((x as Error).message); }
      }}>
        <div className="big-emoji"><Icon name="lock" /></div>
        <h1>Вход для владельца</h1>
        <p className="muted small" style={{ textAlign: 'center' }}>Аналитика, портрет и рекомендации</p>
        <label>Логин<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" /></label>
        <label>Пароль<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" autoFocus /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary wide">Войти</button>
      </form>
    </main>
  );
}

const NAV: [string, string, IconName][] = [
  ['', 'Обзор', 'grid'], ['portrait', 'Портрет', 'portrait'], ['categories', 'Категории', 'layers'], ['attributes', 'Признаки', 'tag'],
  ['patterns', 'Закономерности', 'sparkles'], ['dislikes', 'Антипатии', 'thumbsDown'], ['wishlist', 'Вишлист', 'heart'],
  ['recommendations', 'Рекомендации', 'gift'], ['raw', 'Сырые данные', 'table'],
];
const MANAGE: [string, string, IconName][] = [['profiles', 'Профили и ссылки', 'users'], ['cards', 'Карточки', 'cards'], ['taxonomy', 'Категории и теги', 'wand'], ['settings', 'Настройки', 'sliders']];
/** Icon tiles run along the gradient, top to bottom (mellow's grouped-list tints). */
const tint = (i: number, n: number) => `tint-${Math.min(6, 1 + Math.round((i / Math.max(1, n - 1)) * 5))}`;

function Shell({ onLogout }: { onLogout: () => void }) {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [rid, setRidState] = useState<number | null>(() => Number(localStorage.getItem('gs_rid')) || null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [error, setError] = useState('');
  const nav = useNavigate();
  const location = useLocation();

  const handle = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onLogout();
    else setError((e as Error).message);
  }, [onLogout]);

  const reloadRecipients = useCallback(async () => {
    try {
      const rs = await api.get<Recipient[]>('/admin/recipients');
      setRecipients(rs);
      setRidState((cur) => (cur && rs.some((r) => r.id === cur) ? cur : rs[0]?.id ?? null));
    } catch (e) { handle(e); }
  }, [handle]);

  const reload = useCallback(async () => {
    try {
      setTaxonomy(await api.get<Taxonomy>('/admin/taxonomy'));
      if (rid) setAnalysis(await api.get<Analysis>(`/admin/analysis/${rid}`));
      else setAnalysis(null);
    } catch (e) { handle(e); }
  }, [rid, handle]);

  useEffect(() => { reloadRecipients(); }, [reloadRecipients]);
  useEffect(() => { reload(); }, [reload]);

  const setRid = (id: number) => { localStorage.setItem('gs_rid', String(id)); setRidState(id); };
  const reasons = Object.fromEntries((taxonomy?.reasons ?? []).map((r) => [r.code, r.label]));

  return (
    <AdminCtx.Provider value={{ recipients, rid, setRid, analysis, taxonomy, reasons, reload, reloadRecipients }}>
      <div className="admin">
        <aside className="sidebar"><div className="sidebar-panel">
          <div className="brand"><span className="brand-mark"><Icon name="gift" /></span><span className="gradient-text">giftScale</span></div>
          <label className="rsel">
            <span>Профиль</span>
            <select value={rid ?? ''} onChange={(e) => setRid(Number(e.target.value))}>
              {recipients.length === 0 && <option value="">нет профилей</option>}
              {recipients.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.answered}</option>)}
            </select>
          </label>
          <nav>
            <div className="nav-group">Анализ</div>
            {NAV.map(([p, l, i], k) => <NavLink key={p} to={`/fovaepannel/${p}`} end={p === ''}><span className={`nav-i ${tint(k, NAV.length)}`}><Icon name={i} /></span>{l}</NavLink>)}
            <div className="nav-group">Управление</div>
            {MANAGE.map(([p, l, i]) => <NavLink key={p} to={`/fovaepannel/${p}`}><span className="nav-i tint-gray"><Icon name={i} /></span>{l}</NavLink>)}
          </nav>
          <div className="sidebar-foot">
            <button className="link-btn" onClick={reload}><Icon name="refresh" />Пересчитать</button>
            <button className="link-btn" onClick={async () => { await api.post('/admin/logout'); onLogout(); nav('/fovaepannel'); }}><Icon name="logout" />Выйти</button>
          </div>
        </div></aside>
        <main className="admin-main">
          {error && <div className="error-banner" onClick={() => setError('')}>{error} <Icon name="x" size={16} /></div>}
          <div className="page" key={location.pathname}>
          <Routes>
            <Route index element={<NeedsData><Overview /></NeedsData>} />
            <Route path="portrait" element={<NeedsData><Portrait /></NeedsData>} />
            <Route path="categories" element={<NeedsData><Categories /></NeedsData>} />
            <Route path="attributes" element={<NeedsData><Attributes /></NeedsData>} />
            <Route path="patterns" element={<NeedsData><Patterns /></NeedsData>} />
            <Route path="dislikes" element={<NeedsData><Dislikes /></NeedsData>} />
            <Route path="wishlist" element={<NeedsData><Wishlist /></NeedsData>} />
            <Route path="recommendations" element={<NeedsData><Recommendations /></NeedsData>} />
            <Route path="raw" element={<NeedsData><RawData /></NeedsData>} />
            <Route path="profiles" element={<Profiles />} />
            <Route path="cards" element={<CardsManager />} />
            <Route path="taxonomy" element={<TaxonomyManager />} />
            <Route path="settings" element={<SettingsPage />} />
          </Routes>
          </div>
        </main>
      </div>
    </AdminCtx.Provider>
  );
}

function NeedsData({ children }: { children: React.ReactNode }) {
  const { rid, analysis } = useAdmin();
  if (!rid) return <div className="panel"><h2>Нет профилей</h2><p>Создайте профиль получателя в разделе <NavLink to="/fovaepannel/profiles">«Профили и ссылки»</NavLink> и отправьте ссылку.</p></div>;
  if (!analysis) return <div className="empty">Считаем…</div>;
  return <>{children}</>;
}
