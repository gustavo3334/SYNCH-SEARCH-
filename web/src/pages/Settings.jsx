import React, { useEffect, useState } from 'react';
import { Trash2, Plus, Ban } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { avatarColor, initials, relTime } from '../format.js';
import RfbImport from '../components/RfbImport.jsx';
import WhatsAppSettings from '../components/WhatsAppSettings.jsx';
import BrandEditor from '../components/BrandEditor.jsx';
import { Switch } from '../components/AiChat.jsx';

const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function Weekdays({ value, onChange }) {
  return (
    <div className="seg" role="group" aria-label="Dias da semana">
      {DOW.map((d, i) => (
        <button type="button" key={d} aria-pressed={value.includes(i)} className={value.includes(i) ? 'on' : ''}
          onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : [...value, i].sort())}>{d}</button>
      ))}
    </div>
  );
}

function useSection(initial, save) {
  const [v, setV] = useState(initial);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setV(initial); setDirty(false); }, [JSON.stringify(initial)]);
  const set = (patch) => { setV((x) => ({ ...x, ...patch })); setDirty(true); };
  return [v, set, dirty, async () => { await save(v); setDirty(false); }];
}

function AgendaSection({ s, reload, toast }) {
  const [a, set, dirty, save] = useSection(s.agenda, async (v) => { await api.put('/api/settings', { agenda: v }); toast('Agenda salva.'); reload(); });
  return (
    <section className="card-box">
      <header><h2>Agenda de reuniões</h2><p>A IA oferece ao cliente só horários livres dentro deste expediente e já marca a reunião quando ele escolhe.</p></header>
      <div className="content">
        <Weekdays value={a.weekdays} onChange={(weekdays) => set({ weekdays })} />
        <div className="grid4">
          <label className="field"><span>Início</span><input className="input" type="time" value={a.start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label className="field"><span>Fim</span><input className="input" type="time" value={a.end} onChange={(e) => set({ end: e.target.value })} /></label>
          <label className="field"><span>Almoço de</span><input className="input" type="time" value={a.lunchStart || ''} onChange={(e) => set({ lunchStart: e.target.value })} /></label>
          <label className="field"><span>até</span><input className="input" type="time" value={a.lunchEnd || ''} onChange={(e) => set({ lunchEnd: e.target.value })} /></label>
          <label className="field"><span>Duração (min)</span><input className="input num" type="number" min={10} max={120} value={a.durationMin} onChange={(e) => set({ durationMin: Number(e.target.value) })} /></label>
          <label className="field"><span>Intervalo entre horários (min)</span><input className="input num" type="number" min={10} max={120} value={a.stepMin} onChange={(e) => set({ stepMin: Number(e.target.value) })} /></label>
          <label className="field"><span>Antecedência mínima (h)</span><input className="input num" type="number" min={0} max={72} value={a.minNoticeHours} onChange={(e) => set({ minNoticeHours: Number(e.target.value) })} /></label>
          <label className="field"><span>Até quantos dias à frente</span><input className="input num" type="number" min={1} max={30} value={a.horizonDays} onChange={(e) => set({ horizonDays: Number(e.target.value) })} /></label>
        </div>
        <label className="field"><span>Link fixo de videochamada (opcional)</span><input className="input" placeholder="https://meet.google.com/…" value={a.meetLink} onChange={(e) => set({ meetLink: e.target.value })} /></label>
        <div><button className="btn primary" disabled={!dirty} onClick={save}>Salvar agenda</button></div>
      </div>
    </section>
  );
}

function ProfileSection() {
  const { me, loadMe, refreshMeta, toast } = useStore();
  const [name, setName] = useState(me?.user?.name || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(me?.user?.name || ''); }, [me?.user?.name]);
  const dirty = name.trim() && name.trim() !== me?.user?.name;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await api.post('/api/auth/profile', { name: name.trim() }); await loadMe(); refreshMeta(); toast('Nome salvo.'); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="card-box" id="perfil">
      <header><h2>Seu nome</h2><p>É como você aparece no sistema e como se apresenta nas mensagens: "Meu nome é {name.trim() || '…'}, sou da …". Os leads, reuniões e o histórico que estavam no nome antigo passam para o novo.</p></header>
      <form className="content" onSubmit={save}>
        <label className="field"><span>Nome e sobrenome</span>
          <input className="input" value={name} maxLength={60} autoComplete="name" placeholder="Ex.: Gustavo Mendes" onChange={(e) => setName(e.target.value)} />
        </label>
        <div><button className="btn primary" disabled={!dirty || busy}>{busy ? 'Salvando…' : 'Salvar nome'}</button></div>
      </form>
    </section>
  );
}

