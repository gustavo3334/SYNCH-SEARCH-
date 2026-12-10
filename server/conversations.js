// Liga o WhatsApp aos leads: grava a conversa e, com a IA ligada, responde sozinho.
// Tudo aqui roda dentro do contexto de uma conta (tenant.js): cada conta tem os próprios leads e o próprio número.
import { companyName } from './brand.js';
import { db, getSetting, setSetting } from './db.js';
import { currentAccount, withAccount } from './tenant.js';
import { classifyPhone } from './scoring.js';
import { bus, setIncomingHandler, sendText, resolveJid, markRead, waStatus } from './whatsapp.js';
import { nextReply, aiReady, friendlyError, NO_QUOTA, HANDOFF_PREFIX, describeMedia } from './agent.js';
import { phoneKey, isBlocked, isOptOut, addDnc } from './dnc.js';
import { checkSend, recordSend } from './guard.js';
import { offerSlots, humanSlot, isSlotFree, bookMeeting, localKey } from './schedule.js';
import { cadencePending } from './cadence-config.js';

const DEBOUNCE_MS = 9_000;           // cliente costuma mandar várias mensagens seguidas
const MAX_AI_PER_DAY = 25;           // trava de segurança por lead
const timers = new Map();            // "conta:lead" -> timeout da próxima resposta
const running = new Set();           // "conta:lead" com resposta sendo gerada
const retryCount = new Map();        // "conta:lead" -> tentativas seguidas por sobrecarga
export const SILENT_DAYS = 5;        // sem resposta do cliente por mais que isso: lead perdido
const SILENT_PREFIX = 'Sem resposta do cliente';
const OPT_OUT_REPLY = 'Tudo bem, desculpe o incômodo. Você não vai mais receber mensagens nossas.';

const k = (businessId) => `${currentAccount()}:${businessId}`;
const jidDigits = (jid) => (jid || '').split('@')[0].split(':')[0];

function logEvent(id, who, type, detail = null) {
  db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(id, who, type, detail);
}

function saveMessage(businessId, { direction, author, text, waId = null }) {
  const r = db.prepare('INSERT OR IGNORE INTO messages(business_id, direction, author, text, wa_id) VALUES(?,?,?,?,?)')
    .run(businessId, direction, author, text, waId);
  if (!r.changes) return null;
  const msg = db.prepare('SELECT id, direction, author, text, at FROM messages WHERE id = ?').get(Number(r.lastInsertRowid));
  bus.emit('message', { accountId: currentAccount(), businessId, message: msg });
  return msg;
}

const parseJson = (s) => { try { return JSON.parse(s); } catch { return null; } };

export function aiInfo(row) {
  return { enabled: Boolean(row.ai_enabled), state: row.ai_state || null, jid: row.wa_jid || null, summary: parseJson(row.ai_summary) };
}

function emitLead(id) {
  const row = db.prepare('SELECT id, ai_enabled, ai_state, ai_summary, wa_jid, status FROM businesses WHERE id = ?').get(id);
  if (row) bus.emit('lead', { accountId: currentAccount(), businessId: id, ai: aiInfo(row), status: row.status });
}

/** Acha o lead dono de uma conversa. Só conversas de leads: o resto do WhatsApp é ignorado. */
function findLead(jid, pnJid, { anyLead = false } = {}) {
  const byJid = db.prepare('SELECT * FROM businesses WHERE wa_jid IN (?, ?) LIMIT 1').get(jid, pnJid || jid);
  if (byJid) return byJid;
  const key = phoneKey(jidDigits(pnJid));
  if (!key) return null;
  // No modo normal, só procura entre leads com a IA ligada ou já abordados pelo app.
  const rows = db.prepare(`SELECT * FROM businesses WHERE phone IS NOT NULL ${anyLead ? '' : "AND (ai_enabled = 1 OR status NOT IN ('novo','descartado'))"}`).all();
  return rows.find((r) => phoneKey(classifyPhone(r.phone).digits) === key) || null;
}

// ---------- modo "atender todos os números" ----------
export function answerAll() { return Boolean(getSetting('aiAnswerAll', false)); }
export function ignoredNumbers() { const v = getSetting('aiIgnore', []); return Array.isArray(v) ? v : []; }
function isIgnored(pnJid) {
  const key = phoneKey(jidDigits(pnJid));
  return Boolean(key) && ignoredNumbers().some((n) => phoneKey(n) === key);
}

