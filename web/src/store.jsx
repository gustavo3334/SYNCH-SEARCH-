import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { applyBrand } from './format.js';

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [meta, setMeta] = useState(null);
  // Sessão: 'loading' | 'out' (tela de login) | 'must-change' (trocar senha) | 'in'
  const [auth, setAuth] = useState({ status: 'loading', me: null });
  const [toasts, setToasts] = useState([]);
  const tid = useRef(0);

  // Marca do cliente: vale já na tela de login. ?c=<endereço> na URL escolhe o cliente;
  // sem isso, usa o último cliente deste navegador ou a conta da sessão.
  const [brand, setBrand] = useState(null);
  const loadBrand = useCallback(async () => {
    let slug = new URLSearchParams(window.location.search).get('c');
    try { slug = slug || localStorage.getItem('synch.brand'); } catch { /* sem armazenamento */ }
    const r = await fetch(`/api/brand${slug ? `?c=${encodeURIComponent(slug)}` : ''}`).then((x) => x.json()).catch(() => null);
    if (r) { setBrand(r); applyBrand(r); }
  }, []);
  useEffect(() => { loadBrand(); }, [loadBrand]);
  const setBrandLive = useCallback((b) => { setBrand(b); applyBrand(b); }, []);

  const loadMe = useCallback(async () => {
    try {
      const me = await api.get('/api/auth/me');
      setAuth({ status: me.user.mustChange ? 'must-change' : 'in', me });
      if (me.brand) { setBrand(me.brand); applyBrand(me.brand); }
    } catch { setAuth({ status: 'out', me: null }); }
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);
  useEffect(() => {
    const out = () => setAuth((a) => (a.status === 'out' ? a : { status: 'out', me: null }));
    const must = () => setAuth((a) => ({ ...a, status: 'must-change' }));
    window.addEventListener('synch:logged-out', out);
    window.addEventListener('synch:must-change', must);
    return () => { window.removeEventListener('synch:logged-out', out); window.removeEventListener('synch:must-change', must); };
  }, []);
  const signedIn = auth.status === 'in';

  const refreshMeta = useCallback(async () => {
    try { setMeta(await api.get('/api/meta')); } catch (e) { setMeta((m) => m || { error: e.message, niches: [], statuses: [], sellers: [] }); }
  }, []);

  useEffect(() => { if (signedIn) refreshMeta(); else setMeta(null); }, [signedIn, refreshMeta, auth.me?.account?.id]);

  // Estado do WhatsApp/IA ao vivo: um único canal SSE para o app inteiro (só da conta atual).
  const [wa, setWa] = useState(null);
  useEffect(() => {
    if (!signedIn) return undefined;
    let es;
    let retry;
    let lastBeat = Date.now();
    const beat = () => { lastBeat = Date.now(); };
    const open = () => {
      es?.close();
      beat();
      es = new EventSource('/api/wa/events');
      es.addEventListener('status', (e) => { beat(); setWa(JSON.parse(e.data)); });
      es.addEventListener('message', (e) => { beat(); window.dispatchEvent(new CustomEvent('synch:wa-message', { detail: JSON.parse(e.data) })); });
      es.addEventListener('lead', (e) => { beat(); window.dispatchEvent(new CustomEvent('synch:wa-lead', { detail: JSON.parse(e.data) })); });
      es.addEventListener('ping', beat);
      es.onerror = () => { es.close(); clearTimeout(retry); retry = setTimeout(open, 3000); };
    };
    open();
    // Vigia: se o canal ficar mudo (ex.: servidor reiniciou atrás do proxy), reabre e busca o estado atual.
    const watch = setInterval(() => {
      if (Date.now() - lastBeat > 35000) open();
      api.get('/api/wa').then(setWa).catch(() => {});
    }, 10000);
    return () => { clearTimeout(retry); clearInterval(watch); es?.close(); };
  }, [signedIn, auth.me?.account?.id]);

  const toast = useCallback((text, opts = {}) => {
    const id = ++tid.current;
    setToasts((t) => [...t, { id, text, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.ms || 3600);
  }, []);

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout').catch(() => {});
    setAuth({ status: 'out', me: null });
  }, []);
  const switchAccount = useCallback(async (accountId) => {
    await api.post('/api/auth/account', { accountId });
    await loadMe();
    window.location.hash = '#/fila';
  }, [loadMe]);

  const me = auth.me;
  const seller = me?.user?.name || '';
  const isAdmin = me?.user?.role === 'admin';
  const value = useMemo(() => ({ meta, refreshMeta, seller, toast, wa, setWa, auth, me, isAdmin, loadMe, logout, switchAccount, brand, setBrandLive }),
    [meta, refreshMeta, seller, toast, wa, auth, me, isAdmin, loadMe, logout, switchAccount, brand, setBrandLive]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <span>{t.text}</span>
            {t.action && <button onClick={() => { t.action.run(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useStore = () => useContext(Ctx);

export function useHashRoute() {
  const read = () => {
    const h = window.location.hash;
    if (h.startsWith('#/')) return h.slice(2).split('?')[0] || 'fila';
    return new URLSearchParams(window.location.search).get('page') || 'fila';
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/** Fecha popovers ao clicar fora ou apertar Esc. */
export function useDismiss(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, onClose]);
  return ref;
}
