// Conexão com o WhatsApp de cada conta (WhatsApp Web, pareado por QR code).
// Cada conta tem a própria sessão em data/accounts/<id>/wa-auth, então cada uma usa o seu número
// e reconecta sozinha quando o servidor reinicia.
import { platformName } from './brand.js';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, jidNormalizedUser, isLidUser, downloadMediaMessage } from 'baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import { EventEmitter } from 'node:events';
import { existsSync, rmSync, readFileSync, mkdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { currentAccount, withAccount } from './tenant.js';
import { accountDir, legacyWaAuthDir, isMemory } from './db.js';

const logger = pino({ level: 'silent' });

/** Eventos: 'status', 'message' e 'lead'. Todos levam accountId, para cada tela só ouvir a própria conta. */
export const bus = new EventEmitter();
bus.setMaxListeners(200);

const sessions = new Map(); // accountId -> sessão

function authDir(accountId) {
  if (process.env.SYNCH_WA_AUTH) return resolve(process.env.SYNCH_WA_AUTH, String(accountId));
  if (isMemory) return resolve(tmpdir(), `synch-wa-${process.pid}`, String(accountId));
  return resolve(accountDir(accountId), 'wa-auth');
}

/** A sessão do WhatsApp da versão de conta única (data/wa-auth) passa a ser da conta 1. */
export function migrateLegacyWaAuth(accountId) {
  if (!legacyWaAuthDir || !existsSync(legacyWaAuthDir)) return false;
  const dest = authDir(accountId);
  if (existsSync(dest)) return false;
  mkdirSync(resolve(dest, '..'), { recursive: true });
  renameSync(legacyWaAuthDir, dest);
  return true;
}

function session(accountId = currentAccount()) {
  if (accountId == null) throw new Error('Nenhuma conta ativa.');
  let s = sessions.get(accountId);
  if (!s) {
    s = { accountId, sock: null, stopped: true, retries: 0, qrCount: 0, state: { status: 'off', qr: null, me: null, error: null } };
    sessions.set(accountId, s);
  }
  return s;
}

function set(s, patch) {
  s.state = { ...s.state, ...patch };
  bus.emit('status', { accountId: s.accountId, ...statusOf(s) });
}

function statusOf(s) {
  return { status: s.state.status, qr: s.state.qr, me: s.state.me, error: s.state.error, paired: hasSession(s.accountId) };
}

export function waStatus(accountId = currentAccount()) { return statusOf(session(accountId)); }

/** Já pareado com um celular? (creds.json existe desde o primeiro QR, mas só ganha "me" depois da leitura.) */
export function hasSession(accountId = currentAccount()) {
  const f = resolve(authDir(accountId), 'creds.json');
  if (!existsSync(f)) return false;
  try { return Boolean(JSON.parse(readFileSync(f, 'utf8')).me?.id); } catch { return false; }
}

let onIncoming = () => {};
export function setIncomingHandler(fn) { onIncoming = fn; }

export async function connectWhatsApp(accountId = currentAccount()) {
  const s = session(accountId);
  if (s.sock && ['connecting', 'qr', 'open'].includes(s.state.status)) return statusOf(s);
  s.stopped = false;
  s.qrCount = 0;
  set(s, { status: 'connecting', error: null });
  await withAccount(accountId, () => open(s));
  return statusOf(s);
}

async function open(s) {
  const dir = authDir(s.accountId);
  mkdirSync(dir, { recursive: true });
  const { state: auth, saveCreds } = await useMultiFileAuthState(dir);
  const version = await fetchLatestBaileysVersion().then((r) => r.version).catch(() => undefined);
  const sock = makeWASocket({
    auth,
    version,
    logger,
    browser: Browsers.ubuntu(platformName()),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
  });
  s.sock = sock;
  sock.ev.on('creds.update', saveCreds);

  // Os eventos da biblioteca chegam fora do contexto da conta: reentra explicitamente.
  sock.ev.on('connection.update', (u) => withAccount(s.accountId, async () => {
    const { connection, lastDisconnect, qr } = u;
    if (sock !== s.sock) return;
    if (qr) {
      s.qrCount += 1;
      // O WhatsApp troca o QR a cada ~20 s. Depois de ~2 min sem leitura, para de tentar.
      if (s.qrCount > 6) { stop(s, 'O QR code expirou. Clique em Conectar para gerar outro.'); return; }
      set(s, { status: 'qr', qr: await QRCode.toDataURL(qr, { margin: 1, width: 264 }) });
    }
    if (connection === 'open') {
      s.retries = 0;
      set(s, { status: 'open', qr: null, me: sock.user?.id ? jidNormalizedUser(sock.user.id) : null, error: null });
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        rmSync(dir, { recursive: true, force: true });
        s.sock = null;
        s.stopped = true;
        set(s, { status: 'off', qr: null, me: null, error: 'O WhatsApp foi desconectado pelo celular. Conecte de novo para a IA voltar a responder.' });
        return;
      }
      if (s.stopped) return;
      // Queda de rede ou reinício pedido pelo WhatsApp: tenta de novo com espera crescente.
      const wait = Math.min(60_000, 2_000 * 2 ** s.retries++);
      set(s, { status: 'connecting', qr: null });
      setTimeout(() => withAccount(s.accountId, () => { if (!s.stopped && sock === s.sock) open(s).catch((e) => set(s, { status: 'off', error: e.message })); }), wait);
    }
  }));

  sock.ev.on('messages.upsert', ({ messages, type }) => withAccount(s.accountId, () => {
    if (type !== 'notify' && type !== 'append') return;
    for (const m of messages) {
      try { handle(s, m); } catch (e) { console.error(`[whatsapp ${s.accountId}] mensagem ignorada:`, e.message); }
    }
  }));
}