const fmtPhone = (d) => {
  const l = d.startsWith('55') ? d.slice(2) : d;
  return l.length === 11 ? `(${l.slice(0, 2)}) ${l.slice(2, 7)}-${l.slice(7)}` : l.length === 10 ? `(${l.slice(0, 2)}) ${l.slice(2, 6)}-${l.slice(6)}` : `+${d}`;
};

/** Contato novo que mandou mensagem: vira um lead "entrada" com a IA ligada. */
function createInbound(jid, pnJid, pushName) {
  const digits = pnJid ? jidDigits(pnJid) : null;
  const phone = digits ? fmtPhone(digits) : null;
  const name = (pushName || '').trim().slice(0, 80) || (phone ? `Contato ${phone}` : 'Contato do WhatsApp');
  const id = Number(db.prepare(`INSERT INTO businesses(name, phone, phone_kind, wa_jid, status, ai_enabled, inbound, sources, category, contacted_at, replied_at)
    VALUES(?, ?, 'mobile', ?, 'respondeu', 1, 1, '["whatsapp"]', 'Chamou no WhatsApp', datetime('now'), datetime('now'))`).run(name, phone, jid).lastInsertRowid);
  logEvent(id, 'WhatsApp', 'ia', 'contato novo chamou no WhatsApp; a IA está atendendo');
  return db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
}

/** Troca "[áudio]" e "[imagem]" pelo que foi dito/mostrado, quando a IA está configurada. */
async function mediaText(media, fallback) {
  if (!media || !aiReady()) return fallback;
  try {
    const buf = await media.download();
    const out = await describeMedia(buf, media);
    if (!out) return fallback;
    return media.kind === 'audio' ? `[transcrição do áudio] ${out}` : `[imagem: ${out}]${media.caption ? ` ${media.caption}` : ''}`;
  } catch (e) {
    console.warn('[ia] não consegui ler a mídia:', e.message);
    return fallback;
  }
}

