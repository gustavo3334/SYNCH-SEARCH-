// Alertas de "momento de compra": avisam quando vale a pena abordar alguém AGORA.
//
// - Empresas novas: CNPJs abertos nos últimos 45 dias nas cidades e segmentos que a conta já prospecta
//   (quem acabou de abrir é quem mais precisa aparecer).
// - Site caiu: lead que tinha site funcionando e agora está fora do ar.
// - Domínio expirando: o domínio do site vence nos próximos 45 dias (ou já venceu).
// - Site lento: nota baixa no PageSpeed do Google no celular.
// Roda uma vez por dia por conta (e logo depois de cada importação da base CNPJ).
import { db, getSetting } from './db.js';
import { geocode } from './sources/geo.js';
import { rfbRecent, rfbHasData } from './sources/rfb.js';
import { auditWebsite, withPageSpeed } from './audit.js';
import { rescoreBusiness } from './jobs.js';
import { NICHE_BY_ID } from './niches.js';

const DAY = 86_400_000;

export function addAlert({ kind, key, businessId = null, title, detail = null, data = null }) {
  const r = db.prepare('INSERT OR IGNORE INTO alerts(kind, dedupe_key, business_id, title, detail, data) VALUES(?,?,?,?,?,?)')
    .run(kind, key, businessId, title, detail, data ? JSON.stringify(data) : null);
  return r.changes > 0;
}

export function listAlerts({ unseenOnly = false, limit = 100 } = {}) {
  return db.prepare(`SELECT a.*, b.name business_name FROM alerts a LEFT JOIN businesses b ON b.id = a.business_id
    ${unseenOnly ? 'WHERE a.seen = 0' : ''} ORDER BY a.id DESC LIMIT ?`).all(limit)
    .map((a) => ({ ...a, data: a.data ? JSON.parse(a.data) : null, seen: Boolean(a.seen) }));
}
export function unseenCount() { return db.prepare('SELECT COUNT(*) n FROM alerts WHERE seen = 0').get().n; }
export function markSeen(id = null) {
  if (id == null) db.prepare('UPDATE alerts SET seen = 1').run();
  else db.prepare('UPDATE alerts SET seen = 1 WHERE id = ?').run(Number(id));
}

const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** Cidades e segmentos prospectados pela conta nos últimos 120 dias. */
function territories() {
  const rows = db.prepare(`SELECT city, niches FROM searches WHERE status = 'done' AND created_at >= datetime('now', '-120 days')`).all();
  const map = new Map();
  for (const r of rows) {
    const key = r.city.trim().toLowerCase();
    if (!map.has(key)) map.set(key, { city: r.city.trim(), niches: new Set() });
    for (const n of JSON.parse(r.niches || '[]')) map.get(key).niches.add(n);
  }
  return [...map.values()].map((t) => ({ city: t.city, niches: [...t.niches] }));
}

export async function scanNewCompanies() {
  if (!rfbHasData()) return 0;
  const since = ymd(new Date(Date.now() - 45 * DAY));
  const month = new Date().toISOString().slice(0, 7);
  let n = 0;
  for (const t of territories().slice(0, 15)) {
    let geo;
    try { geo = await geocode(t.city); } catch { continue; }
    if (!geo.uf) continue;
    const r = rfbRecent({ uf: geo.uf, city: geo.city, niches: t.niches, since });
    if (!r.count) continue;
    const labels = [...new Set(r.sample.map((s) => NICHE_BY_ID[s.niche]?.label).filter(Boolean))].slice(0, 3).join(', ');
    if (addAlert({
      kind: 'empresas_novas',
      key: `novas:${t.city.toLowerCase()}:${month}`,
      title: `${r.count} ${r.count === 1 ? 'empresa nova' : 'empresas novas'} em ${r.municipio || t.city}`,
      detail: `CNPJs abertos nos últimos 45 dias nos seus segmentos${labels ? ` (${labels})` : ''}. Quem acabou de abrir é quem mais precisa aparecer. Ex.: ${r.sample.map((s) => s.name).filter(Boolean).slice(0, 3).join(', ')}.`,
      data: { city: t.city, niches: t.niches, count: r.count },
    })) n++;
  }
  return n;
}

/** Revisita sites que estavam no ar: se caíram, é a melhor hora de ligar. */
export async function scanSitesDown({ limit = 40 } = {}) {
  const rows = db.prepare(`SELECT id, name, website, audit FROM businesses
    WHERE website IS NOT NULL AND dnc = 0 AND status NOT IN ('descartado') AND audited_at <= datetime('now', '-7 days')
      AND json_extract(audit, '$.kind') IN ('ok', 'weak')
    ORDER BY score DESC LIMIT ?`).all(limit);
  let n = 0;
  for (const r of rows) {
    const audit = await auditWebsite(r.website, { force: true }).catch(() => null);
    if (!audit) continue;
    db.prepare(`UPDATE businesses SET audit = ?, audited_at = datetime('now') WHERE id = ?`).run(JSON.stringify(audit), r.id);
    rescoreBusiness(r.id);
    if (audit.kind === 'broken' && addAlert({
      kind: 'site_caiu', key: `caiu:${r.id}:${new Date().toISOString().slice(0, 10)}`, businessId: r.id,
      title: `O site de ${r.name} saiu do ar`,
      detail: `${audit.issues?.[0] || 'O site não abre.'} Cada dia fora do ar é cliente perdido: boa hora para oferecer ajuda.`,
    })) n++;
  }
  return n;
}