function EmailSection() {
  const { me, loadMe, toast } = useStore();
  const codes = Boolean(me?.emailCodes);
  const [email, setEmail] = useState(me?.user?.email || '');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setEmail(me?.user?.email || ''); }, [me?.user?.email]);
  const dirty = email.trim().toLowerCase() !== (me?.user?.email || '');
  const go = async (fn) => { setBusy(true); try { await fn(); } catch (err) { toast(err.message); } finally { setBusy(false); } };
  const submit = (e) => {
    e.preventDefault();
    if (!codes) return go(async () => { await api.post('/api/auth/email', { email: email.trim() }); await loadMe(); toast('E-mail salvo.'); });
    if (!sentTo) return go(async () => { const r = await api.post('/api/auth/email/code', { email: email.trim() }); setSentTo(r.to); setCode(''); });
    go(async () => { await api.post('/api/auth/email', { email: sentTo, code }); setSentTo(''); setCode(''); await loadMe(); toast('E-mail confirmado.'); });
  };
  return (
    <section className="card-box" id="email">
      <header><h2>Seu e-mail</h2><p>É para onde vai o código quando você quiser trocar a senha ou esquecer a senha.{codes ? ' Para salvar, confirme o código que mandamos para o e-mail novo.' : ''}</p></header>
      <form className="content" onSubmit={submit}>
        <label className="field"><span>E-mail</span>
          <input className="input" type="email" value={email} maxLength={120} autoComplete="email" placeholder="voce@empresa.com" disabled={Boolean(sentTo)} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {sentTo && (
          <label className="field"><span>Código enviado para {sentTo}</span>
            <input className="input num" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" disabled={busy || (sentTo ? code.replace(/\D/g, '').length !== 6 : !dirty || !email.trim())}>
            {busy ? 'Aguarde…' : sentTo ? 'Confirmar e-mail' : codes ? 'Enviar código de confirmação' : 'Salvar e-mail'}
          </button>
          {sentTo && <button type="button" className="btn ghost" onClick={() => { setSentTo(''); setCode(''); }}>Cancelar</button>}
        </div>
      </form>
    </section>
  );
}

function PasswordSection() {
  const { me, toast, loadMe } = useStore();
  const codes = Boolean(me?.emailCodes);
  const hasEmail = Boolean(me?.user?.email);
  const useCode = codes && hasEmail;
  const [f, setF] = useState({ current: '', code: '', next: '', again: '' });
  const [sentTo, setSentTo] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (fn) => { setBusy(true); try { await fn(); } catch (err) { toast(err.message); } finally { setBusy(false); } };
  const sendCode = () => go(async () => { const r = await api.post('/api/auth/password/code'); setSentTo(r.to); });
  const submit = (e) => {
    e.preventDefault();
    if (f.next !== f.again) return toast('As duas senhas novas não são iguais.');
    go(async () => {
      await api.post('/api/auth/password', useCode ? { code: f.code, next: f.next } : { current: f.current, next: f.next });
      setF({ current: '', code: '', next: '', again: '' }); setSentTo(''); await loadMe(); toast('Senha trocada.');
    });
  };
  return (
    <section className="card-box" id="senha">
      <header><h2>Trocar a senha</h2><p>{useCode ? 'Por segurança, mandamos um código para o seu e-mail antes de trocar a senha.' : codes ? 'Cadastre seu e-mail acima para trocar a senha com um código enviado por e-mail.' : 'Use pelo menos 8 caracteres, misturando letras e números.'}</p></header>
      {useCode && !sentTo ? (
        <div className="content"><div><button className="btn primary" disabled={busy} onClick={sendCode}>{busy ? 'Enviando…' : `Enviar código para ${me.user.emailMasked}`}</button></div></div>
      ) : (codes && !hasEmail) ? null : (
        <form className="content" onSubmit={submit}>
          {useCode ? (
            <label className="field"><span>Código enviado para {sentTo}</span>
              <input className="input num" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus placeholder="000000" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
            </label>
          ) : (
            <label className="field"><span>Senha atual</span>
              <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required />
            </label>
          )}
          <label className="field"><span>Senha nova</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required />
          </label>
          <label className="field"><span>Repita a senha nova</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} required />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy}>{busy ? 'Salvando…' : 'Trocar a senha'}</button>
            {useCode && <button type="button" className="btn ghost" disabled={busy} onClick={sendCode}>Mandar outro código</button>}
          </div>
        </form>
      )}
    </section>
  );
}