async function onIncoming({ id, fromMe, jid, pnJid, text, pushName, media = null }) {
  const all = answerAll();
  if (all && isIgnored(pnJid)) return; // número pessoal que você pediu para a IA não atender
  let lead = findLead(jid, pnJid, { anyLead: all });
  if (!lead) {
    if (!all || fromMe || isBlocked({ jid: pnJid })) return;
    lead = createInbound(jid, pnJid, pushName);
  } else if (all && !fromMe && !lead.ai_enabled && !lead.ai_manual_off && !lead.ai_state && lead.status !== 'descartado' && !lead.dnc) {
    // Modo "todos": liga a IA, a não ser que alguém tenha desligado nesse contato ou ela tenha passado para um humano.
    db.prepare('UPDATE businesses SET ai_enabled = 1 WHERE id = ?').run(lead.id);
    logEvent(lead.id, 'IA', 'ia', 'ligou sozinha (modo atender todos os números)');
    lead = { ...lead, ai_enabled: 1 };
  }
  if (lead.wa_jid !== jid) db.prepare('UPDATE businesses SET wa_jid = ? WHERE id = ?').run(jid, lead.id);

  if (fromMe) {
    // Mensagem enviada por nós. Se não foi o app (já gravada pelo wa_id), foi alguém digitando no celular.
    await new Promise((r) => setTimeout(r, 1500));
    if (db.prepare('SELECT 1 FROM messages WHERE wa_id = ?').get(id)) return;
    saveMessage(lead.id, { direction: 'out', author: lead.owner || 'vendedor', text, waId: id });
    db.prepare(`UPDATE businesses SET first_contact_at = COALESCE(first_contact_at, datetime('now')) WHERE id = ?`).run(lead.id);
    // Um humano respondeu pelo celular. A IA continua ligada: ela não responde em cima dele
    // (só responde mensagem do cliente) e lê o que o vendedor disse para seguir a mesma linha.
    clearTimeout(timers.get(k(lead.id))); timers.delete(k(lead.id));
    if (lead.ai_state?.startsWith(HANDOFF_PREFIX)) setState(lead.id, null); // o vendedor já assumiu o que foi pedido
    return;
  }

  const fullText = media ? await mediaText(media, text) : text;
  const msg = saveMessage(lead.id, { direction: 'in', author: 'cliente', text: fullText, waId: id });
  if (!msg) return;
  db.prepare(`UPDATE businesses SET replied_at = COALESCE(replied_at, datetime('now')) WHERE id = ?`).run(lead.id);

  // Pedido de "não me mande mais mensagens": entra na lista de não contatar de todas as contas.
  if (lead.dnc || isOptOut(fullText)) {
    if (!lead.dnc) {
      addDnc({ phone: pnJid ? jidDigits(pnJid) : lead.phone, cnpj: lead.cnpj, name: lead.name, reason: `Pediu no WhatsApp: "${fullText.slice(0, 120)}"`, accountId: currentAccount(), who: 'WhatsApp' });
      db.prepare(`UPDATE businesses SET status = CASE WHEN status = 'ganho' THEN status ELSE 'perdido' END, loss_reason = COALESCE(loss_reason, 'nao_contatar'),
        closed_at = COALESCE(closed_at, datetime('now')), ai_state = 'Pediu para não ser contatado: entrou na lista de não contatar.' WHERE id = ?`).run(lead.id);
      logEvent(lead.id, 'WhatsApp', 'dnc', 'cliente pediu para não receber mais mensagens');
      // Uma única confirmação educada, se a IA estava atendendo.
      if (lead.ai_enabled && waStatus().status === 'open') {
        try { const waId = await sendText(jid, OPT_OUT_REPLY); saveMessage(lead.id, { direction: 'out', author: 'ia', text: OPT_OUT_REPLY, waId }); } catch { /* segue */ }
      }
      emitLead(lead.id);
    }
    return;
  }

  if (lead.status === 'perdido' && lead.ai_state?.startsWith(SILENT_PREFIX)) {
    // Estava perdido só por silêncio e o cliente voltou: reabre a negociação.
    db.prepare(`UPDATE businesses SET status = 'respondeu', closed_at = NULL, loss_reason = NULL, ai_state = NULL, updated_at = datetime('now') WHERE id = ?`).run(lead.id);
    logEvent(lead.id, 'WhatsApp', 'status', 'perdido → respondeu (cliente voltou a responder)');
    emitLead(lead.id);
  } else if (['novo', 'contatado'].includes(lead.status)) {
    db.prepare(`UPDATE businesses SET status = 'respondeu', contacted_at = COALESCE(contacted_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`).run(lead.id);
    logEvent(lead.id, 'WhatsApp', 'status', `${lead.status} → respondeu`);
    emitLead(lead.id);
  }
  if (lead.ai_enabled) { markRead(jid, id); schedule(lead.id); }
}

/** Fecha o lead como perdido (ganho, perdido e descartado não mudam). */
function markLost(businessId, reason, aiState, lossReason = null) {
  const row = db.prepare('SELECT status FROM businesses WHERE id = ?').get(businessId);
  if (!row || ['ganho', 'perdido', 'descartado'].includes(row.status)) return false;
  db.prepare(`UPDATE businesses SET status = 'perdido', closed_at = datetime('now'), updated_at = datetime('now'), ai_state = COALESCE(?, ai_state), loss_reason = COALESCE(?, loss_reason) WHERE id = ?`)
    .run(aiState ?? null, lossReason, businessId);
  logEvent(businessId, 'IA', 'status', `${row.status} → perdido (${reason})`);
  emitLead(businessId);
  return true;
}

/**
 * Conversas em que a última mensagem é nossa e o cliente não responde há mais de SILENT_DAYS dias
 * viram "perdido". Reunião marcada não entra: ali o silêncio é esperado. Lead com follow-up
 * automático ainda pendente também não: a cadência ainda vai tentar.
 */
export function sweepSilent(days = SILENT_DAYS) {
  const rows = db.prepare(`
    SELECT b.id, b.cadence_step, b.cadence_off, b.replied_at FROM businesses b
    JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE business_id = b.id)
    WHERE b.status IN ('contatado', 'respondeu', 'proposta') AND m.direction = 'out' AND m.at <= datetime('now', ?)`).all(`-${days} days`);
  let n = 0;
  for (const r of rows) {
    if (cadencePending(r)) continue;
    if (markLost(r.id, `${days}+ dias sem resposta`, `${SILENT_PREFIX} há mais de ${days} dias: marcado como perdido. Se ele responder, volta para Respondeu.`, 'sem_resposta')) n++;
  }
  if (n) console.log(`[ia conta ${currentAccount()}] ${n} lead(s) marcados como perdidos por ${days}+ dias sem resposta`);
  return n;
}

