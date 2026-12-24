import React, { useEffect, useState } from 'react';
import { LogIn, KeyRound, Mail, UserPlus } from 'lucide-react';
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

function Forgot({ onBack }) {
  const [f, setF] = useState({ login: '', code: '', next: '', again: '' });
  const [step, setStep] = useState('ask'); // ask | code | done
  const [state, setState] = useState({ busy: false, error: '', info: '' });
  const ask = async (e) => {
    e?.preventDefault();
    setState({ busy: true, error: '', info: '' });
    try { const r = await api.post('/api/auth/forgot', { login: f.login }); setStep('code'); setState({ busy: false, error: '', info: r.message }); }
    catch (err) { setState({ busy: false, error: err.message, info: '' }); }
  };
  const reset = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return setState({ busy: false, error: 'As duas senhas novas não são iguais.', info: '' });
    setState({ busy: true, error: '', info: '' });
    try { await api.post('/api/auth/reset', { login: f.login, code: f.code, next: f.next }); setStep('done'); setState({ busy: false, error: '', info: '' }); }
    catch (err) { setState({ busy: false, error: err.message, info: '' }); }
  };
  if (step === 'done') return (
    <Frame title="Senha trocada" sub="Pronto. Entre com o seu usuário e a senha nova.">
      <div className="login-form"><button className="btn primary" onClick={onBack}><LogIn size={15} strokeWidth={1.75} />Ir para o login</button></div>
    </Frame>
  );
  return (
    <Frame title="Esqueci minha senha" sub={step === 'ask' ? 'Mandamos um código de 6 dígitos para o e-mail cadastrado no seu login.' : state.info}>
      {step === 'ask' ? (
        <form onSubmit={ask} className="login-form">
          <label className="field"><span>Usuário ou e-mail</span>
            <input className="input" autoComplete="username" autoFocus value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required />
          </label>
          {state.error && <p className="inline-err" role="alert">{state.error}</p>}
          <button className="btn primary" disabled={state.busy}><Mail size={15} strokeWidth={1.75} />{state.busy ? 'Enviando…' : 'Enviar código'}</button>
          <button type="button" className="btn ghost" onClick={onBack}>Voltar</button>
        </form>
      ) : (
        <form onSubmit={reset} className="login-form">
          <label className="field"><span>Código do e-mail</span>
            <input className="input num" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus placeholder="000000" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
          </label>
          <label className="field"><span>Senha nova</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required />
          </label>
          <label className="field"><span>Repita a senha nova</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} required />
          </label>
          {state.error && <p className="inline-err" role="alert">{state.error}</p>}
          <button className="btn primary" disabled={state.busy}><KeyRound size={15} strokeWidth={1.75} />{state.busy ? 'Salvando…' : 'Trocar a senha'}</button>
          <button type="button" className="btn ghost" disabled={state.busy} onClick={ask}>Mandar outro código</button>
        </form>
      )}
    </Frame>
  );
}

function SignUp({ onBack }) {
  const { loadMe } = useStore();
  const [f, setF] = useState({ name: '', company: '', email: '', password: '' });
  const [show, setShow] = useState(false);
  const [state, setState] = useState({ busy: false, error: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '' });
    try { await api.post('/api/auth/signup', f); window.location.hash = '#/prospectar'; await loadMe(); }
    catch (err) { setState({ busy: false, error: err.message }); }
  };
  return (
    <Frame title="Criar conta" sub="Sua agência ganha um espaço só dela, com leads e WhatsApp separados.">
      <form onSubmit={submit} className="login-form">
        <label className="field"><span>Seu nome</span>
          <input className="input" autoComplete="name" autoFocus minLength={2} maxLength={60} value={f.name} onChange={set('name')} required />
        </label>
        <label className="field"><span>Nome da agência</span>
          <input className="input" autoComplete="organization" minLength={2} maxLength={60} value={f.company} onChange={set('company')} required />
        </label>
        <label className="field"><span>E-mail</span>
          <input className="input" type="email" autoComplete="email" maxLength={120} value={f.email} onChange={set('email')} required />
        </label>
        <div className="field"><label className="field-label" htmlFor="su-pw">Senha</label>
          <div className="pw-box">
            <input id="su-pw" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={8} aria-describedby="su-hint" value={f.password} onChange={set('password')} required />
            <button type="button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Ocultar' : 'Mostrar'}</button>
          </div>
          <small id="su-hint" className="faint">Pelo menos 8 caracteres, com letras e números.</small>
        </div>
        {state.error && <p className="inline-err" role="alert">{state.error}</p>}
        <button className="btn primary" disabled={state.busy}><UserPlus size={15} strokeWidth={1.75} />{state.busy ? 'Criando…' : 'Criar conta'}</button>
        <button type="button" className="btn ghost" onClick={onBack}>Já tenho conta</button>
      </form>
    </Frame>
  );
}

export default function Login() {
  const { loadMe } = useStore();
  const [view, setView] = useState('login'); // login | forgot | signup
  const [canSignUp, setCanSignUp] = useState(false);
  // No link de um cliente (?c=…) não aparece: ali só entra quem já é daquela conta.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('c')) return;
    api.get('/api/auth/options').then((o) => setCanSignUp(o.signup)).catch(() => {});
  }, []);
  const [form, setForm] = useState({ username: '', password: '' });
  const [state, setState] = useState({ busy: false, error: '' });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '' });
    try { await api.post('/api/auth/login', form); await loadMe(); }
    catch (err) { setState({ busy: false, error: err.message }); }
  };
  if (view === 'forgot') return <Forgot onBack={() => setView('login')} />;
  if (view === 'signup') return <SignUp onBack={() => setView('login')} />;
  return (
    <Frame title="Entrar" sub="Use seu usuário ou o e-mail do seu cadastro.">
      <form onSubmit={submit} className="login-form">
        <label className="field"><span>Usuário ou e-mail</span>
          <input className="input" autoComplete="username" autoFocus value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        </label>
        <label className="field"><span>Senha</span>
          <input className="input" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </label>
        {state.error && <p className="inline-err" role="alert">{state.error}</p>}
        <button className="btn primary" disabled={state.busy}><LogIn size={15} strokeWidth={1.75} />{state.busy ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="btn ghost" onClick={() => setView('forgot')}>Esqueci minha senha</button>
        {canSignUp && <div className="login-new"><span className="muted">Ainda não tem conta?</span><button type="button" className="btn" onClick={() => setView('signup')}><UserPlus size={15} strokeWidth={1.75} />Criar conta</button></div>}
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
