// Travas de envio do WhatsApp, para o número não ser bloqueado.
//
// O Synch Search usa o pareamento do WhatsApp Web (não a API oficial). Quem dispara muitas
// primeiras mensagens seguidas para números que não têm o seu contato salvo é bloqueado rápido.
// Estas regras valem para tudo o que o APP inicia (primeira abordagem e follow-ups automáticos).
// Respostas a quem escreveu para nós não têm limite de horário.
import { db, getSetting } from './db.js';

export const DEFAULT_LIMITS = {
  firstPerHour: 8,        // primeiras mensagens por hora
  firstPerDay: 40,        // primeiras mensagens por dia (depois do aquecimento)
  followupPerDay: 60,     // follow-ups automáticos por dia
  minGapSec: 40,          // intervalo mínimo entre duas mensagens iniciadas pelo app
  start: '08:30',         // janela de envio
  end: '18:30',
  weekdays: [1, 2, 3, 4, 5, 6], // 0 = domingo
  warmupDays: 14,         // número novo: começa com poucas mensagens e sobe aos poucos
  warmupStart: 10,
};

export function limits() {
  const saved = getSetting('sendLimits', null) || {};
  const l = { ...DEFAULT_LIMITS, ...saved };
  if (!Array.isArray(l.weekdays) || !l.weekdays.length) l.weekdays = DEFAULT_LIMITS.weekdays;
  return l;
}

const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** Está dentro da janela de envio (dia da semana e horário)? */
export function inWindow(date, l = DEFAULT_LIMITS) {
  const min = date.getHours() * 60 + date.getMinutes();
  return l.weekdays.includes(date.getDay()) && min >= toMin(l.start) && min < toMin(l.end);
}

/** Próximo momento dentro da janela de envio (a partir de date). */
export function nextWindow(date, l = DEFAULT_LIMITS) {
  if (inWindow(date, l)) return new Date(date);
  const d = new Date(date);
  for (let i = 0; i < 8; i++) {
    const start = new Date(d);
    start.setHours(Math.floor(toMin(l.start) / 60), toMin(l.start) % 60, 0, 0);
    if (l.weekdays.includes(start.getDay()) && start > date) return start;
    d.setDate(d.getDate() + 1);
    d.setHours(0, 0, 0, 0);
  }
  return null;
}

/** Limite diário de primeiras mensagens, considerando o aquecimento de um número novo. */
export function dailyFirstCap(l, pairedAt, now = new Date()) {
  if (!pairedAt) return l.firstPerDay;
  const days = Math.floor((now - new Date(pairedAt)) / 86_400_000);
  if (days >= l.warmupDays) return l.firstPerDay;
  const step = (l.firstPerDay - l.warmupStart) / Math.max(1, l.warmupDays);
  return Math.max(1, Math.min(l.firstPerDay, Math.round(l.warmupStart + step * Math.max(0, days))));
}

/**
 * Pode enviar agora? kind: 'first' (primeira abordagem) ou 'followup'.
 * Devolve { ok, reason, retryAt } para o app explicar ao vendedor por que esperou.
 */
export function checkSend(kind, now = new Date()) {
  const l = limits();
  if (!inWindow(now, l)) {
    const at = nextWindow(now, l);
    return { ok: false, reason: `Fora do horário de envio (${l.start}–${l.end}). Mensagens iniciadas pelo app saem só nesse horário, para proteger o número.`, retryAt: at?.toISOString() || null };
  }
  const last = db.prepare(`SELECT at FROM send_log WHERE kind IN ('first','followup') ORDER BY id DESC LIMIT 1`).get();
  if (last) {
    const gap = (now - new Date(`${last.at.replace(' ', 'T')}Z`)) / 1000;
    if (gap < l.minGapSec) return { ok: false, reason: `Aguarde ${Math.ceil(l.minGapSec - gap)} s entre uma abordagem e outra (proteção do número).`, retryAt: new Date(now.getTime() + (l.minGapSec - gap) * 1000).toISOString() };
  }
  if (kind === 'first') {
    const hour = db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'first' AND at >= datetime('now', '-1 hour')`).get().n;
    if (hour >= l.firstPerHour) return { ok: false, reason: `Limite de ${l.firstPerHour} primeiras mensagens por hora atingido. Isso evita que o WhatsApp bloqueie o número.`, retryAt: new Date(now.getTime() + 15 * 60_000).toISOString() };
    const cap = dailyFirstCap(l, getSetting('waPairedAt', null), now);
    const day = db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'first' AND date(at, 'localtime') = date('now', 'localtime')`).get().n;
    if (day >= cap) return { ok: false, reason: cap < l.firstPerDay ? `Número em aquecimento: hoje o limite é de ${cap} primeiras mensagens (sobe um pouco a cada dia).` : `Limite de ${cap} primeiras mensagens por dia atingido.`, retryAt: nextWindow(new Date(now.getTime() + 12 * 3600_000), l)?.toISOString() || null };
  }
  if (kind === 'followup') {
    const day = db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'followup' AND date(at, 'localtime') = date('now', 'localtime')`).get().n;
    if (day >= l.followupPerDay) return { ok: false, reason: `Limite de ${l.followupPerDay} follow-ups por dia atingido.`, retryAt: null };
  }
  return { ok: true };
}

export function recordSend(kind, businessId = null) {
  db.prepare('INSERT INTO send_log(kind, business_id) VALUES(?, ?)').run(kind, businessId);
}

export function sendStats() {
  const l = limits();
  const firstToday = db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'first' AND date(at, 'localtime') = date('now', 'localtime')`).get().n;
  const followToday = db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'followup' AND date(at, 'localtime') = date('now', 'localtime')`).get().n;
  return { firstToday, followToday, firstCap: dailyFirstCap(l, getSetting('waPairedAt', null)), followCap: l.followupPerDay, inWindow: inWindow(new Date(), l), limits: l };
}

/** Atraso aleatório (ms) para envios automáticos não saírem em intervalos certinhos. */
export const jitter = (min = 20_000, max = 90_000) => Math.round(min + Math.random() * (max - min));