function schedule(businessId, delay = DEBOUNCE_MS) {
  const key = k(businessId);
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => { timers.delete(key); reply(businessId).catch((e) => console.error('[ia]', e)); }, delay));
  timers.get(key).unref?.();
}

function pauseAi(businessId, reason) {
  clearTimeout(timers.get(k(businessId)));
  timers.delete(k(businessId));
  db.prepare('UPDATE businesses SET ai_enabled = 0, ai_state = ? WHERE id = ?').run(reason, businessId);
  logEvent(businessId, 'IA', 'ia', `pausou: ${reason}`);
  emitLead(businessId);
}

/** Avisa o vendedor no WhatsApp pessoal dele quando a conversa precisa de um humano. */
async function notifySeller(lead, reason, summary) {
  const text = [`🔔 ${lead.name} precisa de você: ${reason}.`, summary ? `Resumo: ${summary}` : null, lead.phone ? `Telefone: ${lead.phone}` : null].filter(Boolean).join('\n');
  await notifyOwner(text);
}

/** Manda um aviso para o WhatsApp pessoal do vendedor (número de aviso da conta). */
export async function notifyOwner(text) {
  const raw = String(getSetting('notifyNumber', '') || '').replace(/\D/g, '');
  if (raw.length < 10 || waStatus().status !== 'open') return false;
  try {
    const phone = classifyPhone(raw);
    const jid = await resolveJid(phone.digits || raw);
    if (!jid) return false;
    await sendText(jid, text, { typing: false });
    return true;
  } catch (e) { console.warn('[aviso] envio ao vendedor falhou:', e.message); return false; }
}

function currentMeeting(businessId) {
  const m = db.prepare(`SELECT starts_at FROM meetings WHERE business_id = ? AND status = 'marcada' AND starts_at >= ? ORDER BY starts_at LIMIT 1`).get(businessId, localKey(new Date()));
  return m ? humanSlot(m.starts_at) : null;
}