const PHONE_OPTIONS = [
  { id: 'telefone', title: 'Celular e fixo (recomendado)', text: 'Padrão. Celular vai para a fila de WhatsApp; fixo vai para a lista "Só ligação". Empresas sem número e 0800 ficam de fora.' },
  { id: 'celular', title: 'Só empresas com celular (WhatsApp)', text: 'Só entra quem dá para chamar no WhatsApp. Fixos ficam de fora.' },
  { id: 'todos', title: 'Todas as empresas', text: 'Entram também as sem telefone (para visita ou e-mail).' },
];
function PhoneFilterSection({ s, reload, toast }) {
  const save = async (phoneFilter) => {
    try { await api.put('/api/settings', { phoneFilter }); toast('Salvo. Vale para as próximas buscas.'); reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <section className="card-box">
      <header><h2>Quais empresas entram no sistema</h2><p>Filtro aplicado em toda busca. Empresas sem número também deixam de aparecer nas listas.</p></header>
      <div className="content"><div className="choice" role="radiogroup" aria-label="Quais empresas entram">
        {PHONE_OPTIONS.map((o) => (
          <label key={o.id} className={s.phoneFilter === o.id ? 'on' : ''}>
            <input type="radio" name="phoneFilter" checked={s.phoneFilter === o.id} onChange={() => save(o.id)} />
            <span><b>{o.title}</b><small>{o.text}</small></span>
          </label>
        ))}
      </div></div>
    </section>
  );
}

function BusinessSection({ s, reload, toast, niches }) {
  const [mode, setMode] = useState(s.businessType);
  const [list, setList] = useState(s.cases || []);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setMode(s.businessType); setList(s.cases || []); setDirty(false); }, [s.businessType, JSON.stringify(s.cases)]);
  const edit = (i, patch) => { setList((l) => l.map((c, j) => (j === i ? { ...c, ...patch } : c))); setDirty(true); };
  const save = async () => {
    try { await api.put('/api/settings', { businessType: mode, cases: list }); toast('Salvo.'); reload(); }
    catch (e) { toast(e.message); }
  };
  return (
    <section className="card-box">
      <header><h2>O que esta conta vende</h2><p>Muda a abordagem, o roteiro de ligação, as objeções e o jeito de a IA conversar. O texto de "Informações da empresa" acompanha o modo, a não ser que você tenha escrito um próprio.</p></header>
      <div className="content">
        <div className="seg" role="group" aria-label="Tipo de negócio">
          <button type="button" aria-pressed={mode === 'agencia'} className={mode === 'agencia' ? 'on' : ''} onClick={() => { setMode('agencia'); setDirty(true); }}>Agência de marketing</button>
          <button type="button" aria-pressed={mode === 'tecnologia'} className={mode === 'tecnologia' ? 'on' : ''} onClick={() => { setMode('tecnologia'); setDirty(true); }}>Sites, automações e sistemas</button>
        </div>
        <p className="faint hint" style={{ margin: 0 }}>
          {{ agencia: 'Para agências de marketing que buscam clientes para tráfego pago, Google e redes sociais.',
            tecnologia: 'Para quem vende site, automação e sistema: a conversa é sobre o problema que mais toma tempo da empresa.' }[mode]}
        </p>
        <div>
          <div className="field" style={{ marginBottom: 6 }}><span>Cases da agência</span></div>
          <p className="faint hint" style={{ margin: '0 0 10px' }}>Resultados reais de clientes da agência. A IA cita o case do mesmo segmento (ou do grupo mais próximo) sem mudar nenhum número. Sem cases, ela não cita cliente nem resultado.</p>
          {list.map((c, i) => (
            <div className="case-row" key={i}>
              <select className="select" value={c.niche} onChange={(e) => edit(i, { niche: e.target.value })} aria-label="Segmento do case">
                <option value="">Qualquer segmento</option>
                {niches.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
              </select>
              <input className="input" placeholder="Cliente (ex.: Clínica Sorriso, Barra)" value={c.title} onChange={(e) => edit(i, { title: e.target.value })} aria-label="Cliente" />
              <input className="input" placeholder="Resultado (ex.: de 9º para 2º no Maps em 60 dias)" value={c.result} onChange={(e) => edit(i, { result: e.target.value })} aria-label="Resultado" />
              <button type="button" className="btn ghost icon" onClick={() => { setList((l) => l.filter((_, j) => j !== i)); setDirty(true); }} aria-label="Remover case"><Trash2 size={15} strokeWidth={1.75} /></button>
            </div>
          ))}
          <button type="button" className="btn sm ghost" onClick={() => { setList((l) => [...l, { niche: '', title: '', result: '' }]); setDirty(true); }}><Plus size={14} strokeWidth={1.75} />Adicionar case</button>
        </div>
        <div><button className="btn primary" disabled={!dirty} onClick={save}>Salvar</button></div>
      </div>
    </section>
  );
}

