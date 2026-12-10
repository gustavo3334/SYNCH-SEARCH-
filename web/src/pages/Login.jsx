import React, { useState } from 'react';
import { LogIn, KeyRound } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import BrandMark from '../components/BrandMark.jsx';

function Frame({ title, sub, children }) {
  const { brand } = useStore();
  return (
    <div className="login-wrap">
      <div className="login-card">
        <BrandMark brand={brand} variant="login" />
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

export default function Login() {
  const { loadMe } = useStore();
  const [form, setForm] = useState({ username: '', password: '' });
  const [state, setState] = useState({ busy: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '' });
    try { await api.post('/api/auth/login', form); await loadMe(); }
    catch (err) { setState({ busy: false, error: err.message }); }
  };
  return (
    <Frame title="Entrar" sub="Use o usuário e a senha que o administrador passou para você.">
      <form onSubmit={submit} className="login-form">
        <label className="field"><span>Usuário</span>
          <input className="input" autoComplete="username" autoFocus value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        </label>
        <label className="field"><span>Senha</span>
          <input className="input" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </label>
        {state.error && <p className="inline-err" role="alert">{state.error}</p>}
        <button className="btn primary" disabled={state.busy}><LogIn size={15} strokeWidth={1.75} />{state.busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </Frame>
  );
}

export function ChangePassword() {
  const { loadMe, logout, me } = useStore();
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [state, setState] = useState({ busy: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return setState({ busy: false, error: 'As duas senhas novas não são iguais.' });
    setState({ busy: true, error: '' });
    try { await api.post('/api/auth/password', { current: f.current, next: f.next }); await loadMe(); }
    catch (err) { setState({ busy: false, error: err.message }); }
  };
  return (
    <Frame title="Crie sua senha" sub={`Olá, ${me?.user?.name || ''}! Antes de começar, troque a senha provisória por uma só sua (8+ caracteres, letras e números).`}>
      <form onSubmit={submit} className="login-form">
        <label className="field"><span>Senha atual (provisória)</span>
          <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required />
        </label>
        <label className="field"><span>Senha nova</span>
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required />
        </label>
        <label className="field"><span>Repita a senha nova</span>
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} required />
        </label>
        {state.error && <p className="inline-err" role="alert">{state.error}</p>}
        <button className="btn primary" disabled={state.busy}><KeyRound size={15} strokeWidth={1.75} />{state.busy ? 'Salvando…' : 'Salvar e entrar'}</button>
        <button type="button" className="btn ghost" onClick={logout}>Sair</button>
      </form>
    </Frame>
  );
}
