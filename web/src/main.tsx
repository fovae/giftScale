import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './styles.css';
import { Enter } from './recipient/Enter';
import { Discover } from './recipient/Discover';
import { AdminApp } from './admin/AdminApp';
import { Ambient, Icon } from './icons';

function Home() {
  return (
    <main className="center-screen">
      <div className="notice-card">
        <div className="big-emoji"><Icon name="gift" /></div>
        <h1 className="brand-title gradient-text">giftScale</h1>
        <p className="muted">Откройте личную ссылку, которую вам прислали.</p>
        <a className="link-quiet" href="/admin">Вход для владельца</a>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Ambient />
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/r/:token" element={<Enter />} />
        <Route path="/discover" element={<Discover />} />
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
