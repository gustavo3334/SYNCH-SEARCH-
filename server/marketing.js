// Inteligência de marketing para agências: Perfil do Google, posição no Maps contra os
// concorrentes, nota de presença digital (Raio-X) e fotos mensais dos clientes ganhos.
import { db, getSetting, cacheGet, cacheSet } from './db.js';
import { NICHE_BY_ID } from './niches.js';
import { TRACKING_LABELS } from './tracking.js';

const DAY = 86_400_000;
const parse = (s, fb = null) => { if (s == null) return fb; if (typeof s === 'object') return s; try { return JSON.parse(s); } catch { return fb; } };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const last8 = (p) => String(p || '').replace(/\D/g, '').slice(-8);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function googleKey() { return getSetting('googleKey', '') || ''; }

export const BUSINESS_TYPES = ['agencia', 'tecnologia'];
/** O que a conta vende: 'agencia' (agência de marketing: tráfego pago, Google, redes) ou 'tecnologia' (sites e sistemas). */
export function businessType() {
  const t = getSetting('businessType', null);
  return BUSINESS_TYPES.includes(t) ? t : 'agencia';
}

// ---------------------------------------------------------------- Perfil do Google
const DETAIL_FIELDS = 'id,displayName,rating,userRatingCount,photos,regularOpeningHours,websiteUri,editorialSummary,reviews,nationalPhoneNumber,businessStatus';

/** Resume os detalhes do Google Places no que importa para a agência. Função pura. */
export function summarizeDetails(p, now = Date.now()) {
  const reviews = (p.reviews || []).map((r) => ({ rating: r.rating, text: String(r.text?.text || r.originalText?.text || '').slice(0, 200), at: r.publishTime || null }));
  const recentNegative = reviews.filter((r) => r.rating <= 2 && r.at && now - Date.parse(r.at) < 90 * DAY);
  const lastReviewAt = reviews.map((r) => r.at).filter(Boolean).sort().pop() || null;
  const checks = [
    { key: 'photos', label: '10 ou mais fotos', ok: (p.photos?.length || 0) >= 10 },
    { key: 'hours', label: 'horário de funcionamento', ok: Boolean(p.regularOpeningHours?.weekdayDescriptions?.length) },
    { key: 'website', label: 'link para o site', ok: Boolean(p.websiteUri) },
    { key: 'phone', label: 'telefone', ok: Boolean(p.nationalPhoneNumber) },
    { key: 'description', label: 'descrição da empresa', ok: Boolean(p.editorialSummary?.text) },
    { key: 'reviews', label: '20 ou mais avaliações', ok: (p.userRatingCount || 0) >= 20 },
  ];
  return {
    rating: p.rating ?? null,
    reviews: p.userRatingCount ?? 0,
    photos: p.photos?.length || 0,
    completeness: checks.filter((c) => c.ok).length / checks.length,
    missing: checks.filter((c) => !c.ok).map((c) => c.label),
    recentNegative,
    lastReviewAt,
    fetchedAt: new Date(now).toISOString(),
  };
}

export async function placeDetails(placeId, key = googleKey()) {
  if (!placeId || !key) return null;
  const ck = `gdet:${placeId}`;
  const hit = cacheGet(ck, 7 * DAY);
  if (hit) return hit;
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=pt-BR`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': DETAIL_FIELDS }, signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google Places respondeu ${res.status}`);
  const out = summarizeDetails(await res.json());
  cacheSet(ck, out);
  return out;
}

// ---------------------------------------------------------------- posição no Google Maps
/** Termo e local da busca que um cliente do lead faria ("dentista em Barra, Salvador"). */
export function rankQuery(row) {
  const niche = NICHE_BY_ID[row.niche];
  const term = niche?.google?.[0] || (niche?.label || row.category || 'empresa').toLowerCase();
  const where = [row.neighborhood, row.city].filter(Boolean).join(', ');
  return where ? `${term} em ${where}` : term;
}