/** Data de expiração do domínio pelo RDAP (registro.br para .br; rdap.org para os demais). */
export async function domainExpiry(domain) {
  const url = /\.br$/i.test(domain) ? `https://rdap.registro.br/domain/${domain}` : `https://rdap.org/domain/${domain}`;
  try {
    const r = await fetch(url, { headers: { Accept: 'application/rdap+json' }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const j = await r.json();
    const ev = (j.events || []).find((e) => e.eventAction === 'expiration');
    return ev?.eventDate ? new Date(ev.eventDate) : null;
  } catch { return null; }
}

const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
const FREE_HOSTS = /(wixsite|blogspot|wordpress\.com|webnode|site123|weebly|godaddysites|square\.site|jimdo|carrd|negocio\.site|sites\.google|instagram|facebook|linktr|wa\.me|whatsapp|ifood|google\.com|goo\.gl|vercel\.app|netlify\.app|github\.io)/i;

export async function scanDomains({ limit = 30 } = {}) {
  const rows = db.prepare(`SELECT id, name, website, audit FROM businesses WHERE website IS NOT NULL AND dnc = 0
    AND status NOT IN ('descartado','ganho') ORDER BY score DESC LIMIT 400`).all();
  let checked = 0;
  let n = 0;
  for (const r of rows) {
    if (checked >= limit) break;
    const host = hostOf(r.website);
    if (!host || FREE_HOSTS.test(host)) continue;
    const audit = (() => { try { return JSON.parse(r.audit || 'null'); } catch { return null; } })() || {};
    if (audit.domainCheckedAt && Date.now() - Date.parse(audit.domainCheckedAt) < 30 * DAY) continue;
    checked++;
    const parts = host.split('.');
    const registrable = parts.slice(/\.[a-z]{2,4}\.br$/i.test(host) ? -3 : -2).join('.');
    const exp = await domainExpiry(registrable);
    db.prepare(`UPDATE businesses SET audit = json_set(COALESCE(audit, '{}'), '$.domainCheckedAt', ?, '$.domainExpires', ?) WHERE id = ?`)
      .run(new Date().toISOString(), exp ? exp.toISOString() : null, r.id);
    if (!exp) continue;
    const days = Math.round((exp - Date.now()) / DAY);
    if (days <= 45 && addAlert({
      kind: 'dominio', key: `dominio:${r.id}:${exp.toISOString().slice(0, 10)}`, businessId: r.id,
      title: days < 0 ? `O domínio de ${r.name} venceu` : `O domínio de ${r.name} vence em ${days} ${days === 1 ? 'dia' : 'dias'}`,
      detail: `${host} ${days < 0 ? `venceu em ${exp.toLocaleDateString('pt-BR')}` : `vence em ${exp.toLocaleDateString('pt-BR')}`}. Se não renovar, o site e o e-mail param.`,
    })) n++;
  }
  return n;
}

/** Nota do PageSpeed para os melhores leads com site funcionando. */
export async function scanPageSpeed({ limit = 15 } = {}) {
  const key = getSetting('pagespeedKey', '') || getSetting('googleKey', '');
  const rows = db.prepare(`SELECT id, name, audit FROM businesses WHERE dnc = 0 AND status NOT IN ('descartado','ganho','perdido')
    AND json_extract(audit, '$.kind') IN ('ok','weak') AND json_extract(audit, '$.pagespeed') IS NULL ORDER BY score DESC LIMIT ?`).all(limit);
  let n = 0;
  for (const r of rows) {
    const audit = JSON.parse(r.audit);
    const next = await withPageSpeed(audit, key);
    if (next.pagespeed == null) continue;
    db.prepare('UPDATE businesses SET audit = ? WHERE id = ?').run(JSON.stringify(next), r.id);
    rescoreBusiness(r.id);
    if (next.pagespeed < 0.35 && addAlert({
      kind: 'site_lento', key: `lento:${r.id}`, businessId: r.id,
      title: `${r.name}: site muito lento no celular`,
      detail: `Nota ${Math.round(next.pagespeed * 100)}/100 no PageSpeed do Google. Bom gancho para a abordagem.`,
    })) n++;
  }
  return n;
}

export async function runDailyScans() {
  const out = {};
  for (const [name, fn] of [['empresas_novas', scanNewCompanies], ['site_caiu', scanSitesDown], ['dominio', scanDomains], ['site_lento', scanPageSpeed]]) {
    try { out[name] = await fn(); } catch (e) { out[name] = `erro: ${e.message}`; }
  }
  return out;
}