async function reply(businessId) {
  const key = k(businessId);
  if (running.has(key)) { schedule(businessId, 4000); return; }
  const lead = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId);
  if (!lead?.ai_enabled || !lead.wa_jid || lead.dnc) return;
  const history = db.prepare('SELECT direction, author, text FROM messages WHERE business_id = ? ORDER BY id').all(businessId);
  if (!history.length || history[history.length - 1].direction !== 'in') return; // nada novo do cliente
  if (waStatus().status !== 'open') return; // responde quando reconectar (resumePending)
  if (!aiReady()) { setState(businessId, 'Falta a chave do Google Gemini em Configurações. A IA não respondeu.'); return; }
  const today = db.prepare(`SELECT COUNT(*) n FROM messages WHERE business_id = ? AND author = 'ia' AND at >= datetime('now','-1 day')`).get(businessId).n;
  if (today >= MAX_AI_PER_DAY) { pauseAi(businessId, `A IA já mandou ${MAX_AI_PER_DAY} mensagens hoje nesta conversa.`); return; }

  running.add(key);
  try {
    const audit = parseJson(lead.audit || 'null');
    const slots = offerSlots().map((s) => ({ key: s, label: humanSlot(s) }));
    const out = await nextReply({ ...lead, audit }, history, { company: companyName(), seller: lead.owner, slots, meeting: currentMeeting(businessId) });
    // O cliente pode ter escrito de novo enquanto a IA pensava: responde tudo de uma vez depois.
    const last = db.prepare('SELECT direction FROM messages WHERE business_id = ? ORDER BY id DESC LIMIT 1').get(businessId);
    const still = db.prepare('SELECT ai_enabled FROM businesses WHERE id = ?').get(businessId);
    if (!still?.ai_enabled) return;
    if (out.reply && last?.direction === 'in' && history.length === db.prepare('SELECT COUNT(*) n FROM messages WHERE business_id = ?').get(businessId).n) {
      const waId = await sendText(lead.wa_jid, out.reply);
      saveMessage(businessId, { direction: 'out', author: 'ia', text: out.reply, waId });
    } else if (out.reply) {
      schedule(businessId, 2000);
      return;
    }
    if (out.summary) db.prepare('UPDATE businesses SET ai_summary = ? WHERE id = ?').run(JSON.stringify({ text: out.summary, at: new Date().toISOString() }), businessId);

    let handoff = out.handoff;
    let reason = out.handoff_reason || 'o cliente precisa de um humano';
    if (out.meeting_slot) {
      if (isSlotFree(out.meeting_slot)) {
        bookMeeting(businessId, out.meeting_slot, { who: 'IA' });
        reason = `reunião marcada para ${humanSlot(out.meeting_slot)}`;
        handoff = true;
      } else {
        handoff = true;
        reason = `o cliente escolheu ${humanSlot(out.meeting_slot)}, mas o horário não está livre. Combine outro com ele`;
      }
    } else if (out.stage === 'reuniao' && ['novo', 'contatado', 'respondeu'].includes(lead.status)) {
      db.prepare(`UPDATE businesses SET status = 'reuniao', updated_at = datetime('now') WHERE id = ?`).run(businessId);
      logEvent(businessId, 'IA', 'status', `${lead.status} → reuniao`);
    }
    if (out.opt_out) {
      addDnc({ phone: jidDigits(lead.wa_jid) || lead.phone, cnpj: lead.cnpj, name: lead.name, reason: 'Pediu para não receber mensagens (detectado pela IA)', accountId: currentAccount(), who: 'IA' });
    }
    if (out.stage === 'sem_interesse') {
      markLost(businessId, 'cliente sem interesse', null, out.opt_out ? 'nao_contatar' : out.loss_reason || 'sem_necessidade');
      pauseAi(businessId, out.opt_out ? 'Pediu para não ser contatado: entrou na lista de não contatar.' : 'O cliente disse que não tem interesse: marcado como perdido. A IA se despediu e parou.');
    } else if (handoff) {
      // Avisa o vendedor, mas a IA continua atendendo: o cliente nunca fica sem resposta.
      const isNew = !lead.ai_state?.startsWith(HANDOFF_PREFIX);
      setState(businessId, `${HANDOFF_PREFIX}${reason.charAt(0).toLowerCase()}${reason.slice(1).replace(/\.$/, '')}. A IA continua respondendo até você assumir.`);
      logEvent(businessId, 'IA', 'ia', `chamou o vendedor: ${reason}`);
      if (isNew || out.meeting_slot) notifySeller(lead, reason, out.summary);
    } else if (!lead.ai_state?.startsWith(HANDOFF_PREFIX)) setState(businessId, null); // o aviso ao vendedor fica até ele agir
    retryCount.delete(key);
    emitLead(businessId);
  } catch (e) {
    console.error('[ia] falhou:', e.message);
    const msg = friendlyError(e);
    // Sobrecarga é passageira: tenta de novo em 1 minuto (até 5 vezes) para o cliente não ficar sem resposta.
    if (/sobrecarregad/.test(msg) && (retryCount.get(key) || 0) < 5) {
      retryCount.set(key, (retryCount.get(key) || 0) + 1);
      schedule(businessId, 60_000);
    }
    setState(businessId, (msg === NO_QUOTA || /sobrecarregad|instável/.test(msg)) ? msg : `A IA não conseguiu responder (${msg.slice(0, 120)}). Vai tentar de novo na próxima mensagem.`);
  } finally {
    running.delete(key);
  }
}

function setState(businessId, text) {
  db.prepare('UPDATE businesses SET ai_state = ? WHERE id = ?').run(text, businessId);
  emitLead(businessId);
}

export async function jidFor(lead) {
  if (lead.wa_jid) return lead.wa_jid;
  const phone = classifyPhone(lead.phone);
  if (phone.kind !== 'mobile') throw new Error('Este lead não tem celular cadastrado.');
  const jid = await resolveJid(phone.digits);
  if (!jid) throw new Error('Esse número não tem WhatsApp.');
  db.prepare('UPDATE businesses SET wa_jid = ? WHERE id = ?').run(jid, lead.id);
  return jid;
}

const hasOutbound = (businessId) => Boolean(db.prepare(`SELECT 1 FROM messages WHERE business_id = ? AND direction = 'out' LIMIT 1`).get(businessId));