function CadenceSection({ s, reload, toast }) {
  const [c, set, dirty, save] = useSection(s.cadence, async (v) => { await api.put('/api/settings', { cadence: v }); toast('Cadência salva.'); reload(); });
  const [preview, setPreview] = useState(null);
  useEffect(() => { api.get('/api/cadence/preview').then(setPreview).catch(() => {}); }, [JSON.stringify(s.cadence)]);
  const setStep = (i, patch) => set({ steps: c.steps.map((st, j) => (j === i ? { ...st, ...patch } : st)) });
  return (
    <section className="card-box">
      <header>
        <h2>Follow-up automático</h2>
        <p>Quem recebeu a primeira mensagem e não respondeu ganha lembretes automáticos. Para na hora em que o cliente responde ou pede para parar. Respeita o horário e os limites de envio abaixo.</p>
      </header>
      <div className="content">
        <label className="ai-toggle"><Switch checked={c.enabled} onChange={(enabled) => set({ enabled })} label="Ligar follow-up automático" /><span>{c.enabled ? 'Ligado' : 'Desligado'}{preview?.due ? ` · ${preview.due} ${preview.due === 1 ? 'lead' : 'leads'} com follow-up vencido` : ''}</span></label>
        {c.steps.map((st, i) => (
          <div className="cad-step" key={i}>
            <label className="field" style={{ width: 120 }}><span>Dias depois</span><input className="input num" type="number" min={1} max={30} value={st.days} onChange={(e) => setStep(i, { days: Number(e.target.value) })} /></label>
            <label className="field" style={{ flex: 1 }}><span>Mensagem {i + 1}</span><textarea className="textarea" rows={2} value={st.text} onChange={(e) => setStep(i, { text: e.target.value })} /></label>
            <button className="btn ghost icon sm" title="Remover" onClick={() => set({ steps: c.steps.filter((_, j) => j !== i) })}><Trash2 size={14} strokeWidth={1.75} /></button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {c.steps.length < 5 && <button className="btn ghost" onClick={() => set({ steps: [...c.steps, { days: (c.steps.at(-1)?.days || 2) + 3, text: '' }] })}><Plus size={14} strokeWidth={1.75} />Adicionar etapa</button>}
          <button className="btn ghost" onClick={() => set({ steps: s.cadenceDefaults.steps })}>Voltar ao padrão</button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" disabled={!dirty} onClick={save}>Salvar cadência</button>
        </div>
        <p className="faint" style={{ fontSize: 12, margin: 0 }}>Variáveis: {'{nome}'} (nome curto da empresa), {'{empresa_curta}'} (“ na Clínica X”), {'{segmento}'}, {'{solucao}'} (exemplo de solução do segmento), {'{vendedor}'}, {'{empresa}'} (sua empresa). Os dias contam a partir da última mensagem enviada.</p>
        {preview?.steps?.[0]?.example && <p className="faint" style={{ fontSize: 12, margin: 0 }}>Exemplo da mensagem 1: “{preview.steps[0].example}”</p>}
      </div>
    </section>
  );
}

function LimitsSection({ s, reload, toast }) {
  const [l, set, dirty, save] = useSection(s.sendLimits, async (v) => { await api.put('/api/settings', { sendLimits: v }); toast('Limites salvos.'); reload(); });
  return (
    <section className="card-box">
      <header><h2>Proteção do número</h2><p>O WhatsApp bloqueia números que mandam muitas primeiras mensagens seguidas. Estas travas valem para o que o app inicia (abordagens e follow-ups). Respostas a quem escreveu não têm limite.</p></header>
      <div className="content">
        <Weekdays value={l.weekdays} onChange={(weekdays) => set({ weekdays })} />
        <div className="grid4">
          <label className="field"><span>Enviar a partir de</span><input className="input" type="time" value={l.start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label className="field"><span>até</span><input className="input" type="time" value={l.end} onChange={(e) => set({ end: e.target.value })} /></label>
          <label className="field"><span>Primeiras msgs por hora</span><input className="input num" type="number" min={1} max={60} value={l.firstPerHour} onChange={(e) => set({ firstPerHour: Number(e.target.value) })} /></label>
          <label className="field"><span>Primeiras msgs por dia</span><input className="input num" type="number" min={1} max={300} value={l.firstPerDay} onChange={(e) => set({ firstPerDay: Number(e.target.value) })} /></label>
          <label className="field"><span>Follow-ups por dia</span><input className="input num" type="number" min={0} max={300} value={l.followupPerDay} onChange={(e) => set({ followupPerDay: Number(e.target.value) })} /></label>
          <label className="field"><span>Intervalo mínimo (s)</span><input className="input num" type="number" min={10} max={600} value={l.minGapSec} onChange={(e) => set({ minGapSec: Number(e.target.value) })} /></label>
          <label className="field"><span>Aquecimento (dias)</span><input className="input num" type="number" min={0} max={60} value={l.warmupDays} onChange={(e) => set({ warmupDays: Number(e.target.value) })} /></label>
          <label className="field"><span>Msgs no 1º dia</span><input className="input num" type="number" min={1} max={100} value={l.warmupStart} onChange={(e) => set({ warmupStart: Number(e.target.value) })} /></label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" disabled={!dirty} onClick={save}>Salvar limites</button>
          <button className="btn ghost" onClick={() => set(s.sendLimitsDefaults)}>Valores recomendados</button>
        </div>
      </div>
    </section>
  );
}

function DncSection({ isAdmin, toast }) {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ phone: '', name: '' });
  const load = () => api.get('/api/dnc').then(setList).catch(() => {});
  useEffect(() => { load(); }, []);
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/api/dnc', { ...f, reason: 'Adicionado manualmente' }); setF({ phone: '', name: '' }); toast('Adicionado à lista de não contatar.'); load(); } catch (err) { toast(err.message); }
  };
  return (
    <section className="card-box">
      <header><h2>Lista de não contatar</h2><p>Quem pede para não receber mensagens entra aqui sozinho (a IA e o app detectam). Vale para todas as contas: nenhum número volta a falar com essa pessoa, e buscas futuras já trazem o lead como descartado (LGPD).</p></header>
      <div className="content">
        <form style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }} onSubmit={add}>
          <input className="input" placeholder="Telefone ou CNPJ" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required aria-label="Telefone ou CNPJ" />
          <input className="input" placeholder="Nome (opcional)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-label="Nome" />
          <button className="btn"><Ban size={14} strokeWidth={1.75} />Adicionar</button>
        </form>
        <div className="dnc-list">
          {list.slice(0, 200).map((d) => (
            <div className="seller-row dnc-row" key={d.id}>
              <span className="num">{d.phone_key ? `(${d.phone_key.slice(0, 2)}) …${d.phone_key.slice(-4)}` : d.cnpj}</span>
              <span className="muted" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name || '—'} · {d.reason}</span>
              <span className="faint">{d.account || ''} · {relTime(d.at)}</span>
              {isAdmin && <button className="btn ghost sm icon" title="Tirar da lista" onClick={async () => { if (window.confirm('Tirar da lista de não contatar? Só faça isso se a pessoa pediu para voltar a receber mensagens.')) { await api.del(`/api/dnc/${d.id}`); load(); } }}><Trash2 size={14} strokeWidth={1.75} /></button>}
            </div>
          ))}
          {!list.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Ninguém na lista.</p>}
        </div>
      </div>
    </section>
  );
}