function stop(s, error = null) {
  s.stopped = true;
  const sock = s.sock;
  s.sock = null;
  try { sock?.end(undefined); } catch { /* já fechado */ }
  if (!hasSession(s.accountId)) rmSync(authDir(s.accountId), { recursive: true, force: true }); // QR não lido: descarta a sessão incompleta
  set(s, { status: 'off', qr: null, error });
}

export async function disconnectWhatsApp({ logout = false } = {}, accountId = currentAccount()) {
  const s = session(accountId);
  if (logout && s.sock && s.state.status === 'open') { try { await s.sock.logout(); } catch { /* segue */ } }
  stop(s, null);
  if (logout) rmSync(authDir(accountId), { recursive: true, force: true });
  set(s, { me: null });
  return statusOf(s);
}

function unwrap(msg) {
  const m = msg.message || {};
  return m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
}

function textOf(msg) {
  const inner = unwrap(msg);
  return inner.conversation
    || inner.extendedTextMessage?.text
    || inner.imageMessage?.caption && `[imagem] ${inner.imageMessage.caption}`
    || inner.videoMessage?.caption && `[vídeo] ${inner.videoMessage.caption}`
    || (inner.imageMessage && '[imagem]')
    || (inner.audioMessage && '[áudio]')
    || (inner.videoMessage && '[vídeo]')
    || (inner.documentMessage && '[documento]')
    || (inner.stickerMessage && '[figurinha]')
    || (inner.buttonsResponseMessage?.selectedDisplayText)
    || null;
}

/** Áudio e imagem são baixados para a IA transcrever/descrever. Limite de tamanho para não pesar. */
function mediaOf(msg) {
  const inner = unwrap(msg);
  if (inner.audioMessage && Number(inner.audioMessage.seconds || 0) <= 300) return { kind: 'audio', mimetype: inner.audioMessage.mimetype || 'audio/ogg', seconds: Number(inner.audioMessage.seconds || 0) };
  if (inner.imageMessage && Number(inner.imageMessage.fileLength || 0) <= 8_000_000) return { kind: 'image', mimetype: inner.imageMessage.mimetype || 'image/jpeg', caption: inner.imageMessage.caption || '' };
  return null;
}

function handle(s, m) {
  const key = m.key || {};
  const jid = key.remoteJid || '';
  if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
  const text = textOf(m);
  if (!text) return; // reações, confirmações de leitura etc.
  if (process.env.SYNCH_WA_DEBUG) console.log(`[whatsapp ${s.accountId}] recebida`, { jid, alt: key.remoteJidAlt, fromMe: key.fromMe, type: Object.keys(m.message || {}) });
  const ts = Number(m.messageTimestamp) * 1000 || Date.now();
  if (Date.now() - ts > 10 * 60_000) return; // só mensagens recentes, nunca histórico
  const alt = key.remoteJidAlt || null;
  const media = !key.fromMe ? mediaOf(m) : null;
  const base = {
    id: key.id, fromMe: Boolean(key.fromMe), jid, text: text.slice(0, 4000), at: new Date(ts), pushName: m.pushName || null,
    // A IA baixa a mídia só se a conversa for de um lead (download preguiçoso).
    media: media ? { ...media, download: () => downloadMediaMessage(m, 'buffer', {}, { logger, reuploadRequest: s.sock?.updateMediaMessage }) } : null,
  };
  if (s.state.me && jidNormalizedUser(jid) === s.state.me) return; // conversa consigo mesmo
  // Contas novas do WhatsApp usam um ID anônimo (@lid); o número real vem em remoteJidAlt.
  if (!isLidUser(jid)) return onIncoming({ ...base, pnJid: jid });
  if (alt && !isLidUser(alt)) return onIncoming({ ...base, pnJid: alt });
  const map = s.sock?.signalRepository?.lidMapping;
  Promise.resolve(map?.getPNForLID?.(jid)).catch(() => null)
    .then((pn) => withAccount(s.accountId, () => onIncoming({ ...base, pnJid: pn ? jidNormalizedUser(pn) : null })));
}

function openSock(accountId = currentAccount()) {
  const s = session(accountId);
  if (!s.sock || s.state.status !== 'open') throw new Error('O WhatsApp desta conta não está conectado.');
  return s;
}

/** Descobre o JID certo de um número (resolve a questão do 9º dígito). */
export async function resolveJid(digits) {
  const { sock } = openSock();
  const tries = [digits];
  const local = digits.startsWith('55') ? digits.slice(2) : digits;
  if (local.length === 11 && local[2] === '9') tries.push(`55${local.slice(0, 2)}${local.slice(3)}`);
  for (const d of tries) {
    const [r] = await sock.onWhatsApp(d).catch(() => []);
    if (r?.exists) return r.jid;
  }
  return null;
}

/** Envia texto simulando digitação, para não parecer disparo automático. */
export async function sendText(jid, text, { typing = true } = {}) {
  const { sock } = openSock();
  if (typing) {
    try {
      await sock.presenceSubscribe(jid);
      await sock.sendPresenceUpdate('composing', jid);
      await new Promise((r) => setTimeout(r, Math.min(7000, 1500 + text.length * 35)));
      await sock.sendPresenceUpdate('paused', jid);
    } catch { /* presença é opcional */ }
  }
  const sent = await sock.sendMessage(jid, { text });
  return sent?.key?.id || null;
}

export async function markRead(jid, id) {
  try { await session().sock?.readMessages([{ remoteJid: jid, id, fromMe: false }]); } catch { /* opcional */ }
}
