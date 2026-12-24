import React, { useEffect, useState } from 'react';
import { UserPlus, KeyRound, Mail, Power, ArrowRightLeft, Plus, Smartphone, Copy, Palette } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { fmtInt, initials, relTime } from '../format.js';
import BrandMark from '../components/BrandMark.jsx';

const phoneOf = (jid) => {
  const d = (jid || '').split('@')[0].split(':')[0];
  return d.length >= 12 ? `(${d.slice(2, 4)}) ${d.slice(4, -4)}-${d.slice(-4)}` : d;
};
const WA = { open: 'WhatsApp conectado', qr: 'Aguardando QR code', connecting: 'Conectando…', off: 'WhatsApp desligado' };

export default function Admin() {
  const { toast, switchAccount, me, loadMe } = useStore();
  const [data, setData] = useState(null);
  const [newAcc, setNewAcc] = useState('');
  const [platform, setPlatform] = useState('');
  useEffect(() => { if (data?.platformName) setPlatform(data.platformName); }, [data?.platformName]);
  const [nu, setNu] = useState({ username: '', name: '', password: '', role: 'vendedor', accountId: '' });
  const load = () => api.get('/api/admin/overview').then(setData).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []);

  const run = async (fn, msg) => { try { await fn(); if (msg) toast(msg); load(); loadMe(); } catch (e) { toast(e.message); } };
  const resetPassword = (u) => {
    const pw = window.prompt(`Senha provisória para ${u.name} (8+ caracteres, letras e números). A pessoa troca no próximo login.`);
    if (pw) run(() => api.patch(`/api/admin/users/${u.id}`, { password: pw }), 'Senha redefinida. Passe a senha provisória para a pessoa.');
  };
  const editEmail = (u) => { const v = window.prompt(`E-mail de ${u.name} (recebe o código para trocar a senha). Deixe vazio para remover.`, u.email || ''); if (v !== null) run(() => api.patch(`/api/admin/users/${u.id}`, { email: v.trim() }), v.trim() ? 'E-mail salvo.' : 'E-mail removido.'); };
  const editSlug = (a) => { const v = window.prompt('Endereço do cliente (aparece no link de login)', a.slug || ''); if (v) run(() => api.patch(`/api/admin/accounts/${a.id}`, { slug: v.trim().toLowerCase() }), 'Endereço atualizado. O link antigo deixa de funcionar.'); };
  const editBrand = async (a) => { if (me?.account?.id !== a.id) await switchAccount(a.id); window.location.hash = '#/configuracoes'; };
  const loginUrl = (a) => `${window.location.origin}/?c=${a.slug}`;
  const rename = (a) => { const n = window.prompt('Novo nome do cliente (aparece no menu, nas mensagens e nas propostas)', a.name); if (n) run(() => api.patch(`/api/admin/accounts/${a.id}`, { name: n }), 'Conta renomeada.'); };
  const addUser = (e) => {
    e.preventDefault();
    run(async () => { await api.post('/api/admin/users', { ...nu, accountId: Number(nu.accountId) || null }); setNu({ username: '', name: '', password: '', role: 'vendedor', accountId: '' }); }, 'Login criado. A pessoa troca a senha no primeiro acesso.');
  };

  return (
    <>
      <div className="page-head"><h1>Administração</h1><span className="sub">Contas, logins e números de WhatsApp. Cada conta tem leads, configurações e WhatsApp separados.</span></div>
      <div className="page-body">
        <div className="settings">
          {!data ? <div className="empty"><div className="spinner" /></div> : (
            <>
              <div className="acc-grid">
                {data.accounts.map((a) => (
                  <section className={`card-box acc${me?.account?.id === a.id ? ' current' : ''}`} key={a.id}>
                    <header>
                      <div className="acc-brand" data-theme={a.brand.theme} style={{ '--accent': a.brand.accent, '--on-accent': a.brand.onAccent }}><BrandMark brand={a.brand} /></div>
                      {!a.active && <span className="chip">Conta desativada</span>}
                      <p className="acc-wa"><span className={`dot ${a.whatsapp.status === 'open' ? 'on' : ''}`} />{WA[a.whatsapp.status] || a.whatsapp.status}{a.whatsapp.me ? ` · ${phoneOf(a.whatsapp.me)}` : ''}</p>
                    </header>
                    <div className="content">
                      <div className="acc-link">
                        <code title={loginUrl(a)}>/?c={a.slug}</code>
                        <button className="btn ghost sm icon" title="Copiar link de login" aria-label="Copiar link de login" onClick={() => { navigator.clipboard?.writeText(loginUrl(a)); toast('Link de login copiado.'); }}><Copy size={13} strokeWidth={1.75} /></button>
                        <button className="btn ghost sm" onClick={() => editSlug(a)}>Mudar endereço</button>
                      </div>
                      <div className="acc-stats"><span><b className="num">{fmtInt(a.leads)}</b> leads</span><span><b className="num">{fmtInt(a.won)}</b> ganhos</span><span><b className="num">{fmtInt(a.contactedToday)}</b> abordagens hoje</span></div>
                      {a.users.map((u) => (
                        <div className="seller-row user-row" key={u.id}>
                          <span className="avatar">{initials(u.name)}</span>
                          <span>{u.name} <span className="faint">@{u.username}{!u.active ? ' · desativado' : ''}{u.mustChange ? ' · senha provisória' : ''}</span><br /><small className="faint">{u.email || 'sem e-mail'} · {u.lastLoginAt ? `último acesso ${relTime(u.lastLoginAt)}` : 'nunca entrou'}</small></span>
                          <button className="btn ghost sm icon" title="E-mail para recuperar a senha" onClick={() => editEmail(u)}><Mail size={14} strokeWidth={1.75} /></button>
                          <button className="btn ghost sm icon" title="Redefinir senha" onClick={() => resetPassword(u)}><KeyRound size={14} strokeWidth={1.75} /></button>
                          <button className="btn ghost sm icon" title={u.active ? 'Desativar login' : 'Reativar login'} onClick={() => run(() => api.patch(`/api/admin/users/${u.id}`, { active: !u.active }), u.active ? 'Login desativado.' : 'Login reativado.')}><Power size={14} strokeWidth={1.75} /></button>
                        </div>
                      ))}
                      {!a.users.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Nenhum vendedor nesta conta.</p>}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button className="btn sm" onClick={() => switchAccount(a.id)} disabled={me?.account?.id === a.id}><ArrowRightLeft size={14} strokeWidth={1.75} />{me?.account?.id === a.id ? 'Você está nesta conta' : 'Entrar nesta conta'}</button>
                        <button className="btn sm ghost" onClick={() => editBrand(a)}><Palette size={14} strokeWidth={1.75} />Identidade visual</button>
                        <button className="btn sm ghost" onClick={() => rename(a)}>Renomear</button>
                        {a.whatsapp.status === 'open' && <button className="btn sm ghost" onClick={() => { if (window.confirm(`Desconectar o WhatsApp da ${a.name}?`)) run(() => api.post(`/api/admin/accounts/${a.id}/whatsapp/disconnect`, { logout: true }), 'WhatsApp desconectado.'); }}><Smartphone size={14} strokeWidth={1.75} />Desconectar</button>}
                        <button className="btn sm ghost" onClick={() => run(() => api.patch(`/api/admin/accounts/${a.id}`, { active: !a.active }), a.active ? 'Conta desativada: os vendedores dela não entram mais.' : 'Conta reativada.')}>{a.active ? 'Desativar' : 'Reativar'}</button>
                      </div>
                    </div>
                  </section>
                ))}
              </div>
              <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Para conectar o WhatsApp de uma conta: clique em <b>Entrar nesta conta</b>, vá em Configurações → WhatsApp e IA e leia o QR code com o celular daquele número. O vendedor da conta também pode fazer isso pelo login dele.</p>

              <section className="card-box">
                <header><h2>Nome da plataforma</h2><p>Aparece embaixo do logo de todos os clientes ("by …") e na tela de login. É a sua marca como dona da plataforma.</p></header>
                <div className="content">
                  <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); run(() => api.put('/api/admin/platform', { name: platform }), 'Nome da plataforma salvo.'); }}>
                    <input className="input" value={platform} maxLength={40} onChange={(e) => setPlatform(e.target.value)} aria-label="Nome da plataforma" />
                    <button className="btn" disabled={!platform.trim() || platform === data.platformName}>Salvar</button>
                  </form>
                </div>
              </section>

              <section className="card-box">
                <header><h2>Criar conta pela tela de login</h2><p>Quem se cadastra ganha uma conta própria e vazia, sem acesso às outras. As contas novas aparecem aqui em cima e você pode desativar qualquer uma. As chaves do Google e da IA são as mesmas para todas.</p></header>
                <div className="content"><div><button className="btn" onClick={() => run(() => api.put('/api/admin/platform', { signupOpen: !data.signupOpen }), data.signupOpen ? 'Cadastro fechado. O botão sumiu da tela de login.' : 'Cadastro aberto.')}>{data.signupOpen ? 'Fechar cadastro' : 'Abrir cadastro'}</button> <span className="muted">{data.signupOpen ? 'Aberto: qualquer pessoa com o link pode criar conta.' : 'Fechado: só você cria contas.'}</span></div></div>
              </section>

              <section className="card-box">
                <header><h2>Novo login</h2><p>Vendedor entra só na conta escolhida. Admin vê e configura todas.</p></header>
                <div className="content">
                  <form className="grid4" onSubmit={addUser}>
                    <label className="field"><span>Usuário</span><input className="input" required pattern="[a-z0-9._\-]{3,30}" title="3 a 30 letras minúsculas, números, ponto, hífen" value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value.toLowerCase() })} placeholder="ex.: joana" /></label>
                    <label className="field"><span>Nome</span><input className="input" required value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} placeholder="Joana Lima" /></label>
                    <label className="field"><span>Senha provisória</span><input className="input" required minLength={8} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} placeholder="8+ letras e números" /></label>
                    <label className="field"><span>Papel e conta</span>
                      <select className="select" value={nu.role === 'admin' ? 'admin' : nu.accountId} onChange={(e) => setNu(e.target.value === 'admin' ? { ...nu, role: 'admin', accountId: '' } : { ...nu, role: 'vendedor', accountId: e.target.value })} required>
                        <option value="">Escolha…</option>
                        {data.accounts.map((a) => <option key={a.id} value={a.id}>Vendedor · {a.name}</option>)}
                        <option value="admin">Administrador (todas as contas)</option>
                      </select>
                    </label>
                    <div><button className="btn primary"><UserPlus size={15} strokeWidth={1.75} />Criar login</button></div>
                  </form>
                </div>
              </section>

              <section className="card-box">
                <header><h2>Administradores</h2></header>
                <div className="content">
                  {data.admins.map((u) => (
                    <div className="seller-row user-row" key={u.id}>
                      <span className="avatar">{initials(u.name)}</span>
                      <span>{u.name} <span className="faint">@{u.username}{u.id === me?.user?.id ? ' · você' : ''}</span><br /><small className="faint">{u.email || 'sem e-mail'}</small></span>
                      <button className="btn ghost sm icon" title="E-mail para recuperar a senha" onClick={() => editEmail(u)}><Mail size={14} strokeWidth={1.75} /></button>
                      <button className="btn ghost sm icon" title="Redefinir senha" onClick={() => resetPassword(u)}><KeyRound size={14} strokeWidth={1.75} /></button>
                      {u.id !== me?.user?.id && <button className="btn ghost sm icon" title={u.active ? 'Desativar' : 'Reativar'} onClick={() => run(() => api.patch(`/api/admin/users/${u.id}`, { active: !u.active }))}><Power size={14} strokeWidth={1.75} /></button>}
                    </div>
                  ))}
                  <form style={{ display: 'flex', gap: 8, marginTop: 6 }} onSubmit={(e) => { e.preventDefault(); run(async () => { await api.post('/api/admin/accounts', { name: newAcc }); setNewAcc(''); }, 'Conta criada.'); }}>
                    <input className="input" placeholder="Nome da nova conta" value={newAcc} onChange={(e) => setNewAcc(e.target.value)} required aria-label="Nome da nova conta" />
                    <button className="btn"><Plus size={15} strokeWidth={1.75} />Nova conta</button>
                  </form>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </>
  );
}
