// Páginas públicas da agência, com a marca da conta:
// - Raio-X digital: diagnóstico de presença do lead (nota, partes, concorrentes, oportunidades).
// - Relatório mensal: evolução de um cliente ganho, foto a foto.
// Mais o job mensal que tira as fotos e avisa quando um cliente piora.
import { randomBytes } from 'node:crypto';
import { db, gdb, getSetting } from './db.js';
import { currentAccount } from './tenant.js';
import { brandFor, contrast } from './brand.js';
import { presence, snapshotData, compareSnapshots, snapshotsFor, enrichLead } from './marketing.js';
import { auditWebsite, withPageSpeed } from './audit.js';
import { addAlert } from './alerts.js';
import { publicBase } from './public.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86_400_000;

export function linkToken(kind, businessId) {
  const acc = currentAccount();
  const row = gdb.prepare('SELECT token FROM public_links WHERE account_id = ? AND kind = ? AND ref_id = ?').get(acc, kind, businessId);
  if (row) return row.token;
  const token = randomBytes(9).toString('base64url');
  gdb.prepare('INSERT INTO public_links(token, account_id, kind, ref_id) VALUES(?,?,?,?)').run(token, acc, kind, businessId);
  return token;
}
const PATHS = { raiox: 'r', report: 'relatorio', site: 's' };
export function linkFor(kind, businessId) {
  const path = `/${PATHS[kind]}/${linkToken(kind, businessId)}`;
  const base = publicBase();
  return { path, url: base ? base + path : null };
}