/** Mensagem escrita por um vendedor no app. A primeira mensagem a um lead passa pelas travas de envio. */
export async function sendFromApp(businessId, text, who, { variant = null } = {}) {
  const lead = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId);
  if (!lead) throw new Error('Lead não encontrado.');
  if (lead.dnc || isBlocked({ phone: lead.phone, cnpj: lead.cnpj, jid: lead.wa_jid })) throw new Error('Este contato pediu para não receber mensagens (lista de não contatar).');
  const first = !hasOutbound(businessId) && !lead.inbound && !lead.replied_at;
  if (first) {
    const g = checkSend('first');
    if (!g.ok) throw new Error(g.reason);
  }
  const jid = await jidFor(lead);
  const waId = await sendText(jid, text, { typing: false });
  const msg = saveMessage(businessId, { direction: 'out', author: who || lead.owner || 'vendedor', text, waId });
  if (first) {
    recordSend('first', businessId);
    db.prepare(`UPDATE businesses SET first_contact_at = COALESCE(first_contact_at, datetime('now')), variant = COALESCE(?, variant) WHERE id = ?`).run(variant, businessId);
  }
  if (lead.status === 'novo') {
    db.prepare(`UPDATE businesses SET status = 'contatado', contacted_at = COALESCE(contacted_at, datetime('now')), owner = COALESCE(owner, ?), updated_at = datetime('now') WHERE id = ?`).run(who, businessId);
    logEvent(businessId, who, 'status', 'novo → contatado');
  }
  logEvent(businessId, who, 'whatsapp', null);
  if (lead.ai_state?.startsWith(HANDOFF_PREFIX)) db.prepare('UPDATE businesses SET ai_state = NULL WHERE id = ?').run(businessId); // o vendedor já agiu
  emitLead(businessId);
  return msg;
}

/** Envio automático (cadência de follow-up). Quem chama já conferiu as travas. */
export async function sendAutomated(businessId, text, author = 'cadencia') {
  const lead = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId);
  if (!lead || lead.dnc) throw new Error('Lead indisponível.');
  const jid = await jidFor(lead);
  const waId = await sendText(jid, text);
  saveMessage(businessId, { direction: 'out', author, text, waId });
  emitLead(businessId);
}

export function setAi(businessId, enabled, who) {
  const lead = db.prepare('SELECT * FROM businesses WHERE id = ?').get(businessId);
  if (!lead) throw new Error('Lead não encontrado.');
  if (enabled && lead.dnc) throw new Error('Este contato está na lista de não contatar.');
  if (enabled && classifyPhone(lead.phone).kind !== 'mobile' && !lead.wa_jid) throw new Error('Este lead não tem celular cadastrado para WhatsApp.');
  db.prepare('UPDATE businesses SET ai_enabled = ?, ai_manual_off = ?, ai_state = NULL WHERE id = ?').run(enabled ? 1 : 0, enabled ? 0 : 1, businessId);
  logEvent(businessId, who, 'ia', enabled ? 'ligou a IA' : 'desligou a IA');
  if (enabled) schedule(businessId, 1500); // se o cliente já tinha escrito, responde agora
  else { clearTimeout(timers.get(k(businessId))); timers.delete(k(businessId)); }
  emitLead(businessId);
}

export function listMessages(businessId) {
  return db.prepare('SELECT id, direction, author, text, at FROM messages WHERE business_id = ? ORDER BY id DESC LIMIT 200').all(businessId).reverse();
}

export function aiSummary() {
  return db.prepare('SELECT COUNT(*) n FROM businesses WHERE ai_enabled = 1').get().n;
}

/** Quando o WhatsApp (re)conecta, responde quem escreveu enquanto estava fora. */
function resumePending() {
  const rows = db.prepare(`
    SELECT b.id FROM businesses b
    WHERE b.ai_enabled = 1 AND b.wa_jid IS NOT NULL AND b.dnc = 0
      AND (SELECT direction FROM messages m WHERE m.business_id = b.id ORDER BY m.id DESC LIMIT 1) = 'in'`).all();
  rows.forEach((r, i) => schedule(r.id, 3000 + i * 4000));
}

export const _onIncoming = onIncoming; // para testes
setIncomingHandler((m) => { onIncoming(m).catch((e) => console.error('[whatsapp]', e)); });
bus.on('status', (s) => {
  if (s.status !== 'open' || s.accountId == null) return;
  withAccount(s.accountId, () => {
    // Data do pareamento: base do "aquecimento" do número (poucas mensagens nos primeiros dias).
    if (!getSetting('waPairedAt', null)) setSetting('waPairedAt', new Date().toISOString());
    resumePending();
  });
});
