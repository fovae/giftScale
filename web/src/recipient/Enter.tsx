import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Icon } from '../icons';

/** Exchanges the secret link for an httpOnly cookie, then drops the token from the URL. */
export function Enter() {
  const { token } = useParams();
  const nav = useNavigate();
  const [error, setError] = useState('');
  useEffect(() => {
    api.post('/r/enter', { token })
      .then(() => nav('/discover', { replace: true }))
      .catch((e) => setError(e.message));
  }, [token, nav]);
  return (
    <main className="center-screen">
      <div className="notice-card">
        {error ? <><div className="big-emoji"><Icon name="lock" /></div><h1>Ссылка не работает</h1><p className="muted">{error}. Попросите прислать новую.</p></>
          : <><div className="big-emoji"><Icon name="gift" /></div><p className="muted">Открываем…</p></>}
      </div>
    </main>
  );
}
