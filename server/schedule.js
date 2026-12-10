// Agenda de reuniões: horários livres de verdade para a IA oferecer, reuniões marcadas
// e um feed .ics para o vendedor ver tudo no Google Agenda / Outlook / celular.
import { db, getSetting } from './db.js';

export const DEFAULT_AGENDA = {
  weekdays: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00',
  lunchStart: '12:00',
  lunchEnd: '13:30',
  durationMin: 20,      // duração da reunião
  stepMin: 30,          // de quanto em quanto tempo começa um horário
  minNoticeHours: 3,    // não oferece horário em cima da hora
  horizonDays: 7,       // até quantos dias à frente
  meetLink: '',         // link fixo de videochamada (opcional)
};

export function agendaConfig() {
  const a = { ...DEFAULT_AGENDA, ...(getSetting('agenda', null) || {}) };
  if (!Array.isArray(a.weekdays) || !a.weekdays.length) a.weekdays = DEFAULT_AGENDA.weekdays;
  return a;
}

const pad = (n) => String(n).padStart(2, '0');
const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
/** Data local -> 'AAAA-MM-DDTHH:MM'. */
export const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fromKey = (k) => { const [d, t] = String(k).split('T'); const [y, mo, da] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, mo - 1, da, h, mi); };

const DOW = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
/** "quinta (12/12) às 14:30" */
export function humanSlot(key, now = new Date()) {
  const d = fromKey(key);
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const diff = Math.round((day - today) / 86_400_000);
  const name = diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : DOW[d.getDay()];
  return `${name} (${pad(d.getDate())}/${pad(d.getMonth() + 1)}) às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Todos os horários livres a partir de now. busy = lista de { starts_at, duration_min }.
 * Função pura (testável).
 */
export function freeSlots(now, cfg, busy = []) {
  const out = [];
  const minStart = new Date(now.getTime() + cfg.minNoticeHours * 3600_000);
  const taken = busy.map((b) => { const s = fromKey(b.starts_at).getTime(); return [s, s + (b.duration_min || cfg.durationMin) * 60_000]; });
  for (let i = 0; i <= cfg.horizonDays; i++) {
    const day = new Date(now); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + i);
    if (!cfg.weekdays.includes(day.getDay())) continue;
    for (let m = toMin(cfg.start); m + cfg.durationMin <= toMin(cfg.end); m += cfg.stepMin) {
      if (cfg.lunchStart && cfg.lunchEnd && m + cfg.durationMin > toMin(cfg.lunchStart) && m < toMin(cfg.lunchEnd)) continue;
      const s = new Date(day); s.setMinutes(m);
      if (s < minStart) continue;
      const e = s.getTime() + cfg.durationMin * 60_000;
      if (taken.some(([a, b]) => s.getTime() < b && e > a)) continue;
      out.push(localKey(s));
    }
  }
  return out;
}

/** Escolhe poucas opções espalhadas (manhã e tarde, dias diferentes) para a IA oferecer. */
export function pickOffer(slots, n = 4) {
  const byDay = new Map();
  for (const s of slots) { const d = s.slice(0, 10); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(s); }
  const picks = [];
  for (const [, list] of byDay) {
    const morning = list.find((s) => Number(s.slice(11, 13)) < 12);
    const afternoon = list.find((s) => Number(s.slice(11, 13)) >= 14) || list.find((s) => Number(s.slice(11, 13)) >= 12);
    for (const s of [morning, afternoon]) if (s && !picks.includes(s)) picks.push(s);
    if (picks.length >= n) break;
  }
  return picks.slice(0, n);
}

function busyMeetings() {
  return db.prepare(`SELECT starts_at, duration_min FROM meetings WHERE status = 'marcada' AND starts_at >= ?`).all(localKey(new Date(Date.now() - 86_400_000)));
}

export function offerSlots(now = new Date()) {
  return pickOffer(freeSlots(now, agendaConfig(), busyMeetings()));
}

export function isSlotFree(key, now = new Date()) {
  return freeSlots(now, { ...agendaConfig(), minNoticeHours: 0.5 }, busyMeetings()).includes(key);
}

export function bookMeeting(businessId, startsAt, { who = 'IA', notes = null } = {}) {
  const cfg = agendaConfig();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(startsAt))) throw new Error('Horário inválido.');
  const clash = db.prepare(`SELECT 1 FROM meetings WHERE status = 'marcada' AND starts_at = ?`).get(startsAt);
  if (clash) throw new Error('Esse horário já está ocupado.');
  // Uma reunião futura por lead: remarcar cancela a anterior.
  db.prepare(`UPDATE meetings SET status = 'cancelada' WHERE business_id = ? AND status = 'marcada' AND starts_at >= ?`).run(businessId, localKey(new Date()));
  const m = db.prepare('INSERT INTO meetings(business_id, starts_at, duration_min, created_by, notes) VALUES(?,?,?,?,?) RETURNING *')
    .get(businessId, startsAt, cfg.durationMin, who, notes);
  const lead = db.prepare('SELECT status FROM businesses WHERE id = ?').get(businessId);
  if (lead && ['novo', 'contatado', 'respondeu'].includes(lead.status)) {
    db.prepare(`UPDATE businesses SET status = 'reuniao', updated_at = datetime('now') WHERE id = ?`).run(businessId);
    db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(businessId, who, 'status', `${lead.status} → reuniao`);
  }
  db.prepare(`UPDATE businesses SET next_action_at = ? WHERE id = ?`).run(startsAt.slice(0, 10), businessId);
  db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(businessId, who, 'reuniao', `reunião marcada para ${humanSlot(startsAt)}`);
  return m;
}

export function setMeetingStatus(id, status) {
  if (!['marcada', 'realizada', 'cancelada', 'faltou'].includes(status)) throw new Error('Status inválido.');
  db.prepare('UPDATE meetings SET status = ? WHERE id = ?').run(status, Number(id));
}

export function upcomingMeetings({ owner = null, days = 30 } = {}) {
  const until = new Date(); until.setDate(until.getDate() + days);
  return db.prepare(`SELECT m.*, b.name, b.phone, b.owner FROM meetings m JOIN businesses b ON b.id = m.business_id
    WHERE m.status = 'marcada' AND m.starts_at >= ? AND m.starts_at <= ? ${owner ? 'AND (b.owner = ? OR b.owner IS NULL)' : ''} ORDER BY m.starts_at`)
    .all(localKey(new Date(Date.now() - 3600_000)), localKey(until), ...(owner ? [owner] : []));
}

export function meetingsFor(businessId) {
  return db.prepare('SELECT * FROM meetings WHERE business_id = ? ORDER BY starts_at DESC LIMIT 10').all(businessId);
}

// ---------------------------------------------------------------- calendário
const icsDate = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Link "Adicionar ao Google Agenda" (funciona sem configurar nada). */
export function googleCalendarUrl(m, lead, company) {
  const s = fromKey(m.starts_at);
  const e = new Date(s.getTime() + (m.duration_min || 20) * 60_000);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Reunião ${company} × ${lead.name}`,
    dates: `${icsDate(s)}/${icsDate(e)}`,
    details: [lead.phone ? `Telefone: ${lead.phone}` : null, agendaConfig().meetLink ? `Videochamada: ${agendaConfig().meetLink}` : null].filter(Boolean).join('\n'),
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** Feed .ics com as reuniões da conta (assinável no Google Agenda pelo endereço público). */
export function icsFeed(company) {
  const rows = db.prepare(`SELECT m.*, b.name, b.phone FROM meetings m JOIN businesses b ON b.id = m.business_id
    WHERE m.starts_at >= ? AND m.status IN ('marcada','realizada') ORDER BY m.starts_at`).all(localKey(new Date(Date.now() - 30 * 86_400_000)));
  const link = agendaConfig().meetLink;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Synch Search//Agenda//PT-BR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(`Reuniões ${company}`)}`];
  for (const m of rows) {
    const s = fromKey(m.starts_at);
    const e = new Date(s.getTime() + (m.duration_min || 20) * 60_000);
    lines.push('BEGIN:VEVENT', `UID:synch-meeting-${m.id}@synch-search`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(s)}`, `DTEND:${icsDate(e)}`,
      `SUMMARY:${icsText(`Reunião ${company} × ${m.name}`)}`,
      `DESCRIPTION:${icsText([m.phone ? `Telefone: ${m.phone}` : '', link ? `Videochamada: ${link}` : '', m.notes || ''].filter(Boolean).join('\n'))}`,
      ...(link ? [`LOCATION:${icsText(link)}`] : []), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