// ---------------------------------------------------------------- moldura comum
function frame({ title, brand, body }) {
  const accent = contrast(brand.accent, '#ffffff') >= 3 ? brand.accent : '#1f2937';
  const logo = brand.logoUrl ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}">` : `<strong>${esc(brand.name)}</strong>`;
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
${brand.fontCss ? `<link rel="stylesheet" href="${esc(brand.fontCss)}">` : ''}
<style>
:root{--a:${accent};--ink:#16181d;--mut:#5b6170;--line:#e6e8ec;--soft:#f6f7f9;--good:#15803d;--mid:#b45309;--bad:#b91c1c}
*{box-sizing:border-box}
body{margin:0;background:var(--soft);color:var(--ink);font:16px/1.55 ${brand.fontCss ? `"${esc(brand.font)}",` : ''}system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:28px 20px 64px}
.band{background:${brand.theme === 'escuro' ? '#000' : '#fff'};border-bottom:1px solid ${brand.theme === 'escuro' ? '#000' : 'var(--line)'}}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;max-width:860px;margin:0 auto;padding:16px 20px;color:${brand.theme === 'escuro' ? '#fff' : 'var(--ink)'}}
.top img{max-height:40px;max-width:180px;display:block}.top strong{font-size:18px}
.top .by{font-size:12px;opacity:.65}
.sheet{background:#fff;border:1px solid var(--line);border-radius:14px;padding:32px clamp(20px,5vw,40px);margin-bottom:18px}
h1{font-size:clamp(26px,4.5vw,36px);line-height:1.12;letter-spacing:-.02em;margin:0 0 6px}
h2{font-size:19px;margin:0 0 14px;letter-spacing:-.01em}
.sub{color:var(--mut);margin:0}
.score{display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center;margin-top:28px}
.ring{--p:0;width:148px;height:148px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--c) calc(var(--p)*1%),var(--line) 0)}
.ring>div{width:118px;height:118px;border-radius:50%;background:#fff;display:grid;place-items:center;text-align:center}
.ring b{font-size:44px;line-height:1;letter-spacing:-.03em;display:block}.ring span{font-size:13px;color:var(--mut)}
.parts{display:grid;gap:12px}
.part{display:grid;grid-template-columns:1fr auto;gap:2px 12px}
.part .l{font-weight:600}.part .v{font-variant-numeric:tabular-nums;color:var(--mut);font-size:14px}
.part .bar{grid-column:1/-1;height:6px;border-radius:3px;background:var(--line);overflow:hidden}
.part .bar i{display:block;height:100%;background:var(--c)}
.part .d{grid-column:1/-1;font-size:14px;color:var(--mut)}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line)}th{font-size:13px;color:var(--mut);font-weight:600}
td.n{font-variant-numeric:tabular-nums;text-align:right}th.n{text-align:right}
tr.me td{font-weight:700;background:color-mix(in srgb,var(--a) 7%,#fff)}
.ops{display:grid;gap:14px;counter-reset:op}
.op{border-left:3px solid var(--a);padding:2px 0 2px 16px}
.op b{display:block;margin-bottom:2px}.op p{margin:0;color:var(--mut)}
.cta{display:flex;flex-wrap:wrap;align-items:center;gap:16px;justify-content:space-between}
.btn{display:inline-flex;align-items:center;gap:8px;background:var(--a);color:#fff;text-decoration:none;padding:13px 22px;border-radius:999px;font-weight:650}
.list{margin:0;padding-left:20px}.list li{margin:4px 0}
.good{color:var(--good)}.bad{color:var(--bad)}
.foot{font-size:12px;color:var(--mut);text-align:center;margin-top:24px}
.chart{width:100%;height:auto;display:block}
@media (max-width:560px){th:nth-child(5),td:nth-child(5){display:none}th,td{padding:10px 4px}.score{grid-template-columns:1fr;justify-items:center}.cta{flex-direction:column;align-items:stretch;text-align:center}}
@media print{body{background:#fff}.sheet{border:0;padding:12px 0}.btn{display:none}}
</style></head><body><div class="band"><div class="top">${logo}${brand.showBy === false ? '' : `<span class="by">by ${esc(brand.platform)}</span>`}</div></div><div class="wrap">
${body}
</div></body></html>`;
}

const colorFor = (score) => (score >= 70 ? 'var(--good)' : score >= 40 ? 'var(--mid)' : 'var(--bad)');
const partsHtml = (parts) => parts.map((p) => {
  const pct = Math.round((p.points / p.max) * 100);
  return `<div class="part" style="--c:${colorFor(pct)}"><span class="l">${esc(p.label)}</span><span class="v">${p.points} de ${p.max}</span><span class="bar"><i style="width:${pct}%"></i></span><span class="d">${esc(p.detail || '')}</span></div>`;
}).join('');

// ---------------------------------------------------------------- Raio-X
export function renderRaiox(row, { brand, salesPhone = null, seller = '' }) {
  const pr = presence(row);
  const where = [row.neighborhood, row.city].filter(Boolean).join(', ');
  const date = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  const rank = pr.rank;
  let compTable = '';
  if (rank && rank.top.length) {
    const rows = [...rank.top.map((c) => ({ ...c, me: false }))];
    const me = { position: rank.position, name: row.name, rating: row.rating, reviews: row.reviews, hasWebsite: Boolean(row.website), me: true };
    if (rank.position) rows.push(me); else rows.push({ ...me, position: null });
    rows.sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
    compTable = `<section class="sheet"><h2>Quem aparece antes no Google Maps</h2>
<p class="sub" style="margin-bottom:14px">Busca: “${esc(rank.query)}”</p>
<table><thead><tr><th>Posição</th><th>Empresa</th><th class="n">Nota</th><th class="n">Avaliações</th><th>Site</th></tr></thead><tbody>
${rows.map((c) => `<tr${c.me ? ' class="me"' : ''}><td>${c.position ? `${c.position}º` : 'fora do top 20'}</td><td>${esc(c.name)}</td><td class="n">${c.rating != null ? String(c.rating).replace('.', ',') : '—'}</td><td class="n">${Number(c.reviews || 0).toLocaleString('pt-BR')}</td><td>${c.hasWebsite ? 'sim' : 'não'}</td></tr>`).join('')}
</tbody></table></section>`;
  }
  const wa = salesPhone ? `https://wa.me/${salesPhone}?text=${encodeURIComponent(`Oi! Vi o Raio-X digital da ${row.name} e quero entender as oportunidades.`)}` : null;
  const body = `<section class="sheet">
<h1>Raio-X digital: ${esc(row.name)}</h1>
<p class="sub">${esc(where || 'Presença online')} · feito em ${date}</p>
<div class="score"><div class="ring" style="--p:${pr.score};--c:${colorFor(pr.score)}"><div><div><b>${pr.score}</b><span>de 100</span></div></div></div>
<div><h2 style="margin-bottom:6px">Presença digital ${pr.level.toLowerCase()}</h2><p class="sub">A nota soma o que um cliente vê quando procura vocês no Google: site, perfil, avaliações e posição no Maps.</p></div></div>
</section>
<section class="sheet"><h2>O que medimos</h2><div class="parts">${partsHtml(pr.parts)}</div></section>
${compTable}
${pr.opportunities.length ? `<section class="sheet"><h2>As maiores oportunidades</h2><div class="ops">${pr.opportunities.map((o) => `<div class="op"><b>${esc(o.title)}</b><p>${esc(o.text)}</p></div>`).join('')}</div></section>` : ''}
<section class="sheet cta"><div><h2 style="margin:0">Quer ajuda com isso?</h2><p class="sub">${esc(seller ? `${seller}, da ${brand.name}` : brand.name)} explica cada ponto sem compromisso.</p></div>${wa ? `<a class="btn" href="${esc(wa)}">Conversar no WhatsApp</a>` : ''}</section>
<p class="foot">Diagnóstico feito pela ${esc(brand.name)} com dados públicos do Google e do site da empresa.</p>`;
  return frame({ title: `Raio-X digital · ${row.name}`, brand, body });
}

/** Gera (ou atualiza) o Raio-X do lead: re-audita o site se preciso e busca Perfil e posição no Maps. */
export async function buildRaiox(id) {
  let row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  if (!row) throw new Error('Lead não encontrado.');
  const old = (() => { try { return JSON.parse(row.audit || 'null'); } catch { return null; } })();
  if (row.website && (!old || !('tracking' in old) || !row.audited_at || Date.now() - Date.parse(`${row.audited_at}Z`) > 7 * DAY)) {
    const audit = await auditWebsite(row.website, { force: true }).catch(() => null);
    if (audit) db.prepare(`UPDATE businesses SET audit = ?, audited_at = datetime('now') WHERE id = ?`).run(JSON.stringify(audit), id);
  }
  const { hasKey, errors } = await enrichLead(id);
  row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  const pr = presence(row);
  const data = { score: pr.score, level: pr.level, opportunities: pr.opportunities, at: new Date().toISOString() };
  db.prepare('UPDATE businesses SET raiox = ? WHERE id = ?').run(JSON.stringify(data), id);
  return { ...linkFor('raiox', id), raiox: data, presence: pr, hasKey, errors };
}

// ---------------------------------------------------------------- relatório mensal
const monthLabel = (iso) => new Date(`${iso.replace(' ', 'T')}${iso.includes('Z') ? '' : 'Z'}`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');

function lineChart(snaps) {
  if (snaps.length < 2) return '';
  const W = 640; const H = 180; const pad = 28;
  const xs = (i) => pad + (i * (W - pad * 2)) / (snaps.length - 1);
  const ys = (v) => H - pad - (v / 100) * (H - pad * 2);
  const pts = snaps.map((s, i) => `${xs(i).toFixed(1)},${ys(s.data.score).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução da nota de presença">
${[0, 50, 100].map((v) => `<line x1="${pad}" x2="${W - pad}" y1="${ys(v)}" y2="${ys(v)}" stroke="#e6e8ec"/><text x="${pad - 6}" y="${ys(v) + 4}" font-size="11" text-anchor="end" fill="#5b6170">${v}</text>`).join('')}
<polyline points="${pts}" fill="none" stroke="var(--a)" stroke-width="2.5" stroke-linejoin="round"/>
${snaps.map((s, i) => `<circle cx="${xs(i)}" cy="${ys(s.data.score)}" r="4" fill="var(--a)"/><text x="${xs(i)}" y="${H - 6}" font-size="11" text-anchor="middle" fill="#5b6170">${esc(monthLabel(s.at))}</text>`).join('')}
</svg>`;
}

export function renderReport(row, snaps, { brand }) {
  const last = snaps[snaps.length - 1];
  const prev = snaps[snaps.length - 2];
  const first = snaps[0];
  const { better, worse } = compareSnapshots(prev?.data, last.data);
  const sinceStart = snaps.length > 2 ? compareSnapshots(first.data, last.data) : null;
  const d = last.data;
  const kpi = (label, val, was) => `<div><span class="sub" style="font-size:13px">${label}</span><div style="font-size:26px;font-weight:700;letter-spacing:-.02em">${val}</div>${was != null ? `<span class="sub" style="font-size:13px">antes: ${was}</span>` : ''}</div>`;
  const pos = (p) => (p === undefined ? '—' : p == null ? 'fora do top 20' : `${p}º`);
  const body = `<section class="sheet">
<h1>Relatório mensal: ${esc(row.name)}</h1>
<p class="sub">${esc(new Date(`${last.at.replace(' ', 'T')}Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))} · acompanhamento da ${esc(brand.name)}</p>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:18px;margin-top:26px">
${kpi('Nota de presença', `${d.score}/100`, prev ? `${prev.data.score}/100` : null)}
${kpi('Google Maps', pos(d.position), prev && prev.data.position !== undefined ? pos(prev.data.position) : null)}
${kpi('Nota no Google', d.rating != null ? String(d.rating).replace('.', ',') : '—', prev?.data.rating != null ? String(prev.data.rating).replace('.', ',') : null)}
${kpi('Avaliações', d.reviews != null ? Number(d.reviews).toLocaleString('pt-BR') : '—', prev?.data.reviews != null ? Number(prev.data.reviews).toLocaleString('pt-BR') : null)}
</div></section>
${snaps.length >= 2 ? `<section class="sheet"><h2>Evolução da nota</h2>${lineChart(snaps.slice(-12))}</section>` : ''}
<section class="sheet"><h2>Neste mês</h2>
${!prev ? '<p class="sub">Primeiro relatório: este é o ponto de partida para comparar os próximos meses.</p>' : ''}
${better.length ? `<p style="margin:0 0 6px;font-weight:600" class="good">Melhorou</p><ul class="list">${better.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${worse.length ? `<p style="margin:14px 0 6px;font-weight:600" class="bad">Pede atenção</p><ul class="list">${worse.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${prev && !better.length && !worse.length ? '<p class="sub">Sem mudanças relevantes em relação ao mês anterior.</p>' : ''}
${sinceStart?.better.length ? `<p style="margin:14px 0 6px;font-weight:600">Desde o início do trabalho</p><ul class="list">${sinceStart.better.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
</section>
<section class="sheet"><h2>Situação atual</h2><div class="parts">${partsHtml(d.parts || [])}</div></section>
<p class="foot">Relatório gerado pela ${esc(brand.name)} com dados públicos do Google e do site da empresa.</p>`;
  return frame({ title: `Relatório mensal · ${row.name}`, brand, body });
}

/**
 * Tira a foto do mês de um cliente: re-audita o site, atualiza Perfil e Maps, guarda e compara com a
 * anterior. Se piorou, cria o alerta "cliente_piorou".
 */
export async function takeSnapshot(id, { refresh = true } = {}) {
  let row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  if (!row) throw new Error('Lead não encontrado.');
  if (refresh) {
    if (row.website) {
      const audit = await auditWebsite(row.website, { force: true })
        .then((au) => withPageSpeed(au, getSetting('pagespeedKey', '') || getSetting('googleKey', '')))
        .catch(() => null);
      if (audit) db.prepare(`UPDATE businesses SET audit = ?, audited_at = datetime('now') WHERE id = ?`).run(JSON.stringify(audit), id);
    }
    await enrichLead(id).catch(() => null);
    row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  }
  const data = snapshotData(row);
  const prev = db.prepare('SELECT data FROM snapshots WHERE business_id = ? ORDER BY at DESC, id DESC LIMIT 1').get(id);
  db.prepare('INSERT INTO snapshots(business_id, data) VALUES(?, ?)').run(id, JSON.stringify(data));
  const diff = compareSnapshots(prev ? JSON.parse(prev.data) : null, data);
  if (diff.worse.length) {
    addAlert({ kind: 'cliente_piorou', key: `piorou:${id}:${new Date().toISOString().slice(0, 10)}`, businessId: id, title: `${row.name} piorou`, detail: diff.worse.join(' · '), data: diff });
  }
  return { data, ...diff, ...linkFor('report', id) };
}

/** Uma vez por mês (dia 1 ou depois), para cada cliente ganho sem foto nos últimos 25 dias. */
export async function runMonthlyReports({ force = false } = {}) {
  const rows = db.prepare(`SELECT b.id FROM businesses b WHERE b.status = 'ganho' AND COALESCE(b.dnc, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM snapshots s WHERE s.business_id = b.id AND s.at >= datetime('now', '-25 days'))`).all();
  if (!force && new Date().getDate() > 7 && rows.length === 0) return { done: 0 };
  let done = 0;
  for (const r of rows) {
    try { await takeSnapshot(r.id); done += 1; } catch (e) { console.warn('[relatório]', e.message); }
  }
  return { done };
}

export { snapshotsFor };
