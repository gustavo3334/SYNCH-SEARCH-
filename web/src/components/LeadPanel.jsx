import React, { useEffect, useRef, useState } from 'react';
import {
  Mail, Search, Sparkles, ChevronUp, ChevronDown, X, MapPin, ExternalLink, Globe, MessageCircle, Phone, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Info, Clock, Copy, Ban,
} from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import AiChat, { Switch } from './AiChat.jsx';
import { AiSummary, Meeting, SiteAndProposal, Tasks } from './SalesTools.jsx';
import Marketing from './Marketing.jsx';
import SitePicker from './SitePicker.jsx';
import { TEMP_LABEL, painClass, fmtInt, fmtRating, fmtMoney, phoneDisplay, relTime, avatarColor, initials } from '../format.js';

/**
 * "A conta da nota" em cascata: começa no ponto de partida e cada sinal empurra a barra
 * para cima (verde) ou para baixo (coral) até a nota final, na mesma escala de 0 a 100,
 * com as linhas de corte de morno (45) e quente (70) atravessando todas as linhas.
 */
function ScoreBreakdown({ lead }) {
  const parts = [...(lead.explanation?.parts || [])].sort((a, b) => (b.points > 0) - (a.points > 0) || Math.abs(b.points) - Math.abs(a.points));
  const base = lead.explanation?.base ?? 0;
  let cum = base;
  const steps = parts.map((p) => { const from = cum; cum += p.points; return { ...p, from, to: cum }; });
  const scale = Math.max(100, ...steps.map((s) => Math.max(s.from, s.to)));
  const pct = (v) => `${(Math.max(0, v) / scale) * 100}%`;
  const bar = (a, b) => ({ left: pct(Math.min(a, b)), width: `max(2px, ${pct(Math.abs(b - a))})` });
  const temp = lead.temperature;
  return (
    <div className="cascade" style={{ '--t45': pct(45), '--t70': pct(70) }}>
      <div className="cas-row base">
        <span className="lbl">Ponto de partida</span>
        <span className="track"><i className="neutral" style={bar(0, base)} /></span>
        <span className="pts num">{base}</span>
      </div>
      {steps.map((p, i) => {
        const pos = p.points > 0;
        return (
          <div className="cas-row" key={p.key} style={{ '--i': i }}>
            <span className="lbl" title={p.label}>{p.label}</span>
            <span className="track" aria-hidden="true"><i className={pos ? 'pos' : 'neg'} style={bar(p.from, p.to)} /></span>
            <span className={`pts num ${pos ? 'pos' : 'neg'}`}>{pos ? '+' : '−'}{Math.abs(p.points)}</span>
          </div>
        );
      })}
      <div className="cas-row total">
        <span className="lbl">Nota</span>
        <span className="track"><i className={temp} style={bar(0, lead.score)} /></span>
        <span className="pts num">{lead.score}</span>
      </div>
      <div className="cas-axis" aria-hidden="true"><span style={{ left: pct(45) }}>45</span><span style={{ left: pct(70) }}>70</span></div>
    </div>
  );
}

function Findings({ lead }) {
  const a = lead.audit || {};
  const ok = a.kind === 'ok';
  const items = a.issues?.length ? a.issues : a.kind === 'none' ? ['Nenhum site cadastrado no Google nem no OpenStreetMap'] : [];
  return (
    <>
      <ul className="findings">
        {items.map((t, i) => (
          <li key={i}>
            {a.kind === 'broken' || a.kind === 'dead_free' ? <XCircle size={15} strokeWidth={1.75} color="var(--hot)" /> : <AlertTriangle size={15} strokeWidth={1.75} color="var(--warm)" />}
            <span>{t}</span>
          </li>
        ))}
        {ok && <li><CheckCircle2 size={15} strokeWidth={1.75} color="var(--pos)" /><span>Site funcionando, com HTTPS e adaptado ao celular.</span></li>}
      </ul>
      {(a.ms || a.generator || a.copyrightYear || a.title) && (
        <dl className="kv">
          {a.title && <><dt>Título</dt><dd>{a.title}</dd></>}
          {a.ms != null && <><dt>Resposta</dt><dd className="num">{(a.ms / 1000).toFixed(1).replace('.', ',')} s</dd></>}
          {a.generator && <><dt>Feito com</dt><dd>{a.generator}</dd></>}
          {a.copyrightYear && <><dt>Ano no rodapé</dt><dd className="num">{a.copyrightYear}</dd></>}
          {a.hasWhats != null && <><dt>Botão WhatsApp</dt><dd>{a.hasWhats ? 'Tem' : 'Não tem'}</dd></>}
        </dl>
      )}
    </>
  );
}