/** Acha o lead na lista de resultados (por id do Google, telefone ou nome). Função pura. */
export function rankFromResults(row, places, query) {
  const myName = norm(row.name);
  const myPhone = last8(row.phone);
  const isMe = (p) => (row.google_id && p.id === row.google_id)
    || (myPhone.length === 8 && [p.nationalPhoneNumber, p.internationalPhoneNumber].some((x) => last8(x) === myPhone))
    || (myName.length >= 4 && (norm(p.displayName?.text) === myName || (norm(p.displayName?.text).includes(myName) && myName.length >= 8)));
  const idx = places.findIndex(isMe);
  const list = places.map((p, i) => ({ position: i + 1, name: p.displayName?.text || '—', rating: p.rating ?? null, reviews: p.userRatingCount ?? 0, hasWebsite: Boolean(p.websiteUri) }));
  const competitors = list.filter((_, i) => i !== idx);
  return {
    query,
    position: idx >= 0 ? idx + 1 : null,
    total: places.length,
    top: competitors.slice(0, 3),
    ahead: idx >= 0 ? idx : Math.min(places.length, 20),
    avgReviewsTop: competitors.slice(0, 3).length ? Math.round(competitors.slice(0, 3).reduce((t, c) => t + c.reviews, 0) / competitors.slice(0, 3).length) : null,
    checkedAt: new Date().toISOString(),
  };
}

export async function mapsRank(row, key = googleKey()) {
  if (!key) return null;
  const query = rankQuery(row);
  const ck = `grank:${query}:${row.lat != null ? `${row.lat.toFixed(2)},${row.lon.toFixed(2)}` : ''}`;
  let places = cacheGet(ck, DAY);
  if (!places) {
    const body = { textQuery: query, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 20 };
    if (row.lat != null && row.lon != null) body.locationBias = { circle: { center: { latitude: row.lat, longitude: row.lon }, radius: 4000 } };
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST', signal: AbortSignal.timeout(12_000),
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.userRatingCount,places.websiteUri,places.nationalPhoneNumber,places.internationalPhoneNumber' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Google Places respondeu ${res.status}`);
    places = (await res.json()).places || [];
    cacheSet(ck, places);
  }
  return rankFromResults(row, places, query);
}

// ---------------------------------------------------------------- nota de presença digital
const SITE_POINTS = { ok: 25, weak: 15, unchecked: 12, social: 6, aggregator: 6, dead_free: 3, broken: 3, none: 0 };

/**
 * Nota de presença digital (0–100) com as partes e as 3 maiores oportunidades, em linguagem
 * de dono de negócio. Só entram partes medidas; o que não foi medido não pesa. Função pura.
 */
