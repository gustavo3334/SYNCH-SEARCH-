import React, { useState } from 'react';
import { CalendarPlus, Sparkles, FileText, ExternalLink, Copy, CheckSquare, Square, Bot } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';

/** Resumo da conversa que a IA mantém para o vendedor. */
export function AiSummary({ lead }) {
  const s = lead.aiSummary || lead.ai?.summary;
  if (!s?.text) return null;
  return (
    <div className="section">
      <h3><Bot size={14} strokeWidth={1.75} /> Resumo da conversa</h3>
      <p className="summary">{s.text}</p>
    </div>
  );
}

/** Reunião: horários livres da agenda e link para o Google Agenda. */
export function Meeting({ lead, onChanged }) {
  const { toast } = useStore();
  const [pick, setPick] = useState('');
  const [custom, setCustom] = useState('');
  const upcoming = (lead.meetings || []).filter((m) => m.status === 'marcada');
  const book = async (startsAt) => {
    try { const m = await api.post(`/api/leads/${lead.id}/meetings`, { startsAt }); toast(`Reunião marcada para ${m.label}.`); setPick(''); setCustom(''); onChanged(); }
    catch (e) { toast(e.message); }
  };
  return (
    <div className="section">
      <h3>Reunião</h3>
      {upcoming.map((m) => (
        <div className="meet-row" key={m.id}>
          <span><b>{m.label}</b>{m.created_by === 'IA' ? <span className="faint"> · marcada pela IA</span> : null}</span>
          <a className="btn sm ghost" href={m.calendarUrl} target="_blank" rel="noreferrer"><CalendarPlus size={14} strokeWidth={1.75} />Google Agenda</a>
        </div>
      ))}
      <div className="meet-pick">
        <select className="select" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Horário livre">
          <option value="">{upcoming.length ? 'Remarcar para…' : 'Escolher horário livre…'}</option>
          {(lead.slots || []).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <input className="input" type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Outro horário" title="Ou escolha outro horário" />
        <button className="btn" disabled={!pick && !custom} onClick={() => book(pick || custom.slice(0, 16))}>Marcar</button>
      </div>
      <p className="faint hint">Com a IA ligada, ela mesma oferece estes horários ao cliente e marca quando ele escolher.</p>
    </div>
  );
}

/** Proposta comercial. */
export function SiteAndProposal({ lead, onChanged }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState('');
  const [draft, setDraft] = useState(null);

  const makeProposal = async () => {
    setBusy('proposal');
    try {
      const r = await api.post(`/api/leads/${lead.id}/proposal`, {});
      if (r.warning) toast(r.warning, { ms: 6000 });
      setDraft(r.draft);
      onChanged();
    } catch (e) { toast(e.message); } finally { setBusy(''); }
  };
  const saveDraft = async () => {
    try { await api.post(`/api/leads/${lead.id}/proposal`, { draft }); toast('Proposta salva.'); onChanged(); } catch (e) { toast(e.message); }
  };
  const d = draft || lead.proposal;
  const field = (k, rows = 2) => (
    <label className="field" key={k}><span>{{ titulo: 'Título', contexto: 'Contexto', problema: 'O desafio', solucao: 'A solução', prazo: 'Prazo', investimento: 'Investimento' }[k]}</span>
      <textarea className="textarea" rows={rows} value={d[k] || ''} onChange={(e) => setDraft({ ...d, [k]: e.target.value })} />
    </label>
  );
  const listField = (k, label) => (
    <label className="field" key={k}><span>{label} (um por linha)</span>
      <textarea className="textarea" rows={3} value={(d[k] || []).join('\n')} onChange={(e) => setDraft({ ...d, [k]: e.target.value.split('\n') })} />
    </label>
  );

  return (
    <div className="section">
      <h3>Proposta comercial</h3>

      <div className="tool-row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={makeProposal} disabled={busy === 'proposal'}><Sparkles size={15} strokeWidth={1.75} />{busy === 'proposal' ? 'Escrevendo…' : d ? 'Reescrever proposta com a IA' : 'Gerar proposta'}</button>
        {d && <a className="btn ghost" href={`/api/leads/${lead.id}/proposal.html`} target="_blank" rel="noreferrer"><FileText size={15} strokeWidth={1.75} />Abrir / PDF <ExternalLink size={11} strokeWidth={1.75} /></a>}
        {d && !draft && <button className="btn ghost" onClick={() => setDraft(lead.proposal)}>Editar</button>}
      </div>
      {draft && (
        <div className="proposal-edit">
          {['titulo', 'contexto', 'problema', 'solucao'].map((k) => field(k, k === 'titulo' ? 1 : 3))}
          {listField('itens', 'O que está incluído')}
          {listField('beneficios', 'Resultados esperados')}
          <div className="grid2">{field('prazo', 1)}{field('investimento', 1)}</div>
          {listField('proximos_passos', 'Próximos passos')}
          <div className="tool-row"><button className="btn primary" onClick={saveDraft}>Salvar proposta</button><button className="btn ghost" onClick={() => setDraft(null)}>Fechar edição</button></div>
        </div>
      )}
    </div>
  );
}

/** Tarefas com data (pós-venda). */
export function Tasks({ lead, onChanged }) {
  if (!lead.tasks?.length) return null;
  const toggle = async (t) => { await api.post(`/api/tasks/${t.id}`, { done: !t.done_at }); onChanged(); };
  return (
    <div className="section">
      <h3>Pós-venda</h3>
      <ul className="tasks">
        {lead.tasks.map((t) => (
          <li key={t.id} className={t.done_at ? 'done' : ''}>
            <button className="btn ghost sm icon" onClick={() => toggle(t)} aria-label={t.done_at ? 'Desmarcar' : 'Concluir'}>{t.done_at ? <CheckSquare size={15} strokeWidth={1.75} /> : <Square size={15} strokeWidth={1.75} />}</button>
            <span>{t.title}</span>
            <span className="faint num">{new Date(`${t.due_date}T12:00:00`).toLocaleDateString('pt-BR')}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