function Approach({ lead, onAction, onSent }) {
  const [tab, setTab] = useState(lead.approach?.whatsappUrl ? 'whats' : 'call');
  const [text, setText] = useState(lead.approach?.whatsappText || '');
  const [variant, setVariant] = useState(lead.approach?.variant || 'A');
  const [sending, setSending] = useState(false);
  const { toast, wa } = useStore();
  const sendNow = async () => {
    setSending(true);
    try { await api.post(`/api/leads/${lead.id}/messages`, { text, variant }); toast('Mensagem enviada pelo WhatsApp.'); onSent?.(); }
    catch (e) { toast(e.message, { ms: 6000 }); } finally { setSending(false); }
  };
  useEffect(() => { setText(lead.approach?.whatsappText || ''); setVariant(lead.approach?.variant || 'A'); }, [lead.id, lead.approach?.whatsappText]);
  const alts = lead.approach?.alternatives || [];
  const firstContact = !lead.firstContactAt;
  const ap = lead.approach || {};
  const [ai, setAi] = useState({ busy: false, insight: '', tone: '', open: false });
  useEffect(() => { setAi({ busy: false, insight: '', tone: '', open: false }); }, [lead.id]);
  const writeWithAi = async () => {
    setAi((s) => ({ ...s, busy: true }));
    try {
      const r = await api.post(`/api/leads/${lead.id}/ai-message`, { tone: ai.tone });
      setText(r.message); setVariant('IA');
      setAi((s) => ({ ...s, busy: false, insight: r.insight }));
    } catch (e) { toast(e.message, { ms: 7000 }); setAi((s) => ({ ...s, busy: false })); }
  };
  const waBase = ap.whatsappUrl ? ap.whatsappUrl.split('?')[0] : null;

  return (
    <div className="section">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'whats'} onClick={() => setTab('whats')}>WhatsApp</button>
        <button role="tab" aria-selected={tab === 'call'} onClick={() => setTab('call')}>Roteiro de ligação</button>
        <button role="tab" aria-selected={tab === 'obj'} onClick={() => setTab('obj')}>Objeções</button>
      </div>
      {tab === 'whats' && (
        <>
          {firstContact && alts.length > 1 && (
            <div className="variant-pick" role="radiogroup" aria-label="Versão da mensagem">
              {alts.map((a) => (
                <button key={a.id} role="radio" aria-checked={variant === a.id} className={variant === a.id ? 'on' : ''} title={a.label} onClick={() => { setVariant(a.id); setText(a.text); }}>
                  {a.id}{a.id === lead.approach?.variant ? ' ★' : ''}<small>{a.label}</small>
                </button>
              ))}
            </div>
          )}
          {firstContact && alts.length > 1 && <p className="faint hint" style={{ margin: '0 0 8px' }}>★ = versão escolhida pelo teste A/B (a que mais tem gerado resposta). Você pode trocar.</p>}
          <div className="ai-write">
            <button type="button" className="btn ai-btn" onClick={writeWithAi} disabled={ai.busy} title="A IA lê os dados desta empresa e da sua agência e escreve a mensagem">
              <Search size={15} strokeWidth={2} />{ai.busy ? 'Analisando a empresa…' : text && variant === 'IA' ? 'Escrever outra com IA' : 'IA escreve a mensagem'}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setAi((s) => ({ ...s, open: !s.open }))} aria-expanded={ai.open}>Dar um foco</button>
          </div>
          {ai.open && (
            <input className="input" style={{ marginBottom: 8 }} maxLength={300} value={ai.tone} placeholder="Ex.: falar do Google Maps, tom mais formal, citar o case de clínica" onChange={(e) => setAi((s) => ({ ...s, tone: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); writeWithAi(); } }} />
          )}
          {ai.insight && <p className="ai-insight"><Search size={13} strokeWidth={2} /><span><b>O que a IA entendeu:</b> {ai.insight}</span></p>}
          <textarea className="textarea" rows={7} value={text} onChange={(e) => setText(e.target.value)} aria-label="Mensagem de WhatsApp" />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            {waBase && wa?.status === 'open' ? (
              <>
                <button className="btn wa" style={{ flex: 1 }} onClick={sendNow} disabled={sending || !text.trim()} title="Envia pelo WhatsApp conectado a esta conta">
                  <MessageCircle size={16} strokeWidth={1.75} />{sending ? 'Enviando…' : 'Enviar agora'}
                </button>
                <a className="btn icon" title="Abrir no app do WhatsApp" href={`${waBase}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => onAction('whatsapp', variant)}><ExternalLink size={15} strokeWidth={1.75} /></a>
              </>
            ) : waBase ? (
              <a className="btn wa" style={{ flex: 1 }} href={`${waBase}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => onAction('whatsapp', variant)}>
                <MessageCircle size={16} strokeWidth={1.75} />Abrir no WhatsApp
              </a>
            ) : (
              ap.telUrl ? (
                <a className="btn primary" style={{ flex: 1 }} href={ap.telUrl} onClick={() => { onAction('ligacao'); setTab('call'); }} title="Número fixo: não dá para mandar WhatsApp, mas dá para ligar">
                  <Phone size={16} strokeWidth={1.75} />Ligar agora
                </a>
              ) : (
                <span className="btn" style={{ flex: 1 }} aria-disabled="true" title="Esta empresa não tem telefone cadastrado">
                  <MessageCircle size={16} strokeWidth={1.75} />Sem telefone
                </span>
              )
            )}
            {ap.mailtoUrl && <a className="btn icon" title="Enviar por e-mail" href={`${ap.mailtoUrl.split('&body=')[0]}&body=${encodeURIComponent(text)}`} onClick={() => onAction('email')}><Mail size={15} strokeWidth={1.75} /></a>}
            <button className="btn icon" title="Copiar mensagem" onClick={() => { navigator.clipboard?.writeText(text); toast('Mensagem copiada.'); }}><Copy size={15} strokeWidth={1.75} /></button>
          </div>
        </>
      )}
      {tab === 'call' && (
        <>
        {ap.telUrl && <a className="btn primary" style={{ width: '100%', marginBottom: 10 }} href={ap.telUrl} onClick={() => onAction('ligacao')}><Phone size={16} strokeWidth={1.75} />Ligar para {lead.phone}</a>}
        <ol className="call-steps">
          {ap.call?.map((s) => <li key={s.step}><b>{s.step}</b>{s.text}</li>)}
        </ol>
        </>
      )}
      {tab === 'obj' && <div className="objections">{ap.objections?.map((o) => <div className="objection" key={o.q}><b>{o.q}</b>{o.a}</div>)}</div>}
      <div className="besttime"><Clock size={14} strokeWidth={1.75} />Melhor horário para este segmento: {ap.bestTime}</div>
    </div>
  );
}