export function presence(row) {
  const audit = parse(row.audit, {}) || {};
  const gbp = parse(row.gbp, null);
  const rank = parse(row.maps_rank, null);
  const fromGoogle = parse(row.sources, []).includes('google') || Boolean(gbp);
  const kind = audit.kind || (row.website ? 'unchecked' : 'none');
  const working = kind === 'ok' || kind === 'weak';
  const t = audit.tracking || null;
  const parts = [];

  parts.push({ key: 'site', label: 'Site', max: 25, points: SITE_POINTS[kind] ?? 0, measured: true,
    detail: { ok: 'Site no ar, rápido e adaptado ao celular', weak: (audit.issues || [])[0] || 'Site com problemas', unchecked: 'Site ainda não verificado', social: `Só ${audit.platform || 'rede social'}, sem site próprio`, aggregator: `Só página no ${audit.platform || 'marketplace'}`, dead_free: 'Link de site desativado pelo Google', broken: 'Site fora do ar', none: 'Sem site' }[kind] });

  if (working && t) {
    const pts = t.analytics && t.metaPixel ? 10 : t.any ? 6 : 0;
    const have = Object.entries(TRACKING_LABELS).filter(([k]) => t[k]).map(([, l]) => l);
    parts.push({ key: 'tracking', label: 'Medição de resultados', max: 10, points: pts, measured: true, detail: have.length ? `Tem ${have.join(', ')}` : 'Nenhuma ferramenta de medição no site' });
  }

  if (working && (audit.hasWhats != null || audit.hasForm != null)) {
    const conv = [audit.hasWhats && 'botão de WhatsApp', audit.hasForm && 'formulário', audit.hasTel && 'telefone clicável'].filter(Boolean);
    const pts = audit.hasWhats && audit.hasForm ? 10 : audit.hasWhats || audit.hasForm ? 7 : audit.hasTel ? 3 : 0;
    parts.push({ key: 'conversion', label: 'Site pronto para anúncio', max: 10, points: pts, measured: true, detail: conv.length ? `Tem ${conv.join(', ')}` : 'Sem botão de WhatsApp nem formulário: a visita do anúncio não vira contato' });
  }

  const ig = instagramOf(row, audit);
  if (ig.known || (working && t)) {
    const pts = ig.linked ? 10 : ig.known ? 6 : 0;
    parts.push({ key: 'instagram', label: 'Instagram', max: 10, points: pts, measured: true,
      detail: ig.linked ? `${ig.handle ? `@${ig.handle}` : 'Instagram'} ligado ao site` : ig.known ? `${ig.handle ? `@${ig.handle}` : 'Tem Instagram'}${working ? ', mas o site não leva até ele' : ', mas sem site próprio'}` : 'O site não leva a nenhum Instagram' });
  }

  if (gbp) {
    parts.push({ key: 'gbp', label: 'Perfil do Google', max: 25, points: Math.round(gbp.completeness * 25), measured: true, detail: gbp.missing.length ? `Falta: ${gbp.missing.join(', ')}` : 'Perfil completo' });
  } else if (fromGoogle) {
    const pts = ((row.photos || 0) >= 5 ? 9 : 0) + (row.has_hours ? 8 : 0) + (row.website ? 8 : 0);
    parts.push({ key: 'gbp', label: 'Perfil do Google', max: 25, points: pts, measured: true, detail: [(row.photos || 0) < 5 && 'poucas fotos', !row.has_hours && 'sem horário', !row.website && 'sem site no perfil'].filter(Boolean).join(', ') || 'Fotos, horário e site informados' });
  }

  const rating = gbp?.rating ?? row.rating;
  const reviews = gbp?.reviews ?? row.reviews;
  if (fromGoogle && rating != null) {
    let pts = clamp((rating - 3.5) / 1.3, 0, 1) * 12 + Math.min(8, Math.log10(1 + (reviews || 0)) * 4);
    if (gbp?.recentNegative?.length) pts -= 4;
    parts.push({ key: 'reputation', label: 'Reputação no Google', max: 20, points: Math.round(clamp(pts, 0, 20)), measured: true, detail: `${String(rating).replace('.', ',')} estrelas, ${Number(reviews || 0).toLocaleString('pt-BR')} avaliações${gbp?.recentNegative?.length ? `, ${gbp.recentNegative.length === 1 ? '1 negativa recente' : `${gbp.recentNegative.length} negativas recentes`}` : ''}` });
  }

  if (rank) {
    const p = rank.position;
    const pts = p == null ? 0 : p <= 3 ? 20 : p <= 7 ? 12 : 5;
    parts.push({ key: 'maps', label: 'Visibilidade no Google Maps', max: 20, points: pts, measured: true, detail: p == null ? `Não aparece entre os ${rank.total} primeiros em “${rank.query}”` : `${p}º lugar em “${rank.query}”` });
  }

  const max = parts.reduce((s, x) => s + x.max, 0);
  const score = max ? Math.round((parts.reduce((s, x) => s + x.points, 0) / max) * 100) : 0;
  return { score, level: score >= 70 ? 'Boa' : score >= 40 ? 'Regular' : 'Fraca', parts, opportunities: opportunities(row, { audit, gbp, rank, kind, working, t, rating, reviews }), competitors: rank?.top || [], rank };
}

/** O que se sabe do Instagram do lead: pelo cadastro (OpenStreetMap), pelo link do site ou porque o "site" é o próprio Instagram. */
export function instagramOf(row, audit = parse(row.audit, {}) || {}) {
  const fromRow = String(row.instagram || '').match(/(?:instagram\.com\/|@)?([a-z0-9._]{2,30})\/?$/i)?.[1] || null;
  const fromSite = audit.tracking?.instagramHandle || null;
  const isSite = audit.kind === 'social' && audit.platform === 'Instagram';
  const handle = fromSite || fromRow || null;
  return { known: Boolean(handle || isSite || audit.tracking?.instagram), linked: Boolean(audit.tracking?.instagram), handle };
}

