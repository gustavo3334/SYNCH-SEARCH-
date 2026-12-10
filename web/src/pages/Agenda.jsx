import React, { useEffect, useState } from 'react';
import { CalendarDays, CalendarPlus, Copy, Check, X, UserX } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { phoneDisplay } from '../format.js';
import LeadPanel from '../components/LeadPanel.jsx';

export default function Agenda() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const load = () => api.get('/api/agenda').then(setData).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []);

  const setStatus = async (m, status, msg) => { await api.patch(`/api/meetings/${m.id}`, { status }); toast(msg); load(); };
  const icsFull = data?.icsUrl || (data ? `${window.location.origin}${data.icsPath}` : '');

  // Agrupa por dia.
  const days = {};
  for (const m of data?.meetings || []) (days[m.starts_at.slice(0, 10)] ||= []).push(m);

  return (
    <>
      <div className="page-head">
        <h1>Agenda</h1>
        <span className="sub">Reuniões marcadas pela IA e pelo time. A IA só oferece horários livres daqui.</span>
      </div>
      <div className="page-body">
        <div className="queue">
          {!data ? <div className="empty"><div className="spinner" /></div> : (
            <>
              {!data.meetings.length && <div className="empty"><div className="inner"><CalendarDays size={22} strokeWidth={1.5} /><p>Nenhuma reunião marcada. Quando um cliente aceitar um horário no WhatsApp, ela aparece aqui.</p></div></div>}
              {Object.entries(days).map(([day, list]) => (
                <div key={day} style={{ marginBottom: 18 }}>
                  <h3 className="day-head">{new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</h3>
                  <div className="q-list">
                    {list.map((m) => (
                      <div className="q-row" key={m.id} onClick={() => setSelectedId(m.business_id)} role="button" tabIndex={0}>
                        <span className="rank num" style={{ width: 52 }}>{m.starts_at.slice(11)}</span>
                        <div style={{ minWidth: 0 }}><div className="biz" style={{ maxWidth: 'none' }}><b>{m.name}</b><span>{[phoneDisplay(m.phone), m.owner, m.created_by === 'IA' ? 'marcada pela IA' : null].filter(Boolean).join(' · ')}</span></div></div>
                        <span />
                        <div className="acts" onClick={(e) => e.stopPropagation()}>
                          <a className="btn sm ghost icon" href={m.calendarUrl} target="_blank" rel="noreferrer" title="Adicionar ao Google Agenda"><CalendarPlus size={14} strokeWidth={1.75} /></a>
                          <button className="btn sm ghost icon" title="Aconteceu" onClick={() => setStatus(m, 'realizada', 'Reunião marcada como realizada.')}><Check size={14} strokeWidth={1.75} /></button>
                          <button className="btn sm ghost icon" title="Cliente faltou" onClick={() => setStatus(m, 'faltou', 'Registrado: cliente faltou.')}><UserX size={14} strokeWidth={1.75} /></button>
                          <button className="btn sm ghost icon" title="Cancelar" onClick={() => setStatus(m, 'cancelada', 'Reunião cancelada. O horário voltou a ficar livre.')}><X size={14} strokeWidth={1.75} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <section className="card-box" style={{ marginTop: 18 }}>
                <header><h2>Ver no Google Agenda ou no celular</h2>
                  <p>Assine este endereço no Google Agenda (Outras agendas → Do URL) para ver as reuniões junto com o resto da sua agenda. {data.icsUrl ? '' : 'Este link só funciona com o sistema publicado na internet; enquanto isso, use o botão "Adicionar ao Google Agenda" de cada reunião.'}</p>
                </header>
                <div className="content" style={{ display: 'flex', gap: 8 }}>
                  <input className="input" readOnly value={icsFull} onFocus={(e) => e.target.select()} aria-label="Endereço da agenda" />
                  <button className="btn" onClick={() => { navigator.clipboard?.writeText(icsFull); toast('Endereço copiado.'); }}><Copy size={15} strokeWidth={1.75} />Copiar</button>
                </div>
              </section>
              <p className="faint" style={{ fontSize: 12.5 }}>Próximos horários livres: {data.slots.map((s) => s.label).join(' · ') || 'nenhum nos próximos dias (ajuste o expediente em Configurações).'}</p>
            </>
          )}
        </div>
      </div>
      <LeadPanel leadId={selectedId} onClose={() => { setSelectedId(null); load(); }} />
    </>
  );
}