export default function LeadPanel({ leadId, onClose, onChanged, docked = false, onStep, position }) {
  const [sites, setSites] = useState(false);
  useEffect(() => { setSites(false); }, [leadId]);
  const { meta, toast } = useStore();
  const [lead, setLead] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editSite, setEditSite] = useState(false);
  const [siteDraft, setSiteDraft] = useState('');
  const notesRef = useRef(null);

  const load = (id = leadId) => api.get(`/api/leads/${id}`).then((l) => { setLead(l); setError(''); }).catch((e) => setError(e.message));

  useEffect(() => {
    if (!leadId) return;
    setEditSite(false);
    load(leadId);
  }, [leadId]);

  const patch = async (body, msg) => {
    try {
      const r = await api.patch(`/api/leads/${lead.id}`, body);
      setLead((l) => ({ ...l, ...r.lead }));
      onChanged?.(r.lead);
      if (r.retrained?.trained) toast(`Modelo reajustado com ${r.retrained.n} resultados reais. Notas atualizadas.`, { ms: 5000 });
      else if (msg) toast(msg);
      window.dispatchEvent(new Event('synch:queue'));
      load(lead.id);
    } catch (e) { toast(e.message); }
  };

  const onAction = (kind, variant) => {
    patch({ event: kind, ...(variant ? { variant } : {}), ...(lead.status === 'novo' ? { status: 'contatado' } : {}) }, lead.status === 'novo' ? 'Marcado como contatado.' : null);
  };
  const markDnc = async () => {
    if (!window.confirm(`Colocar ${lead.name} na lista de não contatar? Nenhuma conta volta a mandar mensagem para este número/CNPJ.`)) return;
    try { const r = await api.post(`/api/leads/${lead.id}/dnc`, { reason: 'Pediu para não ser contatado (marcado pelo vendedor)' }); onChanged?.(r.lead); load(lead.id); toast('Adicionado à lista de não contatar.'); }
    catch (e) { toast(e.message); }
  };

  const reaudit = async () => {
    setBusy(true);
    try { const l = await api.post(`/api/leads/${lead.id}/reaudit`); setLead((x) => ({ ...x, ...l })); onChanged?.(l); load(lead.id); toast('Site verificado de novo.'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const saveSite = async () => {
    setBusy(true);
    try { const l = await api.patch(`/api/leads/${lead.id}/website`, { website: siteDraft }); setLead((x) => ({ ...x, ...l })); onChanged?.(l); setEditSite(false); load(lead.id); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const open = Boolean(leadId);
  const l = lead && lead.id === leadId ? lead : null;
  const sellers = meta?.sellers || [];

  return (
    <aside className={`panel${docked ? ' docked' : ''}`} data-open={open} aria-hidden={!open} aria-label="Detalhes do lead">
      {open && !l && !error && <div className="empty"><div className="spinner" /></div>}
      {open && error && <div className="empty"><div className="inner"><p>{error}</p><button className="btn" onClick={() => load()}>Tentar de novo</button></div></div>}
      {l && (
        <>
          <div className="panel-head">
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{l.name}</h2>
              <div className="meta">{[l.nicheLabel, l.neighborhood, l.city].filter(Boolean).join(' · ')}{l.chain ? ' · franquia/rede' : ''}</div>
              <div className="links">
                {l.mapsUrl ? <a href={l.mapsUrl} target="_blank" rel="noreferrer"><MapPin size={13} strokeWidth={1.75} />Google Maps</a>
                  : l.lat && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.name} ${l.address || ''} ${l.city || ''}`)}`} target="_blank" rel="noreferrer"><MapPin size={13} strokeWidth={1.75} />Procurar no Maps</a>}
                {l.website && <a href={l.audit?.url || l.website} target="_blank" rel="noreferrer"><Globe size={13} strokeWidth={1.75} />{l.websiteDerived ? 'Domínio do e-mail' : 'Site informado'}<ExternalLink size={11} strokeWidth={1.75} /></a>}
                {l.phone && <a href={l.approach?.telUrl} onClick={() => onAction('ligacao')}><Phone size={13} strokeWidth={1.75} />{phoneDisplay(l.phone)}</a>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 2, flex: 'none' }}>
              {onStep && (
                <>
                  <button className="btn ghost icon" onClick={() => onStep(-1)} disabled={position?.index <= 0} aria-label="Lead anterior" title="Lead anterior (↑)"><ChevronUp size={17} strokeWidth={1.75} /></button>
                  <button className="btn ghost icon" onClick={() => onStep(1)} disabled={position?.index >= position?.total - 1} aria-label="Próximo lead" title="Próximo lead (↓)"><ChevronDown size={17} strokeWidth={1.75} /></button>
                </>
              )}
              <button className="btn ghost icon" onClick={onClose} aria-label="Fechar painel" title="Fechar (Esc)"><X size={17} strokeWidth={1.75} /></button>
            </div>
          </div>

          <div className="panel-body">
            <div className="site-cta">
              <div>
                <b>{l.site ? 'Site montado para esta empresa' : `Mostre o novo site da ${l.name}`}</b>
                <span>{l.site ? 'Troque o modelo ou mande o link de novo.' : 'Modelos prontos com o nome, as cores e o WhatsApp da empresa.'}</span>
              </div>
              <button className="btn primary sp-glow" onClick={() => setSites(true)}><Sparkles size={15} strokeWidth={2} />{l.site ? 'Ver o site' : 'Montar site'}</button>
            </div>
            {sites && <SitePicker lead={l} onClose={() => setSites(false)} onDone={() => load(l.id)} />}
            <div className="section">
              <div className="scorecard">
                <div className={`scorebig ${l.temperature}`}>{l.score}</div>
                <div className="score-info">
                  <div className="t">Lead {TEMP_LABEL[l.temperature]?.toLowerCase()}{l.pain?.label && <span className={`chip ${painClass(l.pain.code)}`}>{l.pain.label}</span>}</div>
                  <div className="d">
                    {meta?.model?.trained
                      ? `Chance estimada de fechar: ${Math.round((l.probability || 0) * 100)}%, calibrada com ${meta.model.n} resultados reais.`
                      : 'Propensão de 0 a 100. Vira probabilidade quando o time registrar ganhos e perdas.'}
                  </div>
                </div>
              </div>
              <div className={`heat ${l.temperature}`} role="img" aria-label={`Nota ${l.score} de 100. Morno a partir de 45, quente a partir de 70.`}>
                <i style={{ width: `${l.score}%` }} />
                <b style={{ left: '45%' }} /><b style={{ left: '70%' }} />
              </div>
              <div className="heat-scale" aria-hidden="true"><span>0</span><span style={{ left: '45%' }}>45</span><span style={{ left: '70%' }}>70</span><span style={{ right: 0 }}>100</span></div>
            </div>

            <div className="section">
              <h3>A conta da nota</h3>
              <ScoreBreakdown lead={l} />
            </div>

            <div className="section">
              <h3>
                Presença digital
                <span className="right" style={{ display: 'flex', gap: 4 }}>
                  <button className="btn ghost sm" onClick={() => { setEditSite((v) => !v); setSiteDraft(l.website || ''); }}>Corrigir site</button>
                  <button className="btn ghost sm icon" onClick={reaudit} disabled={busy} title="Verificar de novo"><RefreshCw size={14} strokeWidth={1.75} className={busy ? 'spin' : ''} /></button>
                </span>
              </h3>
              {editSite && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  <input className="input" placeholder="https://… ou deixe vazio se não tem" value={siteDraft} onChange={(e) => setSiteDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveSite()} autoFocus />
                  <button className="btn primary" onClick={saveSite} disabled={busy}>Auditar</button>
                </div>
              )}
              <Findings lead={l} />
              <dl className="kv">
                {l.sources?.includes('google') && <><dt>Google</dt><dd>{`${fmtRating(l.rating)} ★ · ${fmtInt(l.reviews)} avaliações · ${l.photos ?? 0} fotos`}</dd></>}
                {l.audit?.pagespeed != null && <><dt>PageSpeed</dt><dd className="num">{Math.round(l.audit.pagespeed * 100)}/100 no celular</dd></>}
                {l.audit?.domainExpires && <><dt>Domínio vence</dt><dd className="num">{new Date(l.audit.domainExpires).toLocaleDateString('pt-BR')}</dd></>}
                {l.competitorShare > 0 && <><dt>Concorrência</dt><dd>{Math.round(l.competitorShare * 100)}% dos concorrentes do mesmo segmento, num raio de 2 km, têm site</dd></>}
                {l.address && <><dt>Endereço</dt><dd>{l.address}</dd></>}
                {l.cnpj && <><dt>CNPJ</dt><dd className="num">{l.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}</dd></>}
                {l.openedAt && <><dt>Aberta em</dt><dd className="num">{new Date(`${l.openedAt}T12:00:00`).toLocaleDateString('pt-BR')}</dd></>}
                {(l.mei || l.porte) && <><dt>Porte</dt><dd>{l.mei ? 'MEI' : ({ '01': 'Microempresa', '03': 'Pequeno porte (EPP)', '05': 'Médio ou grande' }[l.porte] || 'Não informado')}{l.capital > 0 ? ` · capital ${fmtMoney(l.capital)}` : ''}</dd></>}
                {l.email && <><dt>E-mail</dt><dd><a href={`mailto:${l.email}`}>{l.email}</a></dd></>}
                {l.phoneShared && <><dt>Atenção</dt><dd>Este telefone aparece em várias empresas na Receita: pode ser do contador.</dd></>}
                <dt>Fontes</dt><dd>{l.sources?.map((s) => ({ google: 'Google Places', osm: 'OpenStreetMap', rfb: 'Receita Federal (CNPJ)' }[s] || s)).join(' + ')}</dd>
              </dl>
            </div>

            {l.marketing?.mode === 'agencia' && <Marketing lead={l} onChanged={() => load(l.id)} />}

            {l.dnc && <div className="notice error" style={{ borderRadius: 8, margin: '12px 16px 0' }}><Ban size={14} strokeWidth={1.75} /> Este contato está na lista de não contatar. Nenhuma mensagem sai para ele.</div>}

            <AiSummary lead={l} />

            <AiChat lead={l} onChanged={() => load(l.id)} />

            {!l.dnc && <Approach lead={l} onAction={onAction} onSent={() => load(l.id)} />}

            <Meeting lead={l} onChanged={() => load(l.id)} />

            <SiteAndProposal lead={l} onChanged={() => load(l.id)} />

            {l.marketing && l.marketing.mode === 'tecnologia' && <Marketing lead={l} onChanged={() => load(l.id)} />}

            <Tasks lead={l} onChanged={() => load(l.id)} />

            <div className="section">
              <h3>Pipeline</h3>
              <div className="grid2">
                <label className="field"><span>Status</span>
                  <select className="select" value={l.status} onChange={(e) => patch({ status: e.target.value }, 'Status atualizado.')}>
                    {meta?.statuses?.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <label className="field"><span>Responsável</span>
                  <select className="select" value={l.owner || ''} onChange={(e) => patch({ owner: e.target.value || null }, 'Responsável atualizado.')}>
                    <option value="">Ninguém</option>
                    {sellers.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
                    {l.owner && !sellers.some((s) => s.name === l.owner) && <option value={l.owner}>{l.owner}</option>}
                  </select>
                </label>
                <label className="field"><span>Retornar em</span>
                  <input className="input" type="date" value={l.nextActionAt || ''} onChange={(e) => patch({ nextActionAt: e.target.value || null }, e.target.value ? 'Retorno agendado.' : null)} />
                </label>
                <label className="field"><span>Valor do contrato (R$)</span>
                  <input className="input num" type="number" min="0" step="50" defaultValue={l.dealValue ?? ''} key={`dv-${l.id}`} onBlur={(e) => e.target.value !== String(l.dealValue ?? '') && patch({ dealValue: e.target.value })} placeholder="ex.: 1800" />
                </label>
              </div>
              {l.status === 'perdido' && (
                <label className="field" style={{ marginTop: 10 }}><span>Motivo da perda</span>
                  <select className="select" value={l.lossReason || ''} onChange={(e) => patch({ lossReason: e.target.value || null }, 'Motivo registrado.')}>
                    <option value="">Escolha o motivo…</option>
                    {meta?.lossReasons?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </label>
              )}
              {l.firstContactAt && !l.repliedAt && !l.dnc && (
                <label className="ai-toggle" style={{ marginTop: 10 }}>
                  <Switch checked={!l.cadenceOff} onChange={(on) => patch({ cadenceOff: !on }, on ? 'Follow-up automático ligado para este lead.' : 'Follow-up automático desligado para este lead.')} label="Follow-up automático" />
                  <span>Follow-up automático{l.cadenceStep ? ` · ${l.cadenceStep} enviado${l.cadenceStep > 1 ? 's' : ''}` : ''}</span>
                </label>
              )}
              <label className="field" style={{ marginTop: 10 }}><span>Notas</span>
                <textarea ref={notesRef} className="textarea" rows={3} key={`n-${l.id}`} defaultValue={l.notes} placeholder="O que foi conversado, objeções, próximo passo…" onBlur={(e) => e.target.value !== l.notes && patch({ notes: e.target.value }, 'Notas salvas.')} />
              </label>
            </div>

            {l.events?.length > 0 && (
              <div className="section">
                <h3>Histórico</h3>
                <ul className="timeline">
                  {l.events.map((ev, i) => (
                    <li key={i}>
                      <span><b>{ev.who || 'Alguém'}</b> {describeEvent(ev, meta?.statuses)}</span>
                      <span className="faint">{relTime(ev.at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!l.dnc && (
              <div className="section">
                <button className="btn ghost sm" onClick={markDnc}><Ban size={14} strokeWidth={1.75} />Pediu para não ser contatado</button>
              </div>
            )}
            <div className="section" style={{ borderBottom: 0 }}>
              <p className="faint" style={{ margin: 0, fontSize: 12, display: 'flex', gap: 6 }}><Info size={13} strokeWidth={1.75} style={{ flex: 'none', marginTop: 2 }} />Site verificado {relTime(l.audit?.checkedAt)}. Dados públicos (Receita Federal, Google, OpenStreetMap) podem estar desatualizados: confira antes de citar na abordagem.</p>
            </div>
          </div>
          {l.owner && (
            <div className="panel-foot">
              <span className="owner"><span className="avatar sm" style={{ background: avatarColor(l.owner) }}>{initials(l.owner)}</span>Com {l.owner}</span>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

function describeEvent(ev, statuses) {
  const lbl = (id) => statuses?.find((s) => s.id === id)?.label || id;
  if (ev.type === 'status') { const [a, b] = (ev.detail || '').split(' → '); return `mudou de ${lbl(a)} para ${lbl(b)}`; }
  if (ev.type === 'whatsapp') return ev.who === 'IA' ? 'respondeu no WhatsApp' : 'mandou mensagem no WhatsApp';
  if (ev.type === 'ligacao') return 'ligou';
  if (ev.type === 'email') return 'enviou e-mail';
  if (ev.type === 'owner') return ev.detail;
  if (ev.type === 'followup') return `agendou ${ev.detail}`;
  if (ev.type === 'ia') return ev.detail;
  if (ev.type === 'reuniao') return ev.detail;
  if (ev.type === 'dnc') return ev.detail || 'entrou na lista de não contatar';
  if (ev.type === 'previa_aberta') return 'abriu a prévia do site';
  if (ev.type === 'raiox_aberto') return 'abriu o Raio-X digital';
  if (ev.type === 'raiox') return ev.detail;
  if (ev.type === 'proposta') return ev.detail;
  if (ev.type === 'perda') return `registrou o motivo da perda: ${ev.detail}`;
  return ev.detail || ev.type;
}