function opportunities(row, { audit, gbp, rank, kind, working, t, reviews }) {
  const ops = [];
  if (rank && (rank.position == null || rank.position > 3)) {
    ops.push({ weight: 10, title: 'Aparecer no topo do Google Maps', text: rank.position == null
      ? `Quem procura “${rank.query}” no Google não encontra vocês entre os ${rank.total} primeiros resultados. Os concorrentes aparecem antes.`
      : `Quem procura “${rank.query}” encontra ${rank.position - 1} concorrentes antes de vocês (vocês estão em ${rank.position}º). A maioria dos clientes escolhe entre os 3 primeiros.` });
  }
  if (kind === 'none' || kind === 'social' || kind === 'aggregator') ops.push({ weight: 9, title: 'Ter um site próprio', text: 'Sem site, quem pesquisa no Google não encontra uma página para conhecer a empresa e entrar em contato, e a confiança cai.' });
  if (kind === 'broken' || kind === 'dead_free') ops.push({ weight: 10, title: 'Colocar o site no ar', text: 'O site informado não abre. Quem clica no Google cai numa página de erro e vai para o concorrente.' });
  if (kind === 'weak' && audit.issues?.[0]) ops.push({ weight: 6, title: 'Corrigir o site', text: `${audit.issues[0]}. Isso afasta clientes e prejudica a posição no Google.` });
  if (working && audit.hasWhats === false && audit.hasForm === false) ops.push({ weight: 8, title: 'Transformar visita em contato', text: 'O site não tem botão de WhatsApp nem formulário. Quem chega por um anúncio ou pelo Google não tem um jeito rápido de falar com vocês, e o dinheiro do clique se perde.' });
  if (working && t && !t.instagram && instagramOf(row, audit).known) ops.push({ weight: 3, title: 'Ligar o Instagram ao site', text: 'Vocês têm Instagram, mas o site não leva até ele. Quem pesquisa quer ver fotos e prova de que a empresa está ativa.' });
  if (working && t && !t.any) ops.push({ weight: 8, title: 'Medir de onde vêm os clientes', text: 'O site não tem Pixel do Meta nem Google Analytics. Sem isso, não dá para saber quantos clientes cada real investido em anúncio trouxe.' });
  else if (working && t && t.analytics && !t.metaPixel) ops.push({ weight: 5, title: 'Instalar o Pixel do Meta', text: 'O site mede visitas, mas não tem o Pixel do Meta: anúncios no Instagram e no Facebook ficam sem otimização e sem remarketing.' });
  if (gbp?.missing?.length >= 2) ops.push({ weight: 7, title: 'Completar o Perfil do Google', text: `Faltam itens que o Google usa para decidir quem aparece primeiro: ${gbp.missing.slice(0, 3).join(', ')}.` });
  if (gbp?.recentNegative?.length) ops.push({ weight: 7, title: 'Cuidar das avaliações', text: `Há ${gbp.recentNegative.length === 1 ? 'uma avaliação negativa recente' : `${gbp.recentNegative.length} avaliações negativas recentes`} no Google. Responder com cuidado muda a impressão de quem está pesquisando.` });
  if (rank?.avgReviewsTop && (reviews || 0) < rank.avgReviewsTop / 2) ops.push({ weight: 6, title: 'Conquistar mais avaliações', text: `Vocês têm ${Number(reviews || 0).toLocaleString('pt-BR')} avaliações; os 3 primeiros do Maps têm, em média, ${rank.avgReviewsTop.toLocaleString('pt-BR')}. Avaliação é um dos maiores fatores de posição.` });
  if (rank?.top?.some((c) => c.hasWebsite) && (kind === 'none' || kind === 'social')) ops.push({ weight: 4, title: 'Igualar a concorrência', text: 'Os concorrentes que aparecem antes de vocês no Maps têm site próprio.' });
  return ops.sort((a, b) => b.weight - a.weight).slice(0, 3).map(({ title, text }) => ({ title, text }));
}

const friendly = (e) => (/fetch failed|ENOTFOUND|ECONN|abort|timeout/i.test(`${e?.name} ${e?.message}`)
  ? 'Não consegui falar com o Google agora. Tente de novo em instantes.'
  : /\b(400|401|403)\b/.test(e?.message) ? 'O Google recusou a chave. Confira se a Places API (New) está ativa no projeto.' : e.message);

