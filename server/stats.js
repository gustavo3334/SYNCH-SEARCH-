// Painel de resultados: funil, conversão por segmento, dor, vendedor e variante de mensagem,
// IA x humano, motivos de perda, receita por mês e o perfil de quem fecha (para buscar parecidos).
import { db } from './db.js';
import { NICHE_BY_ID } from './niches.js';
import { LOSS_REASONS } from './agent.js';
import { variantStats } from './variants.js';

const PAIN_LABEL = { site_fora: 'Site fora do ar', site_desativado: 'Site desativado', sem_site: 'Sem site', so_social: 'Só rede social', so_marketplace: 'Só marketplace', site_fraco: 'Site fraco', site_ok: 'Site ok' };

/**
 * "Chegou até a etapa X" a partir do status atual e dos registros:
 * abordado = tem primeira mensagem/contato; respondeu = replied_at ou etapa posterior;
 * reunião = teve reunião ou passou por reunião/proposta/ganho; ganho = status ganho.
 */
const REACHED = `
  (b.first_contact_at IS NOT NULL OR b.contacted_at IS NOT NULL OR b.status NOT IN ('novo','descartado')) AS contacted,
  (b.replied_at IS NOT NULL OR b.status IN ('respondeu','reuniao','proposta','ganho')) AS replied,
  (b.status IN ('reuniao','proposta','ganho') OR EXISTS (SELECT 1 FROM meetings m WHERE m.business_id = b.id)
    OR EXISTS (SELECT 1 FROM events e WHERE e.business_id = b.id AND e.type = 'status' AND e.detail LIKE '%→ reuniao%')) AS meeting,
  (b.status IN ('proposta','ganho') OR EXISTS (SELECT 1 FROM events e WHERE e.business_id = b.id AND e.type = 'status' AND e.detail LIKE '%→ proposta%')) AS proposal,
  (b.status = 'ganho') AS won,
  (b.status = 'perdido') AS lost,
  EXISTS (SELECT 1 FROM messages m WHERE m.business_id = b.id AND m.author = 'ia') AS ai_touched`;

const pct = (a, b) => (b ? a / b : null);

function group(rows, keyFn, labelFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (k == null) continue;
    if (!map.has(k)) map.set(k, { key: k, label: labelFn(k), contacted: 0, replied: 0, meetings: 0, won: 0, value: 0 });
    const g = map.get(k);
    g.contacted += r.contacted; g.replied += r.replied; g.meetings += r.meeting; g.won += r.won; g.value += r.won ? r.deal_value || 0 : 0;
  }
  return [...map.values()]
    .map((g) => ({ ...g, replyRate: pct(g.replied, g.contacted), meetingRate: pct(g.meetings, g.contacted), winRate: pct(g.won, g.contacted) }))
    .filter((g) => g.contacted > 0)
    .sort((a, b) => b.contacted - a.contacted);
}

