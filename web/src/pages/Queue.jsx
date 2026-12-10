import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Phone, CalendarClock, Inbox, SkipForward, Route, CalendarDays, CheckSquare, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { fmtInt, fmtRating, painClass, visitRoute } from '../format.js';
import LeadPanel from '../components/LeadPanel.jsx';

function Row({ l, i, onOpen, onSkip, call }) {
  return (
    <div className="q-row" onClick={() => onOpen(l.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(l.id)}>
      <span className="rank">{i + 1}</span>
      {l.score != null && <span className={`score ${l.temperature}`}>{l.score}</span>}
      <div style={{ minWidth: 0 }}>
        <div className="biz" style={{ maxWidth: 'none' }}>
          <b>{l.name}</b>
          <span>{[l.nicheLabel, l.neighborhood].filter(Boolean).join(' · ')}{l.reviews != null && l.sources?.includes('google') ? ` · ${fmtRating(l.rating)} ★ (${fmtInt(l.reviews)})` : ''}</span>
        </div>
      </div>
      {l.pain?.label ? <span className={`chip ${painClass(l.pain?.code)}`}>{l.pain.label}</span> : l.sources?.includes("whatsapp") && <span className="chip">Chamou no WhatsApp</span>}
      <div className="acts" onClick={(e) => e.stopPropagation()}>
        <button className="btn sm ghost icon" title="Pular para amanhã" onClick={() => onSkip(l)}><SkipForward size={14} strokeWidth={1.75} /></button>
        {call ? (
          <a className="btn sm" href={l.approach?.telUrl || `tel:${String(l.phone || '').replace(/\D/g, '')}`} onClick={() => onOpen(l.id)} title="Ligar e abrir o roteiro de ligação">
            <Phone size={14} strokeWidth={1.75} />Ligar
          </a>
        ) : (
          <button className="btn sm" onClick={() => onOpen(l.id)}>
            <MessageCircle size={14} strokeWidth={1.75} />Abordar
          </button>
        )}
      </div>
    </div>
  );
}

export default function Queue() {
  const { seller, toast } = useStore();
  const [q, setQ] = useState(null);
  const [err, setErr] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(() => api.get('/api/queue').then((r) => { setQ(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load, seller]);
  useEffect(() => { window.addEventListener('synch:queue', load); return () => window.removeEventListener('synch:queue', load); }, [load]);

  const skip = async (l) => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    await api.patch(`/api/leads/${l.id}`, { nextActionAt: iso, ...(seller && !l.owner ? { owner: seller } : {}), ...(l.status === 'novo' ? { status: 'contatado' } : {}) }).catch((e) => toast(e.message));
    toast(`${l.name} foi para amanhã.`);
    load();
  };

  const used = q ? q.contactedToday : 0;
  const cap = q?.capacity || 25;
  const planned = q ? q.followUps.length + q.fresh.length : 0;

  return (
    <>
      <div className="page-head">
        <h1>Fila de hoje</h1>
        <span className="sub">{seller ? `Os leads que mais valem uma abordagem agora, para ${seller}.` : 'Escolha quem está prospectando no canto inferior esquerdo para montar a sua fila.'}</span>
      </div>
      <div className="page-body">
        <div className="queue">
          {err && <div className="notice error" style={{ borderRadius: 8, border: 0 }}>{err}</div>}
          {q && (
            <>
              <div className="cap-bar">
                <div>
                  <h2 className="num">{fmtInt(used)} de {fmtInt(cap)} abordagens feitas hoje</h2>
                  <p>{planned ? `${planned} na fila cabem no seu dia${q.overflow ? `; ${fmtInt(q.overflow)} leads bons ficam para os próximos dias` : ''}.` : 'Nenhum lead pendente: faça uma nova busca em Prospectar.'}</p>
                </div>
                {(() => { const r = visitRoute([...q.followUps, ...q.fresh]); return r ? <a className="btn sm" href={r.url} target="_blank" rel="noreferrer" title="Rota de carro pelos leads da fila que têm localização"><Route size={14} strokeWidth={1.75} />Rota de visitas ({r.stops})</a> : null; })()}
                <div className="meter" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={cap}>
                  <i style={{ width: `${Math.min(100, (used / cap) * 100)}%`, background: 'var(--accent)' }} />
                </div>
              </div>

              {q.sending && (
                <p className="send-line"><ShieldCheck size={14} strokeWidth={1.75} />Proteção do número: {q.sending.firstToday}/{q.sending.firstCap} primeiras mensagens hoje{q.sending.firstCap < q.sending.limits.firstPerDay ? ' (número em aquecimento)' : ''} · {q.sending.inWindow ? `envios liberados até ${q.sending.limits.end}` : `envios automáticos só entre ${q.sending.limits.start} e ${q.sending.limits.end}`}</p>
              )}

              {q.meetingsToday?.length > 0 && (
                <div className="q-section">
                  <h3><CalendarDays size={15} strokeWidth={1.75} />Reuniões de hoje <span className="muted num">{q.meetingsToday.length}</span></h3>
                  <div className="q-list">{q.meetingsToday.map((m) => (
                    <div className="q-row" key={m.id} onClick={() => setSelectedId(m.business_id)} role="button" tabIndex={0}>
                      <span className="rank num" style={{ width: 52 }}>{m.starts_at.slice(11)}</span>
                      <div style={{ minWidth: 0 }}><div className="biz" style={{ maxWidth: 'none' }}><b>{m.name}</b><span>{m.created_by === 'IA' ? 'marcada pela IA' : `marcada por ${m.created_by || 'alguém'}`}</span></div></div>
                      <span /><span />
                    </div>
                  ))}</div>
                </div>
              )}

              {q.tasks?.length > 0 && (
                <div className="q-section">
                  <h3><CheckSquare size={15} strokeWidth={1.75} />Pós-venda <span className="muted num">{q.tasks.length}</span></h3>
                  <div className="q-list">{q.tasks.map((t) => (
                    <div className="q-row" key={t.id} onClick={() => setSelectedId(t.business_id)} role="button" tabIndex={0}>
                      <span className="rank"><CheckSquare size={14} strokeWidth={1.75} /></span>
                      <div style={{ minWidth: 0 }}><div className="biz" style={{ maxWidth: 'none' }}><b>{t.title}</b><span>{t.name}</span></div></div>
                      <span />
                      <div className="acts" onClick={(e) => e.stopPropagation()}>
                        <button className="btn sm" onClick={async () => { await api.post(`/api/tasks/${t.id}`, { done: true }); toast('Tarefa concluída.'); load(); }}>Feito</button>
                      </div>
                    </div>
                  ))}</div>
                </div>
              )}

              {q.followUps.length > 0 && (
                <div className="q-section">
                  <h3><CalendarClock size={15} strokeWidth={1.75} />Retornos combinados para hoje <span className="muted num">{q.followUps.length}</span></h3>
                  <div className="q-list">{q.followUps.map((l, i) => <Row key={l.id} l={l} i={i} onOpen={setSelectedId} onSkip={skip} />)}</div>
                </div>
              )}

              <div className="q-section">
                <h3>Novos leads para WhatsApp, do mais quente ao mais frio <span className="muted num">{q.fresh.length}</span></h3>
                {q.fresh.length ? (
                  <div className="q-list">{q.fresh.map((l, i) => <Row key={l.id} l={l} i={i + q.followUps.length} onOpen={setSelectedId} onSkip={skip} />)}</div>
                ) : (
                  <div className="empty" style={{ border: '1px solid var(--border)', borderRadius: 10 }}>
                    <div className="inner">
                      <span className="ico"><Inbox size={20} strokeWidth={1.75} /></span>
                      <h2>{used >= cap ? 'Meta do dia batida' : 'Sem leads novos com celular'}</h2>
                      <p>{used >= cap ? 'Você usou toda a sua capacidade de hoje. Os próximos leads aparecem amanhã.' : 'Aqui entram leads quentes e mornos com celular, para chamar no WhatsApp. Busque outra região ou segmento.'}</p>
                      {used < cap && <a className="btn" href="#/prospectar">Ir para Prospectar</a>}
                    </div>
                  </div>
                )}
              </div>

              {q.callOnly?.length > 0 && (
                <div className="q-section">
                  <h3>Só ligação: número fixo, sem WhatsApp <span className="muted num">{q.callOnly.length}</span></h3>
                  <p className="muted" style={{ margin: '-4px 0 10px' }}>Essas empresas têm telefone fixo. Ligue, use o roteiro de ligação e peça um celular ou WhatsApp para continuar a conversa.</p>
                  <div className="q-list">{q.callOnly.map((l, i) => <Row key={l.id} l={l} i={i} call onOpen={setSelectedId} onSkip={skip} />)}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <LeadPanel leadId={selectedId} onClose={() => { setSelectedId(null); load(); }} onChanged={() => {}} />
    </>
  );
}
