import React, { useEffect, useState } from 'react';
import { Bell, Building, WifiOff, Globe, Gauge, RefreshCw, Search, CheckCheck, ScanSearch, TrendingDown } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { relTime } from '../format.js';
import LeadPanel from '../components/LeadPanel.jsx';

const ICON = { empresas_novas: Building, site_caiu: WifiOff, dominio: Globe, site_lento: Gauge, raiox_aberto: ScanSearch, cliente_piorou: TrendingDown };

export default function Alerts() {
  const { toast, refreshMeta } = useStore();
  const [list, setList] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const load = () => api.get('/api/alerts').then((r) => setList(r.alerts)).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []);

  const seen = async (id = null) => { await api.post('/api/alerts/seen', { id }); load(); refreshMeta(); };
  const scan = async () => {
    setScanning(true);
    try {
      const r = await api.post('/api/alerts/scan');
      const n = Object.values(r.found).filter((x) => typeof x === 'number').reduce((a, b) => a + b, 0);
      toast(n ? `${n} ${n === 1 ? 'alerta novo' : 'alertas novos'}.` : 'Nada novo por enquanto.');
      load(); refreshMeta();
    } catch (e) { toast(e.message); } finally { setScanning(false); }
  };
  const searchNew = (a) => {
    sessionStorage.setItem('synch.preset', JSON.stringify({ city: a.data.city, niches: a.data.niches.slice(0, 8) }));
    seen(a.id);
    window.location.hash = '#/prospectar';
    window.dispatchEvent(new Event('synch:preset'));
  };

  return (
    <>
      <div className="page-head">
        <h1>Alertas</h1>
        <span className="sub">Momentos de compra e de cuidado: empresa que acabou de abrir, lead que abriu o Raio-X, site que caiu, domínio vencendo, cliente que piorou.</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn ghost" onClick={() => seen(null)}><CheckCheck size={15} strokeWidth={1.75} />Marcar todos como vistos</button>
          <button className="btn" onClick={scan} disabled={scanning}><RefreshCw size={15} strokeWidth={1.75} className={scanning ? 'spin' : ''} />{scanning ? 'Verificando… (pode levar minutos)' : 'Verificar agora'}</button>
        </div>
      </div>
      <div className="page-body">
        <div className="queue">
          {!list ? <div className="empty"><div className="spinner" /></div> : !list.length ? (
            <div className="empty"><div className="inner"><Bell size={22} strokeWidth={1.5} /><p>Nenhum alerta ainda. A verificação roda sozinha todo dia de manhã, nas cidades e segmentos que você já prospectou.</p></div></div>
          ) : (
            <div className="q-list">
              {list.map((a) => {
                const Icon = ICON[a.kind] || Bell;
                return (
                  <div className={`alert-row${a.seen ? ' seen' : ''}`} key={a.id}>
                    <Icon size={18} strokeWidth={1.75} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <b>{a.title}</b>
                      <p className="muted">{a.detail}</p>
                      <span className="faint" style={{ fontSize: 12 }}>{relTime(a.created_at)}</span>
                    </div>
                    <div className="acts">
                      {a.kind === 'empresas_novas' && a.data?.city && <button className="btn sm primary" onClick={() => searchNew(a)}><Search size={14} strokeWidth={1.75} />Buscar agora</button>}
                      {a.business_id && <button className="btn sm" onClick={() => { setSelectedId(a.business_id); if (!a.seen) seen(a.id); }}>Abrir lead</button>}
                      {!a.seen && <button className="btn sm ghost" onClick={() => seen(a.id)}>Visto</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <LeadPanel leadId={selectedId} onClose={() => setSelectedId(null)} />
    </>
  );
}