export default function Settings() {
  const { meta, refreshMeta, seller, toast, isAdmin, me } = useStore();
  const [s, setS] = useState(null);
  const [company, setCompany] = useState('');

  const load = () => api.get('/api/settings').then((r) => { setS(r); setCompany(r.company); });
  useEffect(() => { load(); }, [me?.account?.id]);


  const mySeller = (meta?.sellers || []).find((v) => v.name === seller);
  const saveCapacity = async (name, capacity) => { try { await api.post('/api/sellers', { name, capacity }); refreshMeta(); toast('Capacidade salva.'); } catch (e) { toast(e.message); } };

  return (
    <>
      <div className="page-head"><h1>Configurações</h1><span className="sub">{isAdmin ? `Você está configurando a conta ${me?.account?.name || ''}. Algumas configurações valem para todas as contas.` : `Conta ${me?.account?.name || ''}`}</span></div>
      <div className="page-body">
        <div className="settings">
          <ProfileSection />
          <EmailSection />
          <PasswordSection />
          {isAdmin && s && <BrandEditor settings={s} reload={load} />}
          {s && <WhatsAppSettings settings={s} reload={load} />}

          <section className="card-box">
            <header><h2>{isAdmin ? 'Capacidade do time' : 'Sua capacidade diária'}</h2><p>Quantas abordagens por dia cada pessoa faz. A fila de hoje respeita esse número e joga o excedente para os próximos dias. Os logins são criados em Administração.</p></header>
            <div className="content">
              {(isAdmin ? meta?.sellers || [] : mySeller ? [mySeller] : []).map((v) => (
                <div className="seller-row" key={v.id}>
                  <span className="avatar" style={{ background: avatarColor(v.name) }}>{initials(v.name)}</span>
                  <span>{v.name}{v.name === seller && <span className="faint"> · você</span>}</span>
                  <input className="input num" style={{ width: 90 }} type="number" min={1} max={200} defaultValue={v.capacity} key={`${v.id}-${v.capacity}`} onBlur={(e) => Number(e.target.value) !== v.capacity && saveCapacity(v.name, Number(e.target.value))} aria-label={`Abordagens por dia de ${v.name}`} />
                  <span className="muted">por dia</span>
                </div>
              ))}
            </div>
          </section>

          {isAdmin && s && (
            <>
              <BusinessSection s={s} reload={load} toast={toast} niches={meta?.niches || []} />
              <PhoneFilterSection s={s} reload={load} toast={toast} />
              <AgendaSection s={s} reload={load} toast={toast} />
              <CadenceSection s={s} reload={load} toast={toast} />
              <LimitsSection s={s} reload={load} toast={toast} />


              <RfbImport />

            </>
          )}

          <DncSection isAdmin={isAdmin} toast={toast} />
        </div>
      </div>
    </>
  );
}