export function dashboard({ days = 90, owner = null } = {}) {
  const params = [`-${Math.max(1, Math.min(3650, Number(days) || 90))} days`];
  const ownerSql = owner ? 'AND b.owner = ?' : '';
  if (owner) params.push(owner);
  const rows = db.prepare(`SELECT b.id, b.niche, b.owner, b.variant, b.deal_value, b.closed_at, b.loss_reason, b.first_contact_at, b.replied_at,
      json_extract(b.pain, '$.code') pain, ${REACHED}
    FROM businesses b
    WHERE COALESCE(b.first_contact_at, b.contacted_at, b.updated_at) >= datetime('now', ?) AND b.status != 'novo' ${ownerSql}`).all(...params);

  const sum = (k) => rows.reduce((t, r) => t + (r[k] ? 1 : 0), 0);
  const funnel = [
    { id: 'contacted', label: 'Abordados', n: sum('contacted') },
    { id: 'replied', label: 'Responderam', n: sum('replied') },
    { id: 'meeting', label: 'Reunião', n: sum('meeting') },
    { id: 'proposal', label: 'Proposta', n: sum('proposal') },
    { id: 'won', label: 'Ganhos', n: sum('won') },
  ];

  // Tempo até a primeira resposta (mediana, em horas).
  const waits = rows.filter((r) => r.first_contact_at && r.replied_at)
    .map((r) => (Date.parse(`${r.replied_at.replace(' ', 'T')}Z`) - Date.parse(`${r.first_contact_at.replace(' ', 'T')}Z`)) / 3600_000)
    .filter((h) => h >= 0).sort((a, b) => a - b);
  const medianReplyHours = waits.length ? waits[Math.floor(waits.length / 2)] : null;

  const ai = rows.filter((r) => r.replied);
  const aiSplit = ['ia', 'humano'].map((who) => {
    const g = ai.filter((r) => (who === 'ia' ? r.ai_touched : !r.ai_touched));
    const meetings = g.filter((r) => r.meeting).length;
    return { who, conversations: g.length, meetings, won: g.filter((r) => r.won).length, meetingRate: pct(meetings, g.length) };
  });

  const losses = LOSS_REASONS.map((l) => ({ ...l, n: rows.filter((r) => r.lost && r.loss_reason === l.id).length }))
    .concat([{ id: null, label: 'Sem motivo registrado', n: rows.filter((r) => r.lost && !r.loss_reason).length }])
    .filter((l) => l.n > 0).sort((a, b) => b.n - a.n);

  const revenue = db.prepare(`SELECT strftime('%Y-%m', closed_at, 'localtime') month, COUNT(*) n, SUM(COALESCE(deal_value, 0)) value
    FROM businesses b WHERE status = 'ganho' AND closed_at >= datetime('now', '-12 months') ${ownerSql} GROUP BY month ORDER BY month`).all(...(owner ? [owner] : []));

  const meetingsAhead = db.prepare(`SELECT COUNT(*) n FROM meetings WHERE status = 'marcada' AND starts_at >= strftime('%Y-%m-%dT%H:%M', 'now', 'localtime')`).get().n;

  return {
    days: Number(days) || 90,
    totals: {
      contacted: funnel[0].n, replied: funnel[1].n, meetings: funnel[2].n, won: funnel[4].n,
      wonValue: rows.reduce((t, r) => t + (r.won ? r.deal_value || 0 : 0), 0),
      replyRate: pct(funnel[1].n, funnel[0].n), winRate: pct(funnel[4].n, funnel[0].n),
      medianReplyHours, meetingsAhead,
    },
    funnel,
    byNiche: group(rows, (r) => r.niche, (k) => NICHE_BY_ID[k]?.label || k).slice(0, 15),
    byPain: group(rows, (r) => r.pain, (k) => PAIN_LABEL[k] || k),
    byOwner: group(rows, (r) => r.owner || '—', (k) => k),
    byVariant: variantStats(),
    aiSplit,
    losses,
    revenue,
  };
}

/** Perfil de quem fecha: base para "buscar parecidos" em outras cidades. */
export function lookalike() {
  const won = db.prepare(`SELECT niche, porte, mei, opened_at, json_extract(pain, '$.code') pain, city FROM businesses
    WHERE status IN ('ganho') OR (status IN ('reuniao','proposta'))`).all();
  if (won.length < 2) return { ready: false, n: won.length };
  const count = (arr) => Object.entries(arr.reduce((m, x) => { if (x) m[x] = (m[x] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const niches = count(won.map((w) => w.niche)).slice(0, 5).map(([id, n]) => ({ id, label: NICHE_BY_ID[id]?.label || id, n }));
  const pains = count(won.map((w) => w.pain)).slice(0, 3).map(([id, n]) => ({ id, label: PAIN_LABEL[id] || id, n }));
  const cities = count(won.map((w) => w.city)).slice(0, 5).map(([name, n]) => ({ name, n }));
  const ages = won.map((w) => (w.opened_at ? (Date.now() - Date.parse(w.opened_at)) / (365.25 * 86_400_000) : null)).filter((x) => x != null).sort((a, b) => a - b);
  const medianAge = ages.length ? ages[Math.floor(ages.length / 2)] : null;
  const meiShare = won.filter((w) => w.mei).length / won.length;
  return {
    ready: true,
    n: won.length,
    niches, pains, cities,
    medianAgeYears: medianAge,
    meiShare,
    text: `Seus melhores resultados vêm de ${niches.map((x) => x.label.toLowerCase()).slice(0, 3).join(', ')}${pains[0] ? `, principalmente com a dor "${pains[0].label.toLowerCase()}"` : ''}${medianAge != null ? `, empresas com cerca de ${medianAge < 1 ? 'menos de 1 ano' : `${Math.round(medianAge)} ${Math.round(medianAge) === 1 ? 'ano' : 'anos'}`} de CNPJ` : ''}.`,
  };
}
