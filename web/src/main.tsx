import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './styles.css';
import { Enter } from './recipient/Enter';
import { Discover } from './recipient/Discover';
import { AdminApp } from './admin/AdminApp';
import { Ambient } from './icons';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Ambient />
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Discover />} />
        <Route path="/r/:token" element={<Enter />} />
        <Route path="/discover" element={<Navigate to="/" replace />} />
        <Route path="/fovaepannel/*" element={<AdminApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
