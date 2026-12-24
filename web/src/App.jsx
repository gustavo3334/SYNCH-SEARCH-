import React, { useEffect, useState } from 'react';
import { Search, Globe, ListChecks, KanbanSquare, Gauge, Settings as SettingsIcon, BarChart3, Bell, CalendarDays, Shield, LogOut, Building2 } from 'lucide-react';
import { StoreProvider, useStore, useHashRoute } from './store.jsx';
import { api } from './api.js';
import { initials } from './format.js';
import Prospect from './pages/Prospect.jsx';
import Queue from './pages/Queue.jsx';
import Pipeline from './pages/Pipeline.jsx';
import Model from './pages/Model.jsx';
import Settings from './pages/Settings.jsx';
import Results from './pages/Results.jsx';
import Alerts from './pages/Alerts.jsx';
import Agenda from './pages/Agenda.jsx';
import Admin from './pages/Admin.jsx';
import SiteModels from './pages/SiteModels.jsx';
import Login, { ChangePassword } from './pages/Login.jsx';
import BrandMark from './components/BrandMark.jsx';

// Agrupado pela intenção de quem usa: o que fazer hoje, onde vender, o que aprender.
const NAV = [
  { group: null, items: [
    { id: 'fila', label: 'Fila de hoje', icon: ListChecks, badge: 'queue' },
    { id: 'agenda', label: 'Agenda', icon: CalendarDays },
    { id: 'alertas', label: 'Alertas', icon: Bell, badge: 'alerts' },
  ] },
  { group: 'Vender', items: [
    { id: 'prospectar', label: 'Prospectar', icon: Search },
    { id: 'pipeline', label: 'Pipeline', icon: KanbanSquare },
    { id: 'modelos', label: 'Modelos de site', icon: Globe },
  ] },
  { group: 'Entender', items: [
    { id: 'resultados', label: 'Resultados', icon: BarChart3 },
    { id: 'pontuacao', label: 'Como pontuamos', icon: Gauge },
  ] },
];
const FOOT_NAV = [
  { id: 'configuracoes', label: 'Configurações', icon: SettingsIcon },
  { id: 'admin', label: 'Administração', icon: Shield, admin: true },
];

function NavLink({ n, route, badge }) {
  return (
    <a href={`#/${n.id}`} className="nav-item" aria-current={route === n.id ? 'page' : undefined}>
      <n.icon size={16} strokeWidth={1.75} />
      {n.label}
      {badge > 0 && <span className="nav-badge num">{badge}</span>}
    </a>
  );
}

function Sidebar({ route, queueCount }) {
  const { meta, wa, me, isAdmin, logout, switchAccount, brand } = useStore();
  const badges = { queue: queueCount, alerts: meta?.alerts || 0 };
  const waLabel = wa?.status === 'open' ? 'WhatsApp conectado' : wa?.status === 'qr' ? 'Aguardando QR code' : wa?.status === 'connecting' ? 'Conectando WhatsApp' : 'WhatsApp desligado';
  const aiLabel = !wa?.aiReady ? 'IA sem chave' : wa?.answerAll ? 'IA atende todos' : wa?.aiActive ? `IA em ${wa.aiActive} ${wa.aiActive === 1 ? 'conversa' : 'conversas'}` : 'IA pronta';
  return (
    <aside className="sidebar">
      <BrandMark brand={brand} href="#/fila" />
      <nav aria-label="Principal" className="nav">
        {NAV.map((g) => (
          <div className="nav-group" key={g.group || 'hoje'}>
            {g.group && <div className="nav-label">{g.group}</div>}
            {g.items.map((n) => <NavLink key={n.id} n={n} route={route} badge={badges[n.badge]} />)}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        {FOOT_NAV.filter((n) => !n.admin || isAdmin).map((n) => <NavLink key={n.id} n={n} route={route} />)}
        <a className="source-status" href="#/configuracoes" title="Situação das conexões">
          <span className="status-line"><span className={`dot ${wa?.status === 'open' ? 'on' : ''}`} />{waLabel}<small>{aiLabel}</small></span>
          <span className="status-line"><span className={`dot ${meta?.rfb?.total ? 'on' : ''}`} />{meta?.rfb?.running ? 'Importando base CNPJ' : meta?.rfb?.total ? 'Base CNPJ' : 'Base CNPJ não importada'}</span>
          {meta?.cloud?.enabled && <span className="status-line" title={meta.cloud.lastError || ''}><span className={`dot ${meta.cloud.lastError ? '' : 'on'}`} />{meta.cloud.lastError ? 'Nuvem com erro' : 'Dados salvos na nuvem'}<small>{meta.cloud.lastSaveAt ? `último envio ${new Date(meta.cloud.lastSaveAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'aguardando o primeiro envio'}</small></span>}
        </a>
        <div className="me-block">
          {isAdmin && me?.accounts?.length > 1 ? (
            <label className="account-pick" title="Conta que você está vendo">
              <Building2 size={14} strokeWidth={1.75} />
              <span className="sr-only">Conta</span>
              <select value={me?.account?.id || ''} onChange={(e) => switchAccount(Number(e.target.value))}>
                {me.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          ) : me?.account && <div className="account-pick static"><Building2 size={14} strokeWidth={1.75} /><span>{me.account.name}</span></div>}
          <div className="user-chip">
            <a className="user-link" href="#/configuracoes" title="Mudar seu nome" onClick={() => setTimeout(() => document.getElementById('perfil')?.scrollIntoView({ block: 'start' }), 300)}>
            <span className="avatar">{initials(me?.user?.name || '?')}</span>
            <span className="who">{me?.user?.name}<small>{isAdmin ? 'Administrador' : 'Vendedor'}</small></span>
            </a>
            <button className="btn ghost sm icon" onClick={logout} title="Sair" aria-label="Sair"><LogOut size={15} strokeWidth={1.75} /></button>
          </div>
        </div>
      </div>
    </aside>
  );
}

function Shell() {
  const route = useHashRoute();
  const { seller, isAdmin, me } = useStore();
  const [queueCount, setQueueCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/api/queue').then((q) => alive && setQueueCount(q.followUps.length + q.fresh.length)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    window.addEventListener('synch:queue', load);
    return () => { alive = false; clearInterval(t); window.removeEventListener('synch:queue', load); };
  }, [seller, me?.account?.id]);

  const Page = { prospectar: Prospect, modelos: SiteModels, fila: Queue, pipeline: Pipeline, agenda: Agenda, alertas: Alerts, resultados: Results, pontuacao: Model, configuracoes: Settings, admin: isAdmin ? Admin : Queue }[route] || Queue;
  return (
    <div className="app">
      <Sidebar route={route} queueCount={queueCount} />
      <main className="main"><Page /></main>
    </div>
  );
}

function Gate() {
  const { auth } = useStore();
  if (auth.status === 'loading') return <div className="login-wrap"><div className="spinner" /></div>;
  if (auth.status === 'out') return <Login />;
  if (auth.status === 'must-change') return <ChangePassword />;
  return <Shell />;
}

export default function App() {
  return <StoreProvider><Gate /></StoreProvider>;
}