/** Atualiza Perfil do Google e posição no Maps do lead (quando há chave do Google). */
export async function enrichLead(id) {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  if (!row) throw new Error('Lead não encontrado.');
  const key = googleKey();
  const errors = [];
  if (key) {
    if (row.google_id) {
      try { const d = await placeDetails(row.google_id, key); if (d) db.prepare('UPDATE businesses SET gbp = ? WHERE id = ?').run(JSON.stringify(d), id); } catch (e) { errors.push(friendly(e)); }
    }
    try { const r = await mapsRank(row, key); if (r) db.prepare('UPDATE businesses SET maps_rank = ? WHERE id = ?').run(JSON.stringify(r), id); } catch (e) { errors.push(friendly(e)); }
  }
  return { hasKey: Boolean(key), errors };
}

// ---------------------------------------------------------------- relatório mensal (clientes ganhos)
export function snapshotData(row) {
  const pr = presence(row);
  const audit = parse(row.audit, {}) || {};
  const gbp = parse(row.gbp, null);
  const rank = parse(row.maps_rank, null);
  return {
    score: pr.score,
    parts: pr.parts.map(({ key, label, points, max, detail }) => ({ key, label, points, max, detail })),
    rating: gbp?.rating ?? row.rating ?? null,
    reviews: gbp?.reviews ?? row.reviews ?? null,
    position: rank ? rank.position : undefined,
    query: rank?.query || null,
    siteKind: audit.kind || null,
    tracking: audit.tracking ? Boolean(audit.tracking.any) : null,
    negatives: gbp?.recentNegative?.length ?? null,
  };
}

/** O que melhorou e o que piorou de uma foto mensal para a outra. Função pura. */
export function compareSnapshots(prev, cur) {
  const better = [];
  const worse = [];
  if (!prev) return { better, worse };
  if (cur.score - prev.score >= 5) better.push(`Nota de presença subiu de ${prev.score} para ${cur.score}`);
  if (prev.score - cur.score >= 8) worse.push(`Nota de presença caiu de ${prev.score} para ${cur.score}`);
  if (cur.position !== undefined && prev.position !== undefined) {
    const p0 = prev.position ?? 99; const p1 = cur.position ?? 99;
    if (p1 < p0) better.push(cur.position ? `Subiu para ${cur.position}º no Google Maps${prev.position ? ` (era ${prev.position}º)` : ''}` : '');
    if (p1 - p0 >= 2 || (p0 <= 3 && p1 > 3)) worse.push(cur.position ? `Caiu para ${cur.position}º no Google Maps (era ${prev.position}º)` : 'Saiu dos 20 primeiros do Google Maps');
  }
  if (cur.reviews != null && prev.reviews != null && cur.reviews > prev.reviews) better.push(`${cur.reviews - prev.reviews} avaliações novas no Google`);
  if (cur.rating != null && prev.rating != null) {
    if (cur.rating - prev.rating >= 0.1) better.push(`Nota no Google subiu de ${String(prev.rating).replace('.', ',')} para ${String(cur.rating).replace('.', ',')}`);
    if (prev.rating - cur.rating >= 0.2) worse.push(`Nota no Google caiu de ${String(prev.rating).replace('.', ',')} para ${String(cur.rating).replace('.', ',')}`);
  }
  if ((cur.negatives || 0) > (prev.negatives || 0)) worse.push('Avaliação negativa nova no Google');
  if (['ok', 'weak'].includes(prev.siteKind) && ['broken', 'dead_free'].includes(cur.siteKind)) worse.push('O site saiu do ar');
  if (!['ok', 'weak'].includes(prev.siteKind) && ['ok', 'weak'].includes(cur.siteKind)) better.push('Site no ar');
  if (prev.tracking === false && cur.tracking === true) better.push('Medição de resultados instalada no site');
  if (prev.tracking === true && cur.tracking === false) worse.push('A medição de resultados sumiu do site');
  return { better: better.filter(Boolean), worse };
}

export function snapshotsFor(id) {
  return db.prepare('SELECT id, at, data FROM snapshots WHERE business_id = ? ORDER BY at').all(id).map((s) => ({ ...s, data: parse(s.data, {}) }));
}
