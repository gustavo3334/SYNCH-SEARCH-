// Modelos de site prontos para a empresa do lead: o vendedor escolhe um modelo, o sistema monta a
// página com o nome, o segmento, as cores, as fotos e o WhatsApp da empresa e publica num link
// (/s/:token) para mandar ao cliente como prévia do novo site.
//
// Nada inventado: sem preço, depoimento, prêmio ou número que a empresa não tenha. Nota e
// avaliações aparecem só quando vieram do Google.
import { db, getSetting } from './db.js';
import { NICHE_BY_ID } from './niches.js';
import { classifyPhone } from './scoring.js';
import { contentFor } from './site-content.js';
import { cacheGet, cacheSet } from './db.js';
import { currentAccount } from './tenant.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (h) => /^#[0-9a-f]{6}$/i.test(String(h || '')) ? String(h).toLowerCase() : null;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const c = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const inkOn = (bg) => (lum(bg) > 0.38 ? '#111111' : '#ffffff');
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- modelos
export const TEMPLATES = [
  { id: 'premium', name: 'Premium', fits: ['beauty'], niches: ['estetica'], desc: 'Foto grande, letreiro forte, menu de serviços e agendamento pelo WhatsApp.' },
  { id: 'cardapio', name: 'Cardápio Digital', fits: ['food'], desc: 'Loja de delivery: cardápio com fotos e carrinho que manda o pedido no WhatsApp.' },
  { id: 'agenda', name: 'Agendamento', fits: ['beauty', 'health', 'fitness', 'auto', 'pro', 'edu', 'home', 'stay'], desc: 'Capa com foto e cartão para escolher serviço, dia e período pelo WhatsApp.' },
  { id: 'classico', name: 'Clássico da Casa', fits: ['food', 'beauty', 'auto', 'stay'], desc: 'Foto grande e escura, título forte, cardápio de serviços.' },
  { id: 'impacto', name: 'Impacto', fits: ['food', 'fitness', 'shop', 'auto'], desc: 'Letras enormes sobre cor viva, para chamar atenção.' },
  { id: 'editorial', name: 'Editorial', fits: ['health', 'pro', 'beauty', 'edu', 'home'], desc: 'Claro e elegante, texto ao lado da foto.' },
  { id: 'urbano', name: 'Urbano Neon', fits: ['food', 'fitness', 'auto', 'shop'], desc: 'Fundo escuro, neon e título inclinado.' },
  { id: 'leve', name: 'Leve', fits: ['food', 'beauty', 'health', 'edu', 'shop'], desc: 'Cores suaves e cards arredondados.' },
  { id: 'cartao', name: 'Cartão Digital', fits: ['food', 'beauty', 'health', 'pro', 'auto', 'shop', 'fitness', 'edu', 'home', 'stay', 'biz'], desc: 'Uma página de links: WhatsApp, Instagram, mapa.' },
  { id: 'corporativo', name: 'Corporativo', fits: ['pro', 'biz', 'home', 'health', 'edu'], desc: 'Sóbrio e confiável, com etapas de atendimento.' },
  { id: 'vitrine', name: 'Vitrine', fits: ['shop', 'food', 'home', 'stay', 'beauty'], desc: 'Galeria de fotos em destaque.' },
];
const TPL = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

export function templatesFor(nicheId) {
  const n = NICHE_BY_ID[nicheId];
  const c = contentFor(nicheId, n?.group, n?.label);
  const rec = TEMPLATES.filter((t) => t.fits.includes(c.group) || (t.niches || []).includes(nicheId)).map((t) => t.id);
  return { group: c.group, recommended: rec, all: TEMPLATES.map((t) => ({ ...t, recommended: rec.includes(t.id) })) };
}


// ---------------------------------------------------------------- fotos
// Fotos por assunto: cada busca (capa, cada categoria, cada item do cardápio) tem a sua lista.
// Ordem de preferência: fotos da própria empresa no Google; Pexels (com PEXELS_API_KEY);
// fotos CC0 do rawpixel (via Openverse, sem chave); outras fotos com licença comercial.
const UA = 'SynchSearch/1.0 (prospeccao)';
const BAD_TITLE = /png|clip ?art|illustration|sticker|vector|vintage|drawing|mockup|logo|icon|template|psd|transparent|kitchen,|geograph/i;

async function googlePhotos(row) {
  const key = getSetting('googleKey', '');
  if (!key || !row.google_id) return [];
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(row.google_id)}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'photos' }, signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const j = await res.json();
  return (j.photos || []).slice(0, 8).map((p) => ({ google: p.name, own: true, credit: (p.authorAttributions || []).map((a) => a.displayName).filter(Boolean).join(', ') || 'Google' }));
}

async function pexels(q) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=10&orientation=landscape`, { headers: { Authorization: key, 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    return ((await res.json()).photos || []).map((p) => ({ url: p.src?.large || p.src?.large2x, credit: `Foto de ${p.photographer} no Pexels`, link: p.url, pexels: true })).filter((p) => p.url);
  } catch { return null; }
}

// O Openverse sem cadastro aceita poucas buscas por minuto: uma de cada vez, com intervalo.
let ovChain = Promise.resolve();
const ovWait = () => { const p = ovChain.then(() => new Promise((r) => setTimeout(r, 3500))); ovChain = p; return p; };
async function openverse(q, extra) {
  await ovWait();
  const url = `https://api.openverse.org/v1/images/?format=json&q=${encodeURIComponent(q)}&category=photograph&page_size=20&mature=false${extra}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Openverse ${res.status}`);
  return ((await res.json()).results || [])
    .filter((r) => /^https:\/\//.test(r.url || '') && !BAD_TITLE.test(r.title || '') && (r.width || 1) >= (r.height || 1) * 0.9)
    .map((r) => ({ url: r.url, credit: `${r.title ? `“${String(r.title).slice(0, 50)}”` : 'Foto'}${r.creator ? ` por ${String(r.creator).slice(0, 40)}` : ''} (${String(r.license || '').toUpperCase()} ${r.license_version || ''})`.trim(), link: r.foreign_landing_url || null, cc0: r.license === 'cc0' }));
}

/** Lista de fotos de um assunto, guardada por 14 dias (falhas: tenta de novo em 30 min). */
async function stock(q) {
  const ck = `photos:${q}`;
  const hit = cacheGet(ck, 14 * 86_400_000);
  if (hit && (hit.list.length || cacheGet(ck, 1_800_000))) return hit.list;
  let list = await pexels(q);
  if (!list) {
    try {
      list = await openverse(q, '&source=rawpixel');
      if (list.length < 4) list = [...list, ...(await openverse(q, '&license_type=commercial,modification&aspect_ratio=wide'))];
    } catch { list = []; }
  }
  cacheSet(ck, { list });
  return list;
}

/** Assuntos de foto de um segmento: capa, sobre, categorias e itens do cardápio. */
export function photoQueries(nicheId) {
  const n = NICHE_BY_ID[nicheId];
  const c = contentFor(nicheId, n?.group, n?.label);
  return [...new Set([...c.queries, ...c.services.map((s) => s[2]).filter(Boolean), ...(c.menu || []).map((m) => m.q)])].slice(0, 8);
}

/** Fotos para o site do lead: { own: fotos da empresa, pools: { assunto: [fotos] } }. */
export async function photosFor(row) {
  const ck = `sitephotos3:${currentAccount()}:${row.id}:${row.niche}`;
  const hit = cacheGet(ck, 7 * 86_400_000);
  if (hit && Object.values(hit.pools).some((l) => l.length)) return hit;
  let own = [];
  try { own = await googlePhotos(row); } catch { own = []; }
  const pools = {};
  for (const q of photoQueries(row.niche)) pools[q] = await stock(q);
  const out = { own, pools };
  cacheSet(ck, out);
  return out;
}

/** Endereço público de uma foto do Google (a chave fica no servidor). */
export async function googlePhotoUri(name) {
  const key = getSetting('googleKey', '');
  if (!key || !/^places\/[^/]+\/photos\/[\w-]+$/.test(String(name || ''))) return null;
  const ck = `gphoto:${name}`;
  const hit = cacheGet(ck, 3_000_000);
  if (hit) return hit;
  const res = await fetch(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=1600&skipHttpRedirect=true&key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const uri = (await res.json()).photoUri || null;
  if (uri) cacheSet(ck, uri);
  return uri;
}

/** Escolhe fotos sem repetir: primeiro do assunto pedido, depois de qualquer outro. */
function picker(d) {
  const used = new Set();
  const all = Object.values(d.pool || {}).flat();
  const take = (list) => { const p = (list || []).find((x) => x && !used.has(x.url)); if (p) used.add(p.url); return p || null; };
  return {
    own: (i) => d.own?.[i] || null,
    q: (q, strict = false) => take(d.pool?.[q]) || (strict ? null : take(all)),
    /** Para listas longas (cardápio): sem foto nova, repete uma do mesmo assunto em vez de deixar vazio. */
    any: (q) => take(d.pool?.[q]) || take(all) || (d.pool?.[q] || [])[0] || all[0] || null,
  };
}

// ---------------------------------------------------------------- dados do site
export function siteData(row, { accent = null, photos = null, photoBase = '' } = {}) {
  const n = NICHE_BY_ID[row.niche];
  const c = contentFor(row.niche, n?.group, n?.label);
  const pal = [...c.palette];
  if (hex(accent)) pal[2] = hex(accent);
  const ph = classifyPhone(row.phone);
  const digits = String(ph.digits || '').replace(/\D/g, '');
  const full = digits ? (digits.startsWith('55') ? digits : `55${digits}`) : '';
  const name = String(row.name || 'Sua empresa').trim();
  const msg = `Olá, ${name}! Vi o site de vocês e quero mais informações.`;
  const city = String(row.city || '').trim();
  const where = [row.neighborhood, city].filter(Boolean).join(', ');
  let ig = String(row.instagram || '').trim();
  if (ig && !/^https?:/.test(ig)) ig = `https://instagram.com/${ig.replace(/^@/, '')}`;
  const address = row.address || where;
  return {
    name, label: c.label, group: c.group, kicker: c.kicker, heads: c.heads, sub: c.sub,
    services: c.services, cta: c.cta, cta2: c.cta2, nav: c.nav || 'Serviços', title: c.title || 'O que fazemos',
    about: c.about || c.sub, features: c.features || [], icon: c.icon || 'pro',
    niche: row.niche, pal, where, address,
    phone: row.phone || '',
    waUrl: ph.kind === 'mobile' && full ? `https://wa.me/${full}?text=${encodeURIComponent(msg)}` : null,
    telUrl: full ? `tel:+${full}` : null,
    mapsUrl: row.maps_url || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}` : null),
    mapEmbed: address ? `https://www.google.com/maps?q=${encodeURIComponent(`${name}, ${address}`)}&output=embed` : null,
    instagram: ig || null,
    rating: row.rating && row.reviews ? { value: Number(row.rating).toFixed(1).replace('.', ','), count: row.reviews } : null,
    menu: c.menu || null,
    queries: c.queries,
    own: (photos?.own || []).map((p, i) => ({ url: p.google ? `${photoBase}/foto/${i}` : p.url, credit: p.credit, own: true })),
    pool: Object.fromEntries(Object.entries(photos?.pools || {}).map(([q, l]) => [q, l.map((p) => ({ url: p.url, credit: p.credit, link: p.link || null, pexels: Boolean(p.pexels) }))])),
    photos: [],
  };
}

// ---------------------------------------------------------------- ícones (traço simples, desenhados aqui)
const ICONS = {
  food: '<path d="M4 11h16a8 8 0 0 1-16 0Z"/><path d="M7 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M17 7c0-1.5 1-2 1-3.5"/>',
  health: '<path d="M12 21s-7.5-4.6-9.3-9.4C1.4 8.1 3.6 4.5 7.2 4.5c2 0 3.6 1.2 4.8 2.9 1.2-1.7 2.8-2.9 4.8-2.9 3.6 0 5.8 3.6 4.5 7.1C19.5 16.4 12 21 12 21Z"/>',
  beauty: '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="M8.5 8.5 20 19M8.5 15.5 20 5"/>',
  fitness: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  edu: '<path d="M2 9l10-5 10 5-10 5Z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  auto: '<path d="M3 13l2-5h14l2 5v5H3Z"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  pro: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
  shop: '<path d="M5 8h14l-1 12H6Z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  biz: '<path d="M3 20V10l6 4V10l6 4V6h6v14Z"/>',
  stay: '<path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>',
  pin: '<path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  wa: '<path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.5L3.5 20.5l1.4-4.3A8.5 8.5 0 1 1 20.5 11.6Z"/><path d="M9 8.5c0 3.5 2.5 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1-.4-2.3-1.7-2.7-2.7l.8-1-1-2Z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ig: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r="1"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>',
};
const ic = (k, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ICONS.pro}</svg>`;

// ---------------------------------------------------------------- temas dos 8 modelos
// Todos usam a mesma estrutura completa (menu, capa, destaques, categorias com foto, sobre,
// galeria, avaliação real, mapa, chamada final e rodapé); o tema muda tipografia, cores,
// cantos e o desenho da capa.
const FONT_CSS = {
  classico: ['Playfair+Display:wght@700;800;900', 'DM+Sans:wght@400;500;700'],
  impacto: ['Anton', 'Archivo:wght@400;600;800'],
  editorial: ['Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700', 'Inter:wght@400;500;600;700'],
  urbano: ['Bebas+Neue', 'Space+Grotesk:wght@400;500;700'],
  leve: ['Nunito:wght@600;800;900', 'Nunito:wght@400;600'],
  cartao: ['Poppins:wght@600;700;800', 'Poppins:wght@400;500'],
  corporativo: ['Manrope:wght@700;800', 'Manrope:wght@400;500;600'],
  vitrine: ['Syne:wght@600;700;800', 'Inter:wght@400;500;600'],
};
function theme(tpl, pal) {
  const [, , ac, ac2] = pal;
  const T = {
    classico: { dark: true, bg: '#0e0b09', alt: '#17120e', card: '#1d1712', ink: '#f7efe6', mute: '#c9b9a8', line: '#ffffff1a', disp: "'Playfair Display',serif", body: "'DM Sans',sans-serif", dw: 900, r: 20, hero: 'full', btnR: 999, upper: false },
    impacto: { dark: false, bg: ac2, alt: mix(ac2, '#ffffff', 0.55), card: '#111111', cardInk: '#ffffff', ink: inkOn(ac2), mute: inkOn(ac2) === '#111111' ? '#3a3a3a' : '#e8e8e8', line: '#00000022', disp: "'Anton',sans-serif", body: "'Archivo',sans-serif", dw: 400, r: 14, hero: 'split', btnR: 8, upper: true, btnBg: '#111111', btnInk: '#ffffff' },
    editorial: { dark: false, bg: '#f7f5f1', alt: '#efebe4', card: '#ffffff', ink: '#171512', mute: '#5c574f', line: '#17151214', disp: "'Fraunces',serif", body: "'Inter',sans-serif", dw: 600, r: 18, hero: 'arch', btnR: 10, upper: false },
    urbano: { dark: true, bg: '#09090e', alt: '#111119', card: '#15151f', ink: '#eeeefa', mute: '#a5a5bd', line: `${ac}40`, disp: "'Bebas Neue',sans-serif", body: "'Space Grotesk',sans-serif", dw: 400, r: 16, hero: 'center', btnR: 12, upper: true, glow: true },
    leve: { dark: false, bg: mix(ac, '#ffffff', 0.92), alt: '#ffffff', card: '#ffffff', ink: '#1f1d2b', mute: '#5b5870', line: '#00000010', disp: "'Nunito',sans-serif", body: "'Nunito',sans-serif", dw: 900, r: 28, hero: 'blob', btnR: 999, upper: false },
    cartao: { dark: true, bg: '#0f0d16', alt: '#16131f', card: '#1c1828', ink: '#ffffff', mute: '#b9b4cc', line: '#ffffff1a', disp: "'Poppins',sans-serif", body: "'Poppins',sans-serif", dw: 800, r: 22, hero: 'card', btnR: 16, upper: false },
    corporativo: { dark: false, bg: '#f4f6f9', alt: '#ffffff', card: '#ffffff', ink: '#0d1726', mute: '#4a5568', line: '#0d172614', disp: "'Manrope',sans-serif", body: "'Manrope',sans-serif", dw: 800, r: 14, hero: 'navy', btnR: 10, upper: false, navy: '#0d1726' },
    vitrine: { dark: false, bg: '#fafaf7', alt: '#f1f0ea', card: '#ffffff', ink: '#141414', mute: '#55554f', line: '#14141414', disp: "'Syne',sans-serif", body: "'Inter',sans-serif", dw: 800, r: 22, hero: 'mosaic', btnR: 999, upper: false },
  }[tpl] || {};
  return { ac, ac2, onAc: inkOn(ac), ...T };
}

// ---------------------------------------------------------------- peças
const sectionIds = { cat: 'servicos', about: 'sobre', loc: 'contato' };
function photoUrl(d, i) { return d.photos[i]?.url || null; }
function img(d, i, t, cls = '', alt = '') {
  const u = photoUrl(d, i);
  if (u) return `<div class="ph ${cls}" style="background-image:url('${esc(u)}')" role="img" aria-label="${esc(alt || d.name)}"></div>`;
  return `<div class="ph art ${cls}" aria-hidden="true">${ic(d.icon, 64)}</div>`;
}
function btnMain(d, extra = '') {
  if (d.waUrl) return `<a class="b b1 ${extra}" href="${esc(d.waUrl)}" target="_blank" rel="noopener">${ic('wa', 18)}${esc(d.cta)}</a>`;
  if (d.telUrl) return `<a class="b b1 ${extra}" href="${esc(d.telUrl)}">${ic('phone', 18)}Ligar ${esc(d.phone)}</a>`;
  return '';
}
const btnGhost = (d, href = `#${sectionIds.cat}`) => `<a class="b b2" href="${href}">${esc(d.cta2)}</a>`;

function nav(d, t) {
  return `<header class="nav${t.hero === 'full' || t.hero === 'center' ? ' over' : ''}"><div class="wrap navin">
<a class="logo" href="#">${esc(d.name)}</a>
<nav class="links"><a href="#${sectionIds.cat}">${esc(d.nav)}</a><a href="#${sectionIds.about}">Sobre</a><a href="#${sectionIds.loc}">Contato</a></nav>
${btnMain(d, 'sm')}</div></header>`;
}

function chips(d) {
  return [
    d.rating && `<span class="chip">${ic('star', 16)}<b>${esc(d.rating.value)}</b> no Google · ${esc(d.rating.count)} avaliações</span>`,
    d.where && `<span class="chip">${ic('pin', 16)}${esc(d.where)}</span>`,
    d.waUrl && `<span class="chip">${ic('wa', 16)}Atendimento pelo WhatsApp</span>`,
  ].filter(Boolean).join('');
}

function heroType(d, t) {
  const k = `<span class="kick">${esc(d.label || d.kicker)}${d.where ? ` · ${esc(d.where)}` : ''}</span>`;
  return `<section class="hero htype"><div class="wrap hin">${k}<h1>${esc(d.heads[0])}</h1><p class="lead">${esc(d.sub)}</p><div class="acts">${btnMain(d)}${btnGhost(d)}</div><div class="chips">${chips(d)}</div></div></section>`;
}
function hero(d, t) {
  if (!photoUrl(d, 0) && t.hero !== 'card') return heroType(d, t);
  const h = esc(t.hero === 'split' || t.hero === 'center' ? d.heads[0] : t.hero === 'arch' || t.hero === 'mosaic' ? (d.heads[1] || d.heads[0]) : t.hero === 'blob' ? (d.heads[2] || d.heads[0]) : d.heads[0]);
  const k = `<span class="kick">${esc(d.label || d.kicker)}${d.where ? ` · ${esc(d.where)}` : ''}</span>`;
  const acts = `<div class="acts">${btnMain(d)}${btnGhost(d)}</div><div class="chips">${chips(d)}</div>`;
  if (t.hero === 'full') return `<section class="hero hfull">${img(d, 0, t, 'hbg')}<div class="wrap hin">${k}<h1>${h}</h1><p class="lead">${esc(d.sub)}</p>${acts}</div></section>`;
  if (t.hero === 'center') return `<section class="hero hcenter">${img(d, 0, t, 'hbg')}<div class="wrap hin">${k}<h1>${h.replace(/(\S+)([.!]?)$/, '<em>$1</em>$2')}</h1><p class="lead">${esc(d.sub)}</p>${acts}</div></section>`;
  if (t.hero === 'mosaic') return `<section class="hero hmosaic"><div class="wrap"><div class="htx">${k}<h1>${h}</h1><p class="lead">${esc(d.sub)}</p>${acts}</div><div class="mos">${img(d, 0, t, 'm0')}${img(d, 1, t, 'm1')}${img(d, 2, t, 'm2')}${img(d, 6, t, 'm3')}</div></div></section>`;
  if (t.hero === 'card') {
    return `<section class="hero hcard"><div class="wrap hgrid"><div class="htx">${k}<h1>${h}</h1><p class="lead">${esc(d.sub)}</p>${acts}</div>
<div class="pcard">${img(d, 0, t, 'pcov')}<div class="pav">${img(d, 5, t, 'pavi')}</div><b>${esc(d.name)}</b><small>${esc(d.label)}</small>
<div class="plinks">${d.waUrl ? `<a class="pl p" href="${esc(d.waUrl)}" target="_blank" rel="noopener">${ic('wa', 18)}WhatsApp</a>` : ''}${d.instagram ? `<a class="pl" href="${esc(d.instagram)}" target="_blank" rel="noopener">${ic('ig', 18)}Instagram</a>` : ''}${d.mapsUrl ? `<a class="pl" href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">${ic('pin', 18)}Como chegar</a>` : ''}${d.telUrl ? `<a class="pl" href="${esc(d.telUrl)}">${ic('phone', 18)}Ligar</a>` : ''}</div></div></div></section>`;
  }
  // split / arch / blob / navy: texto ao lado da foto
  return `<section class="hero hside h${t.hero}"><div class="wrap hgrid"><div class="htx">${k}<h1>${h}</h1><p class="lead">${esc(d.sub)}</p>${acts}</div><div class="hpic">${img(d, 0, t, 'hp')}${t.hero === 'split' ? `<span class="sticker">${esc(d.cta)}!</span>` : ''}</div></div></section>`;
}

function features(d) {
  if (!d.features.length) return '';
  return `<section class="feat"><div class="wrap fgrid">${d.features.map(([a, b]) => `<div class="fi"><span class="fic">${ic('check', 20)}</span><div><b>${esc(a)}</b><p>${esc(b)}</p></div></div>`).join('')}</div></section>`;
}

function categories(d) {
  return `<section class="sec" id="${sectionIds.cat}"><div class="wrap"><div class="shead"><span class="kick">${esc(d.nav)}</span><h2>${esc(d.title)}</h2></div>
<div class="cgrid">${d.services.map(([a, b], i) => `<article class="cc">${photoUrl(d, i + 1) ? img(d, i + 1, null, 'cimg', a) : `<span class="cnum">0${i + 1}</span>`}<div class="cbody"><h3>${esc(a)}</h3><p>${esc(b)}</p>${d.waUrl ? `<a class="clink" href="${esc(d.waUrl)}" target="_blank" rel="noopener">Pedir pelo WhatsApp →</a>` : ''}</div></article>`).join('')}</div></div></section>`;
}

function about(d) {
  return `<section class="sec alt" id="${sectionIds.about}"><div class="wrap agrid${photoUrl(d, 5) ? '' : ' solo'}">${photoUrl(d, 5) ? img(d, 5, null, 'aimg') : ''}<div class="atx"><span class="kick">Sobre</span><h2>${esc(d.name)}</h2><p class="lead">${esc(d.about)}</p>
<ul class="alist">${d.features.map(([a]) => `<li>${ic('check', 18)}${esc(a)}</li>`).join('')}</ul>${btnMain(d)}</div></div></section>`;
}

function gallery(d) {
  const ids = [6, 7, 8].filter((i) => d.photos[i]);
  if (ids.length < 3) return '';
  return `<section class="sec gal"><div class="wrap ggrid">${ids.map((i) => img(d, i, null, 'gimg')).join('')}</div></section>`;
}

function review(d) {
  if (!d.rating) return '';
  return `<section class="sec rev"><div class="wrap"><div class="rbox"><div class="rnum">${esc(d.rating.value)}</div><div><div class="stars">${ic('star', 22).repeat(5)}</div><b>Nota ${esc(d.rating.value)} no Google</b><p>${esc(d.rating.count)} avaliações de clientes${d.where ? ` em ${esc(d.where)}` : ''}.</p></div>${d.mapsUrl ? `<a class="b b2" href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">Ver avaliações</a>` : ''}</div></div></section>`;
}

function location(d) {
  const items = [
    d.address && `<li>${ic('pin', 20)}<span>${d.mapsUrl ? `<a href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">${esc(d.address)}</a>` : esc(d.address)}</span></li>`,
    d.phone && `<li>${ic('phone', 20)}<span>${d.telUrl ? `<a href="${esc(d.telUrl)}">${esc(d.phone)}</a>` : esc(d.phone)}</span></li>`,
    d.waUrl && `<li>${ic('wa', 20)}<span><a href="${esc(d.waUrl)}" target="_blank" rel="noopener">Chamar no WhatsApp</a></span></li>`,
    d.instagram && `<li>${ic('ig', 20)}<span><a href="${esc(d.instagram)}" target="_blank" rel="noopener">Instagram</a></span></li>`,
  ].filter(Boolean).join('');
  return `<section class="sec" id="${sectionIds.loc}"><div class="wrap lgrid"><div><span class="kick">Contato</span><h2>Fale com a gente</h2><ul class="llist">${items}</ul>${btnMain(d)}</div>
${d.mapEmbed ? `<div class="map"><iframe title="Mapa" src="${esc(d.mapEmbed)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>` : img(d, 6, null, 'map')}</div></section>`;
}

function ctaBand(d) {
  return `<section class="band"><div class="wrap bin"><h2>${esc(d.heads[0])}</h2>${btnMain(d)}</div></section>`;
}

function credits(d) {
  const ps = d.photos.filter(Boolean);
  if (!ps.length) return '';
  const own = ps.some((p) => p.own);
  const stock = ps.filter((p) => !p.own);
  const px = stock.some((p) => p.pexels);
  return `<p class="cred">${own ? 'Fotos do Perfil da empresa no Google. ' : ''}${stock.length ? (px ? 'Fotos ilustrativas: <a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a>.' : `Fotos ilustrativas (Creative Commons): ${stock.slice(0, 3).map((p) => (p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.credit)}</a>` : esc(p.credit))).join('; ')}.`) : ''}</p>`;
}

function footer(d, opt) {
  const text = `Olá! Vi a prévia do novo site da ${d.name} e quero saber mais.`;
  const href = opt.agencyPhone ? `https://wa.me/${String(opt.agencyPhone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : null;
  return `<footer class="ft"><div class="wrap fcols"><div><b class="logo">${esc(d.name)}</b><p>${esc(d.label || d.kicker)}${d.where ? ` em ${esc(d.where)}` : ''}.</p></div>
<div><b>Navegue</b><a href="#${sectionIds.cat}">${esc(d.nav)}</a><a href="#${sectionIds.about}">Sobre</a><a href="#${sectionIds.loc}">Contato</a></div>
<div><b>Atendimento</b>${d.phone ? `<span>${esc(d.phone)}</span>` : ''}${d.address ? `<span>${esc(d.address)}</span>` : ''}</div></div>
<div class="wrap fbot"><span>© ${new Date().getFullYear()} ${esc(d.name)}</span>${credits(d)}</div></footer>
${d.waUrl ? `<a class="fab" href="${esc(d.waUrl)}" target="_blank" rel="noopener" aria-label="WhatsApp">${ic('wa', 28)}</a>` : ''}
${opt.preview ? `<div class="pv"><span>Prévia do novo site da <b>${esc(d.name)}</b>${opt.agency ? `, criada por <b>${esc(opt.agency)}</b>` : ''}.</span>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">Quero este site</a>` : ''}</div><div style="height:84px"></div>` : ''}`;
}

// ---------------------------------------------------------------- CSS
function css(t, tpl) {
  const disp = t.disp; const up = t.upper ? 'text-transform:uppercase;' : '';
  const btnBg = t.btnBg || t.ac; const btnInk = t.btnInk || t.onAc;
  const cardInk = t.cardInk || t.ink;
  return `:root{--bg:${t.bg};--alt:${t.alt};--card:${t.card};--ink:${t.ink};--mute:${t.mute};--line:${t.line};--ac:${t.ac};--ac2:${t.ac2};--r:${t.r}px}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}body{background:var(--bg);color:var(--ink);font:16px/1.65 ${t.body};-webkit-font-smoothing:antialiased}
a{color:inherit}img{max-width:100%;display:block}.wrap{width:min(1180px,100% - 40px);margin-inline:auto}
h1,h2,h3{font-family:${disp};font-weight:${t.dw};${up}letter-spacing:${t.upper ? '.005em' : '-.02em'};line-height:${t.upper ? '.92' : '1.05'}}
h2{font-size:clamp(32px,4.4vw,${t.upper ? 64 : 52}px);margin:6px 0 0}h3{font-size:${t.upper ? 26 : 21}px;line-height:1.15}
.kick{display:inline-block;font:600 13px ${t.body};letter-spacing:.08em;text-transform:uppercase;color:${t.dark ? 'var(--ac2)' : 'var(--ac)'}}
.lead{font-size:18px;color:var(--mute);max-width:48ch}
.ph{background-size:cover;background-position:center;background-color:${t.dark ? '#ffffff0d' : '#00000008'}}
.ph.art{display:grid;place-items:center;color:${t.dark ? '#ffffffaa' : '#ffffffdd'};background:radial-gradient(120% 90% at 20% 10%,${mix(t.ac2, '#ffffff', 0.15)},transparent 60%),linear-gradient(135deg,${t.ac},${mix(t.ac, '#000000', 0.35)})}
.b{display:inline-flex;align-items:center;gap:9px;text-decoration:none;font-weight:700;padding:15px 24px;border-radius:${t.btnR}px;transition:transform .15s,box-shadow .15s,background .15s;${t.upper ? 'text-transform:uppercase;letter-spacing:.04em;' : ''}}
.b1{background:${btnBg};color:${btnInk};box-shadow:0 10px 30px -10px ${btnBg}${t.glow ? `,0 0 30px ${t.ac}88` : ''}}.b1:hover{transform:translateY(-2px)}
.b2{border:1.5px solid ${t.dark ? '#ffffff40' : 'currentColor'};color:inherit}.b2:hover{background:${t.dark ? '#ffffff12' : '#00000008'}}
.b.sm{padding:10px 18px;font-size:14px}
/* menu */
.nav{position:sticky;top:0;z-index:40;background:${t.hero === 'navy' ? t.navy : t.dark ? `${t.bg}e6` : `${t.bg}ee`};backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.nav.over{position:fixed;left:0;right:0;background:linear-gradient(180deg,#000000a0,transparent);border:0;color:#fff}
.navin{display:flex;align-items:center;gap:28px;height:74px}.logo{font:${t.dw} 22px ${disp};${up}text-decoration:none;letter-spacing:-.01em;${t.hero === 'navy' ? 'color:#fff;' : ''}}
.links{display:flex;gap:26px;margin-left:auto;font-weight:600;font-size:15px}.links a{text-decoration:none;opacity:.85;${t.hero === 'navy' ? 'color:#fff;' : ''}}.links a:hover{opacity:1}
@media (max-width:760px){.links{display:none}.navin{justify-content:space-between}}
/* capa */
.hero{position:relative}.chips{display:flex;flex-wrap:wrap;gap:10px;margin-top:26px}
.chip{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:999px;font-size:14px;background:${t.dark || t.hero === 'navy' ? '#ffffff14' : '#ffffffcc'};border:1px solid ${t.dark || t.hero === 'navy' ? '#ffffff22' : '#00000012'};${t.hero === 'split' ? 'color:#111;background:#fff;' : ''}}
.chip svg{color:${t.dark ? 'var(--ac2)' : 'var(--ac)'}}.acts{display:flex;flex-wrap:wrap;gap:12px;margin-top:30px}
.htype{padding:150px 0 110px;text-align:center;overflow:hidden;${t.hero === 'navy' ? `background:${t.navy};color:#fff;` : ''}background-image:radial-gradient(60% 70% at 15% 10%,${t.ac}55,transparent 60%),radial-gradient(50% 60% at 90% 30%,${t.ac2}44,transparent 60%)}
.htype h1{font-size:clamp(54px,9vw,${t.upper ? 170 : 116}px);max-width:14ch;margin:16px auto 20px}.htype .lead{margin-inline:auto}.htype .acts,.htype .chips{justify-content:center}.htype .hin{padding:0}
.cnum{display:block;padding:22px 20px 0;font:${t.dw} 44px/1 ${disp};color:${t.card === '#111111' ? 'var(--ac2)' : 'var(--ac)'}}
.agrid.solo{grid-template-columns:1fr;max-width:760px}
.hfull,.hcenter{min-height:100vh;display:flex;align-items:flex-end;color:#fff;overflow:hidden}
.hfull .hbg,.hcenter .hbg{position:absolute;inset:0}.hfull:after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,#0000 20%,#000c 75%,var(--bg))}
.hcenter{align-items:center;text-align:center}.hcenter:after{content:'';position:absolute;inset:0;background:radial-gradient(80% 70% at 50% 45%,#0007,var(--bg) 90%)}
.hcenter .acts,.hcenter .chips{justify-content:center}.hcenter .lead{margin-inline:auto}
.hin{position:relative;z-index:2;padding:140px 0 90px}.hfull .lead,.hcenter .lead{color:#ffffffd9}
.hfull h1{font-size:clamp(48px,8.5vw,112px);max-width:13ch;margin:14px 0 18px}
.hcenter h1{font-size:clamp(72px,14vw,190px);margin:10px 0 16px;${t.glow ? `text-shadow:0 0 24px ${t.ac},0 0 70px ${t.ac}99;transform:rotate(-3deg);` : ''}}.hcenter h1 em{font-style:normal;color:var(--ac2)}
.hside{padding:${t.hero === 'navy' ? '0' : '40px'} 0 70px;${t.hero === 'navy' ? `background:${t.navy};color:#fff;` : ''}}
.hgrid{display:grid;grid-template-columns:1.05fr 1fr;gap:56px;align-items:center;${t.hero === 'navy' ? 'padding:50px 0 90px;' : ''}}
.hside h1,.hcard h1{font-size:clamp(46px,${t.upper ? '9vw' : '6.4vw'},${t.upper ? 132 : 84}px);margin:14px 0 18px;${t.upper ? 'max-width:8ch;' : ''}}.hnavy .lead{color:#ffffffbf}
.hpic{position:relative}.hp{aspect-ratio:${t.hero === 'arch' ? '4/5' : t.hero === 'blob' ? '1' : '5/4'};border-radius:${t.hero === 'arch' ? '400px 400px 24px 24px' : t.hero === 'blob' ? '42% 58% 55% 45% / 48% 42% 58% 52%' : 'var(--r)'};box-shadow:${t.hero === 'split' ? '14px 14px 0 #111' : '0 30px 70px -20px #0006'};${t.hero === 'split' ? 'transform:rotate(2.5deg);' : ''}}
.sticker{position:absolute;left:-18px;bottom:28px;background:#111;color:var(--ac2);font:400 26px ${disp};${up}padding:10px 18px;border-radius:10px;transform:rotate(-6deg)}
.hmosaic{padding:30px 0 70px}.hmosaic .wrap{display:grid;grid-template-columns:1fr 1.1fr;gap:44px;align-items:center}.hmosaic h1{font-size:clamp(44px,6.6vw,92px);margin:14px 0 18px}
.mos{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:200px 200px;gap:12px}.mos .ph{border-radius:var(--r)}.m0{grid-row:span 2}
.hcard{padding:40px 0 80px;background:radial-gradient(70% 60% at 85% 10%,${t.ac}55,transparent 70%)}
.pcard{background:var(--card);border:1px solid var(--line);border-radius:28px;padding:0 0 22px;text-align:center;overflow:hidden;box-shadow:0 40px 90px -30px ${t.ac}88}
.pcov{height:170px}.pav{width:108px;height:108px;margin:-54px auto 12px;border-radius:50%;border:4px solid var(--card);overflow:hidden}.pavi{width:100%;height:100%}
.pcard b{display:block;font:800 22px ${disp}}.pcard small{color:var(--mute)}.plinks{display:grid;gap:10px;padding:18px 22px 0}
.pl{display:flex;align-items:center;justify-content:center;gap:8px;padding:14px;border-radius:14px;text-decoration:none;font-weight:600;background:#ffffff10;border:1px solid var(--line)}.pl.p{background:linear-gradient(135deg,var(--ac),var(--ac2));color:${t.onAc};border:0}
@media (max-width:880px){.hgrid,.hmosaic .wrap{grid-template-columns:1fr;gap:34px}.hp{transform:none}.sticker{left:10px}}
/* diferenciais */
.feat{padding:34px 0;border-block:1px solid var(--line);background:${t.hero === 'split' ? '#111' : 'var(--alt)'};${t.hero === 'split' ? 'color:#fff;' : ''}}
.fgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.fi{display:flex;gap:14px;align-items:flex-start}.fi b{display:block;font-size:17px}.fi p{font-size:14.5px;opacity:.75}
.fic{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:var(--ac);color:${t.onAc}}
@media (max-width:760px){.fgrid{grid-template-columns:1fr}}
/* seções */
.sec{padding:96px 0}.sec.alt{background:var(--alt)}.shead{margin-bottom:38px;max-width:640px}
.cgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}.cc{background:var(--card);color:${cardInk};border-radius:var(--r);overflow:hidden;border:1px solid var(--line);display:flex;flex-direction:column;transition:transform .2s}
.cc:hover{transform:translateY(-4px)}.cimg{aspect-ratio:4/3}.cbody{padding:20px;display:flex;flex-direction:column;gap:6px;flex:1}.cbody p{font-size:15px;opacity:.75;flex:1}
.clink{font-weight:700;color:${t.card === '#111111' ? 'var(--ac2)' : t.dark ? 'var(--ac2)' : 'var(--ac)'};text-decoration:none;font-size:14.5px;margin-top:6px}
@media (max-width:980px){.cgrid{grid-template-columns:1fr 1fr}}@media (max-width:520px){.cgrid{grid-template-columns:1fr}}
.agrid{display:grid;grid-template-columns:1fr 1fr;gap:60px;align-items:center}.aimg{aspect-ratio:4/5;border-radius:var(--r)}.atx .lead{margin:16px 0 22px}
.alist{list-style:none;display:grid;gap:12px;margin-bottom:30px}.alist li{display:flex;gap:10px;align-items:center;font-weight:600}.alist svg{color:${t.dark ? 'var(--ac2)' : 'var(--ac)'}}
.gal{padding-top:0}.ggrid{display:grid;grid-template-columns:2fr 1fr 1fr;gap:14px}.gimg{aspect-ratio:1;border-radius:var(--r)}.ggrid .gimg:first-child{aspect-ratio:auto}
.rbox{display:flex;flex-wrap:wrap;align-items:center;gap:28px;padding:36px;border-radius:var(--r);background:var(--card);color:${cardInk};border:1px solid var(--line)}.rbox>div:nth-child(2){flex:1;min-width:220px}
.rnum{font:${t.dw} 84px/1 ${disp};color:${t.card === '#111111' ? 'var(--ac2)' : 'var(--ac)'}}.stars{display:flex;gap:2px;color:#f5b301;margin-bottom:6px}.stars svg{fill:#f5b301}.rbox b{font-size:20px}.rbox p{opacity:.75}
.lgrid{display:grid;grid-template-columns:1fr 1.2fr;gap:48px;align-items:stretch}.llist{list-style:none;display:grid;gap:16px;margin:24px 0 30px}.llist li{display:flex;gap:12px;align-items:flex-start;font-size:17px}.llist svg{flex:none;color:${t.dark ? 'var(--ac2)' : 'var(--ac)'};margin-top:3px}
.map{min-height:360px;border-radius:var(--r);overflow:hidden;border:1px solid var(--line)}.map iframe{width:100%;height:100%;min-height:360px;border:0;${t.dark ? 'filter:invert(.9) hue-rotate(180deg) saturate(.7);' : ''}}
@media (max-width:880px){.agrid,.lgrid{grid-template-columns:1fr;gap:30px}.ggrid{grid-template-columns:1fr 1fr}.ggrid .gimg:first-child{grid-column:span 2;aspect-ratio:16/9}}
.band{padding:84px 0;background:linear-gradient(135deg,var(--ac),${mix(t.ac, t.ac2, 0.6)});color:${t.onAc}}.bin{display:flex;flex-wrap:wrap;gap:24px;align-items:center;justify-content:space-between}.bin h2{max-width:16ch}
.band .b1{background:${t.onAc};color:${t.ac};box-shadow:none}
.ft{padding:64px 0 28px;background:${t.dark ? '#00000055' : t.hero === 'navy' ? t.navy : '#111'};color:${t.dark ? 'var(--ink)' : '#eee'};font-size:15px}
.fcols{display:grid;grid-template-columns:2fr 1fr 1.4fr;gap:30px}.fcols>div{display:flex;flex-direction:column;gap:8px}.fcols a{text-decoration:none;opacity:.8}.fcols p,.fcols span{opacity:.75}.ft .logo{font-size:24px;color:inherit}
.fbot{margin-top:40px;padding-top:20px;border-top:1px solid #ffffff1f;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;font-size:13px;opacity:.7}.cred a{text-decoration:underline}
@media (max-width:760px){.fcols{grid-template-columns:1fr}}
.fab{position:fixed;right:20px;bottom:${'100px'};z-index:45;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:#25d366;color:#fff;box-shadow:0 12px 30px -8px #25d366}
.pv{position:fixed;left:12px;right:12px;bottom:12px;z-index:50;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 10px 10px 18px;border-radius:14px;background:#111;color:#fff;font:500 14px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.pv b{font-weight:700}.pv a{flex:none;background:#25d366;color:#04210f;text-decoration:none;font-weight:700;padding:11px 16px;border-radius:10px}
@media (max-width:560px){.pv{flex-direction:column;align-items:stretch;text-align:center}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}`;
}

// ---------------------------------------------------------------- cardápio digital (alimentação)
// Loja de delivery: capa, ficha da loja, abas de categoria, itens com foto e carrinho que
// monta o pedido e envia pelo WhatsApp. Os itens são ilustrativos (nota no rodapé do cardápio).
function initialsOf(name) { return String(name).split(/\s+/).filter((w) => w.length > 2 || /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'S'; }

function cardapio(d, opt) {
  const [, , ac, ac2] = d.pal; const on = inkOn(ac);
  const pk = picker(d);
  const cover = pk.own(0) || pk.q(d.queries[0]);
  const menu = d.menu || [{ cat: d.nav, q: d.queries[0], items: d.services.map(([a, b]) => [a, b]) }];
  const cats = menu.map((m, ci) => ({ ...m, id: `c${ci}`, items: m.items.map(([n, ds], ii) => ({ n, ds, ph: pk.any(m.q), key: `${ci}-${ii}` })) }));
  const credits = [cover, ...cats.flatMap((c) => c.items.map((i) => i.ph))].filter(Boolean);
  const wa = d.waUrl ? d.waUrl.split('?')[0] : null;
  const body = `
<header class="top"><div class="wrap tin"><a class="brand" href="#"><span class="av">${esc(initialsOf(d.name))}</span>${esc(d.name)}</a>
<nav><a href="#cardapio">Cardápio</a><a href="#contato">Contato</a></nav>${d.waUrl ? `<a class="btn" href="${esc(d.waUrl)}" target="_blank" rel="noopener">${ic('wa', 18)}WhatsApp</a>` : ''}</div></header>
<section class="cover"${cover ? ` style="background-image:url('${esc(cover.url)}')"` : ''}></section>
<section class="wrap store"><div class="card">
<span class="logo">${esc(initialsOf(d.name))}</span>
<div class="info"><h1>${esc(d.name)}</h1><p>${esc(d.label)}${d.where ? ` · ${esc(d.where)}` : ''}</p>
<div class="tags">${d.rating ? `<span class="tag star">${ic('star', 15)}<b>${esc(d.rating.value)}</b> (${esc(d.rating.count)} avaliações)</span>` : ''}<span class="tag">${ic('wa', 15)}Pedido pelo WhatsApp</span><span class="tag">${ic('clock', 15)}Entrega ou retirada</span></div></div>
<p class="slogan">${esc(d.heads[0])}</p></div></section>
<nav class="cats" id="cardapio"><div class="wrap cin">${cats.map((c, i) => `<a href="#${c.id}"${i === 0 ? ' class="on"' : ''}>${esc(c.cat)}</a>`).join('')}</div></nav>
<div class="wrap layout"><main>
${cats.map((c) => `<section class="cat" id="${c.id}"><h2>${esc(c.cat)}</h2><div class="items">${c.items.map((it) => `
<article class="item"><div class="itx"><h3>${esc(it.n)}</h3><p>${esc(it.ds)}</p><button class="add" data-k="${it.key}" data-n="${esc(it.n)}">+ Adicionar</button></div>
${it.ph ? `<div class="iph" style="background-image:url('${esc(it.ph.url)}')"></div>` : `<div class="iph none">${esc(it.n.slice(0, 1))}</div>`}</article>`).join('')}</div></section>`).join('')}
<p class="note">Cardápio e fotos ilustrativos desta prévia. No site final entram os produtos e as fotos da ${esc(d.name)}.</p>
</main>
<aside class="cart" id="cart"><div class="cbox"><h2>Seu pedido</h2><div class="clist" id="clist"><p class="empty">Escolha os itens do cardápio. O pedido vai pronto para o WhatsApp.</p></div>
<div class="mode" role="group"><button class="on" data-m="Entrega">Entrega</button><button data-m="Retirada">Retirada</button></div>
<label>Seu nome<input id="cname" placeholder="Como podemos te chamar?" maxlength="60"></label>
<label>Observações<textarea id="cobs" rows="2" placeholder="Ex.: sem cebola" maxlength="200"></textarea></label>
${wa ? `<button class="send" id="send" disabled>${ic('wa', 20)}Enviar pedido pelo WhatsApp</button>` : d.telUrl ? `<a class="send" href="${esc(d.telUrl)}">${ic('phone', 20)}Ligar para pedir</a>` : ''}</div></aside></div>
<button class="bar" id="bar" hidden>Ver pedido <b id="bcount">0</b></button>
<section class="wrap about" id="contato"><div><h2>${esc(d.name)}</h2><p>${esc(d.about)}</p>
<ul>${d.address ? `<li>${ic('pin', 18)}${d.mapsUrl ? `<a href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">${esc(d.address)}</a>` : esc(d.address)}</li>` : ''}${d.phone ? `<li>${ic('phone', 18)}${esc(d.phone)}</li>` : ''}${d.instagram ? `<li>${ic('ig', 18)}<a href="${esc(d.instagram)}" target="_blank" rel="noopener">Instagram</a></li>` : ''}</ul></div>
${d.mapEmbed ? `<div class="map"><iframe title="Mapa" src="${esc(d.mapEmbed)}" loading="lazy"></iframe></div>` : ''}</section>
<footer class="ft"><div class="wrap"><span>© ${new Date().getFullYear()} ${esc(d.name)}</span>${creditLine(credits)}</div></footer>
${ribbon(opt, d)}
<script>(()=>{const wa=${JSON.stringify(wa)};const name=${JSON.stringify(d.name)};const cart={};let mode='Entrega';
const $=(s)=>document.querySelector(s);const list=$('#clist'),send=$('#send'),bar=$('#bar');
function draw(){const ks=Object.keys(cart);const n=ks.reduce((a,k)=>a+cart[k].q,0);
list.innerHTML=ks.length?ks.map(k=>'<div class="ci"><span>'+cart[k].n+'</span><span class="qty"><button data-d="'+k+'">−</button><b>'+cart[k].q+'</b><button data-i="'+k+'">+</button></span></div>').join(''):'<p class="empty">Escolha os itens do cardápio. O pedido vai pronto para o WhatsApp.</p>';
if(send)send.disabled=!n;bar.hidden=!n;$('#bcount').textContent=n;}
document.querySelectorAll('.add').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.k;cart[k]=cart[k]||{n:b.dataset.n,q:0};cart[k].q++;b.classList.add('ok');setTimeout(()=>b.classList.remove('ok'),600);draw();}));
list.addEventListener('click',e=>{const i=e.target.dataset.i,dd=e.target.dataset.d;if(i)cart[i].q++;if(dd){cart[dd].q--;if(cart[dd].q<=0)delete cart[dd];}draw();});
document.querySelectorAll('.mode button').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.m;document.querySelectorAll('.mode button').forEach(x=>x.classList.toggle('on',x===b));}));
bar.addEventListener('click',()=>$('#cart').scrollIntoView({behavior:'smooth'}));
if(send)send.addEventListener('click',()=>{const ks=Object.keys(cart);if(!ks.length)return;const nm=$('#cname').value.trim(),ob=$('#cobs').value.trim();
const txt='Olá, '+name+'! Quero fazer um pedido:\\n'+ks.map(k=>'• '+cart[k].q+'x '+cart[k].n).join('\\n')+'\\n\\n'+mode+(nm?'\\nNome: '+nm:'')+(ob?'\\nObs.: '+ob:'');
window.open(wa+'?text='+encodeURIComponent(txt),'_blank');});
const links=[...document.querySelectorAll('.cats a')];const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)links.forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+e.target.id));}),{rootMargin:'-40% 0px -55% 0px'});
document.querySelectorAll('.cat').forEach(c=>io.observe(c));})();</script>`;
  const css = `*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}body{background:#f6f5f2;color:#1a1714;font:15px/1.55 'Plus Jakarta Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}.wrap{width:min(1160px,100% - 32px);margin-inline:auto}button{font:inherit;cursor:pointer}
.top{position:sticky;top:0;z-index:30;background:#ffffffeb;backdrop-filter:blur(12px);border-bottom:1px solid #00000010}.tin{display:flex;align-items:center;gap:20px;height:64px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px}.av{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,${ac},${ac2});color:${on};font-size:13px;font-weight:800}
.top nav{display:flex;gap:22px;margin-left:auto;font-weight:600;color:#5b554e}.btn{display:inline-flex;align-items:center;gap:8px;background:#25d366;color:#fff;font-weight:700;padding:10px 16px;border-radius:999px}
@media(max-width:640px){.top nav{display:none}.btn{margin-left:auto}}
.cover{height:clamp(200px,32vw,340px);background:linear-gradient(135deg,${ac},${ac2});background-size:cover;background-position:center;position:relative}
.cover:after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,#0000 40%,#0006)}
.store{position:relative;margin-top:-70px;z-index:2}.card{display:grid;grid-template-columns:auto 1fr auto;gap:20px;align-items:center;background:#fff;border-radius:22px;padding:22px;box-shadow:0 20px 50px -24px #0004}
.logo{display:grid;place-items:center;width:92px;height:92px;border-radius:24px;background:linear-gradient(135deg,${ac},${ac2});color:${on};font-size:32px;font-weight:800;box-shadow:0 12px 30px -10px ${ac}}
h1{font-size:clamp(24px,3vw,34px);font-weight:800;letter-spacing:-.02em;line-height:1.1}.info p{color:#6b645c;margin:4px 0 10px}
.tags{display:flex;flex-wrap:wrap;gap:8px}.tag{display:inline-flex;align-items:center;gap:6px;background:#f3f1ec;border-radius:999px;padding:6px 12px;font-size:13px;font-weight:600;color:#3d3832}.tag svg{color:${mix(ac, '#000000', 0.15)}}.tag.star svg{color:#f5a300;fill:#f5a300}
.slogan{font-weight:800;font-size:20px;max-width:16ch;text-align:right;color:${mix(ac, '#000000', 0.25)};letter-spacing:-.01em}
@media(max-width:760px){.card{grid-template-columns:auto 1fr}.slogan{display:none}.logo{width:68px;height:68px;font-size:24px;border-radius:18px}}
.cats{position:sticky;top:64px;z-index:20;background:#f6f5f2ee;backdrop-filter:blur(10px);margin-top:22px}.cin{display:flex;gap:8px;overflow-x:auto;padding:12px 0;scrollbar-width:none}
.cats a{flex:none;padding:9px 16px;border-radius:999px;background:#fff;border:1px solid #0000000f;font-weight:700;font-size:14px;color:#4b453f}.cats a.on{background:#1a1714;color:#fff;border-color:#1a1714}
.layout{display:grid;grid-template-columns:1fr 340px;gap:28px;align-items:start;padding:10px 0 40px}
.cat{padding-top:18px;scroll-margin-top:130px}.cat h2{font-size:22px;font-weight:800;margin-bottom:14px;letter-spacing:-.01em}
.items{display:grid;grid-template-columns:repeat(2,1fr);gap:14px}.item{display:flex;gap:14px;background:#fff;border-radius:18px;padding:14px;border:1px solid #0000000a;transition:box-shadow .2s,transform .2s}
.item:hover{box-shadow:0 14px 30px -18px #0005;transform:translateY(-2px)}.itx{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}.itx h3{font-size:16px;font-weight:700}.itx p{font-size:13.5px;color:#6b645c;flex:1}
.add{align-self:flex-start;margin-top:8px;border:0;background:${mix(ac, '#ffffff', 0.86)};color:${mix(ac, '#000000', 0.35)};font-weight:800;font-size:13px;padding:8px 14px;border-radius:999px;transition:background .2s}
.add:hover{background:${ac};color:${on}}.add.ok{background:#16a34a;color:#fff}
.iph{flex:none;width:120px;height:120px;border-radius:14px;background-size:cover;background-position:center;background-color:#eee}.iph.none{display:grid;place-items:center;background:linear-gradient(135deg,${mix(ac, '#ffffff', 0.7)},${mix(ac2, '#ffffff', 0.6)});font-size:40px;font-weight:800;color:#fff}
@media(max-width:980px){.layout{grid-template-columns:1fr}.items{grid-template-columns:1fr}}
.note{margin-top:20px;font-size:12.5px;color:#8a837a}
.cart{position:sticky;top:130px}.cbox{background:#fff;border-radius:22px;padding:20px;box-shadow:0 20px 50px -28px #0005;display:flex;flex-direction:column;gap:12px}.cbox h2{font-size:19px;font-weight:800}
.empty{font-size:13.5px;color:#8a837a;background:#f6f5f2;border-radius:14px;padding:14px}.ci{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px dashed #0000001a;font-weight:600}
.qty{display:flex;align-items:center;gap:8px}.qty button{width:28px;height:28px;border-radius:50%;border:1px solid #0000001a;background:#fff;font-weight:800}
.mode{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:#f3f1ec;border-radius:999px;padding:4px}.mode button{border:0;background:none;border-radius:999px;padding:8px;font-weight:700;color:#6b645c}.mode button.on{background:#fff;color:#1a1714;box-shadow:0 2px 8px #0001}
.cbox label{display:flex;flex-direction:column;gap:6px;font-size:12.5px;font-weight:700;color:#6b645c}.cbox input,.cbox textarea{font:inherit;font-size:14px;border:1px solid #0000001a;border-radius:12px;padding:10px 12px;resize:none;color:#1a1714}
.cbox input:focus,.cbox textarea:focus{outline:2px solid ${ac};outline-offset:0;border-color:transparent}
.send{display:flex;align-items:center;justify-content:center;gap:8px;border:0;background:#25d366;color:#fff;font-weight:800;font-size:15px;padding:15px;border-radius:14px;box-shadow:0 12px 26px -12px #25d366}.send:disabled{background:#cfcac3;box-shadow:none;cursor:not-allowed}
.bar{position:fixed;left:16px;right:16px;bottom:${opt.preview ? '86px' : '16px'};z-index:40;display:none;justify-content:space-between;border:0;background:#1a1714;color:#fff;font-weight:800;padding:16px 20px;border-radius:16px}.bar b{background:${ac};color:${on};border-radius:999px;padding:0 10px}
@media(max-width:980px){.cart{position:static}.bar:not([hidden]){display:flex}}
.about{display:grid;grid-template-columns:1fr 1.2fr;gap:30px;align-items:stretch;padding:40px 0 60px}.about h2{font-size:26px;font-weight:800;margin-bottom:8px}.about p{color:#6b645c;max-width:46ch}
.about ul{list-style:none;display:grid;gap:10px;margin-top:18px}.about li{display:flex;gap:10px;align-items:center;font-weight:600}.about li svg{color:${ac}}
.map{border-radius:20px;overflow:hidden;min-height:260px;background:#eee}.map iframe{width:100%;height:100%;min-height:260px;border:0}
@media(max-width:760px){.about{grid-template-columns:1fr}}
.ft{padding:26px 0 30px;border-top:1px solid #0000000f;font-size:13px;color:#8a837a}.ft .wrap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px}.ft a{text-decoration:underline}
${RIBBON_CSS}`;
  return page(d, 'Plus+Jakarta+Sans:wght@400;500;600;700;800', css, body);
}

// ---------------------------------------------------------------- agendamento (serviços)
// Capa com foto e um cartão de agendamento: serviço, dia e período; o pedido vai pronto
// para o WhatsApp da empresa, que confirma o horário.
function agenda(d, opt) {
  const [, , ac, ac2] = d.pal; const on = inkOn(ac);
  const pk = picker(d);
  const cover = pk.own(0) || pk.q(d.queries[0]);
  const svc = d.services.map(([a, b, q], i) => ({ a, b, ph: pk.q(q || d.queries[i % d.queries.length]) }));
  const about = pk.own(1) || pk.q(d.queries[1] || d.queries[0]);
  const credits = [cover, about, ...svc.map((x) => x.ph)].filter(Boolean);
  const wa = d.waUrl ? d.waUrl.split('?')[0] : null;
  const body = `
<header class="top"><div class="wrap tin"><a class="brand" href="#">${esc(d.name)}</a><nav><a href="#servicos">${esc(d.nav)}</a><a href="#sobre">Sobre</a><a href="#contato">Contato</a></nav><a class="pill" href="#agendar">${esc(d.cta)}</a></div></header>
<section class="hero"${cover ? ` style="--img:url('${esc(cover.url)}')"` : ''}><div class="wrap hgrid">
<div class="htx"><span class="kick">${esc(d.label)}${d.where ? ` · ${esc(d.where)}` : ''}</span><h1>${esc(d.heads[0])}</h1><p>${esc(d.sub)}</p>
<div class="proof">${d.rating ? `<span class="stars">${ic('star', 18).repeat(5)}</span><span><b>${esc(d.rating.value)}</b> no Google · ${esc(d.rating.count)} avaliações</span>` : `<span>${ic('check', 18)} ${esc(d.features[0]?.[0] || 'Atendimento com hora marcada')}</span>`}</div></div>
<form class="book" id="agendar" onsubmit="return false"><h2>Agende pelo WhatsApp</h2>
<fieldset><legend>1. Escolha o serviço</legend><div class="opts">${svc.map((x, i) => `<label class="opt"><input type="radio" name="s" value="${esc(x.a)}"${i === 0 ? ' checked' : ''}><span>${esc(x.a)}</span></label>`).join('')}</div></fieldset>
<fieldset><legend>2. Melhor dia</legend><div class="days" id="days"></div></fieldset>
<fieldset><legend>3. Período</legend><div class="per">${['Manhã', 'Tarde', 'Noite'].map((p, i) => `<label class="pp"><input type="radio" name="p" value="${p}"${i === 0 ? ' checked' : ''}><span>${p}</span></label>`).join('')}</div></fieldset>
<input id="nm" placeholder="Seu nome" maxlength="60" aria-label="Seu nome">
${wa ? `<button class="go" id="go">${ic('wa', 20)}Pedir horário no WhatsApp</button>` : d.telUrl ? `<a class="go" href="${esc(d.telUrl)}">${ic('phone', 20)}Ligar para agendar</a>` : ''}
<small>A ${esc(d.name)} confirma o horário com você.</small></form></div></section>
<section class="feat"><div class="wrap fgrid">${d.features.map(([a, b]) => `<div><span class="fi">${ic('check', 20)}</span><b>${esc(a)}</b><p>${esc(b)}</p></div>`).join('')}</div></section>
<section class="sec" id="servicos"><div class="wrap"><span class="kick">${esc(d.nav)}</span><h2>${esc(d.title)}</h2><div class="sgrid">${svc.map((x) => `<article class="sc">${x.ph ? `<div class="sph" style="background-image:url('${esc(x.ph.url)}')"></div>` : ''}<div class="sb"><h3>${esc(x.a)}</h3><p>${esc(x.b)}</p><a href="#agendar" data-pick="${esc(x.a)}">Agendar →</a></div></article>`).join('')}</div></div></section>
<section class="sec alt" id="sobre"><div class="wrap ab${about ? '' : ' solo'}">${about ? `<div class="aph" style="background-image:url('${esc(about.url)}')"></div>` : ''}<div><span class="kick">Sobre</span><h2>${esc(d.name)}</h2><p class="lead">${esc(d.about)}</p><ul>${d.features.map(([a]) => `<li>${ic('check', 18)}${esc(a)}</li>`).join('')}</ul></div></div></section>
${d.rating ? `<section class="sec"><div class="wrap rv"><div class="rn">${esc(d.rating.value)}</div><div><span class="stars">${ic('star', 22).repeat(5)}</span><b>Nota ${esc(d.rating.value)} no Google</b><p>${esc(d.rating.count)} avaliações de clientes.</p></div>${d.mapsUrl ? `<a class="pill ghost" href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">Ver avaliações</a>` : ''}</div></section>` : ''}
<section class="sec" id="contato"><div class="wrap ct"><div><span class="kick">Contato</span><h2>Onde estamos</h2><ul>${d.address ? `<li>${ic('pin', 20)}${d.mapsUrl ? `<a href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">${esc(d.address)}</a>` : esc(d.address)}</li>` : ''}${d.phone ? `<li>${ic('phone', 20)}${esc(d.phone)}</li>` : ''}${d.instagram ? `<li>${ic('ig', 20)}<a href="${esc(d.instagram)}" target="_blank" rel="noopener">Instagram</a></li>` : ''}</ul><a class="pill" href="#agendar">${esc(d.cta)}</a></div>${d.mapEmbed ? `<div class="map"><iframe title="Mapa" src="${esc(d.mapEmbed)}" loading="lazy"></iframe></div>` : ''}</div></section>
<footer class="ft"><div class="wrap"><b>${esc(d.name)}</b><span>${esc(d.label)}${d.where ? ` · ${esc(d.where)}` : ''}</span>${creditLine(credits)}</div></footer>
${d.waUrl ? `<a class="fab" href="${esc(d.waUrl)}" target="_blank" rel="noopener" aria-label="WhatsApp">${ic('wa', 28)}</a>` : ''}
${ribbon(opt, d)}
<script>(()=>{const wa=${JSON.stringify(wa)};const name=${JSON.stringify(d.name)};const box=document.getElementById('days');
const wd=['dom','seg','ter','qua','qui','sex','sáb'];const t=new Date();for(let i=0;i<7;i++){const x=new Date(t);x.setDate(t.getDate()+i);const lbl=i===0?'Hoje':i===1?'Amanhã':wd[x.getDay()];const v=(i<2?lbl+' ':'')+x.toLocaleDateString('pt-BR',{weekday:i<2?undefined:'long',day:'2-digit',month:'2-digit'});
box.insertAdjacentHTML('beforeend','<label class="dd"><input type="radio" name="d" value="'+v+'"'+(i===0?' checked':'')+'><span><small>'+lbl+'</small><b>'+String(x.getDate()).padStart(2,'0')+'</b></span></label>');}
document.querySelectorAll('[data-pick]').forEach(a=>a.addEventListener('click',()=>{const r=[...document.querySelectorAll('input[name=s]')].find(i=>i.value===a.dataset.pick);if(r)r.checked=true;}));
const go=document.getElementById('go');if(go)go.addEventListener('click',()=>{const v=(n)=>(document.querySelector('input[name='+n+']:checked')||{}).value||'';const nm=document.getElementById('nm').value.trim();
const txt='Olá, '+name+'! Gostaria de agendar:\\n• Serviço: '+v('s')+'\\n• Dia: '+v('d')+'\\n• Período: '+v('p')+(nm?'\\n\\nMeu nome é '+nm+'.':'');window.open(wa+'?text='+encodeURIComponent(txt),'_blank');});})();</script>`;
  const dark = lum(d.pal[0]) < 0.2;
  const bg = dark ? '#0f0f12' : '#faf9f7'; const ink = dark ? '#f3f2f0' : '#17150f'; const mute = dark ? '#a9a7a3' : '#625d55'; const card = dark ? '#18181d' : '#ffffff'; const line = dark ? '#ffffff14' : '#0000000f';
  const css = `*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}body{background:${bg};color:${ink};font:16px/1.6 'Outfit',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}.wrap{width:min(1180px,100% - 36px);margin-inline:auto}button{font:inherit;cursor:pointer}
h1,h2,h3{font-family:'Fraunces',serif;font-weight:600;letter-spacing:-.02em;line-height:1.06}h2{font-size:clamp(30px,4vw,46px);margin:8px 0 26px}
.kick{font-size:13px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:${dark ? ac2 : mix(ac, '#000000', 0.1)}}
.top{position:fixed;inset:0 0 auto;z-index:30;color:#fff;background:linear-gradient(180deg,#0008,#0000)}.tin{display:flex;align-items:center;gap:24px;height:76px}.brand{font:600 22px 'Fraunces',serif}
.top nav{display:flex;gap:24px;margin-left:auto;font-weight:500;opacity:.9}@media(max-width:760px){.top nav{display:none}.pill{margin-left:auto}}
.pill{display:inline-flex;align-items:center;gap:8px;background:${ac};color:${on};font-weight:600;padding:11px 20px;border-radius:999px}.pill.ghost{background:transparent;border:1.5px solid currentColor;color:inherit}
.hero{position:relative;min-height:100vh;display:flex;align-items:center;color:#fff;background:linear-gradient(120deg,#000c 0%,#0007 45%,#0002 100%),var(--img,linear-gradient(135deg,${mix(ac, '#000000', 0.45)},${mix(ac2, '#000000', 0.3)})) center/cover}
.hgrid{display:grid;grid-template-columns:1.1fr 440px;gap:50px;align-items:center;padding:110px 0 70px}.htx .kick{color:${mix(ac2, '#ffffff', 0.3)}}
.hero h1{font-size:clamp(44px,6.4vw,86px);margin:14px 0 18px;max-width:13ch}.htx p{font-size:19px;max-width:42ch;opacity:.9}
.proof{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:28px;font-size:15px}.stars{display:inline-flex;gap:2px;color:#ffb400}.stars svg{fill:#ffb400}
.book{background:${dark ? '#17171cf2' : '#ffffffF5'};color:${ink};border-radius:26px;padding:26px;display:flex;flex-direction:column;gap:16px;box-shadow:0 40px 80px -30px #000a;backdrop-filter:blur(14px)}
.book h2{font-size:26px;margin:0}fieldset{border:0;display:flex;flex-direction:column;gap:8px}legend{font-size:13px;font-weight:600;color:${mute};margin-bottom:8px}
.opts{display:grid;grid-template-columns:1fr 1fr;gap:8px}.opt,.pp,.dd{position:relative}.opt input,.pp input,.dd input{position:absolute;opacity:0;pointer-events:none}
.opt span{display:block;padding:11px 12px;border-radius:14px;border:1.5px solid ${line};font-weight:500;font-size:14px;line-height:1.25;cursor:pointer;height:100%}
.opt input:checked+span,.pp input:checked+span,.dd input:checked+span{border-color:${ac};background:${mix(ac, dark ? '#000000' : '#ffffff', 0.86)};box-shadow:0 0 0 1px ${ac}}
.opt input:focus-visible+span,.pp input:focus-visible+span,.dd input:focus-visible+span{outline:2px solid ${ac};outline-offset:2px}
.days{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.dd span{display:flex;flex-direction:column;align-items:center;padding:8px 0;border-radius:12px;border:1.5px solid ${line};cursor:pointer}.dd small{font-size:10.5px;color:${mute};text-transform:capitalize}.dd b{font-size:17px}
.per{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.pp span{display:block;text-align:center;padding:10px;border-radius:12px;border:1.5px solid ${line};font-weight:500;cursor:pointer}
.book>input{font:inherit;border:1.5px solid ${line};background:transparent;color:inherit;border-radius:14px;padding:12px 14px}.book>input:focus{outline:2px solid ${ac};border-color:transparent}
.go{display:flex;align-items:center;justify-content:center;gap:10px;border:0;background:#25d366;color:#fff;font-weight:600;font-size:16px;padding:16px;border-radius:16px;box-shadow:0 14px 30px -12px #25d366}.book small{text-align:center;color:${mute};font-size:12.5px}
@media(max-width:980px){.hgrid{grid-template-columns:1fr;padding-top:120px}.book{max-width:520px}}
.feat{border-bottom:1px solid ${line}}.fgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:28px;padding:34px 0}.fgrid b{display:block;font-size:17px;margin-top:10px}.fgrid p{color:${mute};font-size:15px}
.fi{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:${mix(ac, dark ? '#000000' : '#ffffff', 0.82)};color:${dark ? ac2 : mix(ac, '#000000', 0.25)}}@media(max-width:760px){.fgrid{grid-template-columns:1fr}}
.sec{padding:96px 0}.sec.alt{background:${dark ? '#141418' : '#f2efe9'}}
.sgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}.sc{background:${card};border-radius:22px;overflow:hidden;border:1px solid ${line};display:flex;flex-direction:column;transition:transform .2s,box-shadow .2s}.sc:hover{transform:translateY(-4px);box-shadow:0 24px 40px -26px #0007}
.sph{aspect-ratio:4/3;background-size:cover;background-position:center}.sb{padding:20px;display:flex;flex-direction:column;gap:6px;flex:1}.sb h3{font-size:21px}.sb p{color:${mute};font-size:15px;flex:1}.sb a{font-weight:600;color:${dark ? ac2 : mix(ac, '#000000', 0.2)};margin-top:8px}
@media(max-width:980px){.sgrid{grid-template-columns:1fr 1fr}}@media(max-width:520px){.sgrid{grid-template-columns:1fr}}
.ab{display:grid;grid-template-columns:1fr 1fr;gap:60px;align-items:center}.ab.solo{grid-template-columns:1fr;max-width:720px}.aph{aspect-ratio:4/5;border-radius:28px;background-size:cover;background-position:center}
.lead{font-size:18px;color:${mute};max-width:46ch}.ab ul,.ct ul{list-style:none;display:grid;gap:12px;margin:22px 0 28px}.ab li,.ct li{display:flex;gap:10px;align-items:center;font-weight:500}.ab li svg,.ct li svg{color:${dark ? ac2 : ac};flex:none}
@media(max-width:860px){.ab{grid-template-columns:1fr;gap:30px}}
.rv{display:flex;flex-wrap:wrap;gap:28px;align-items:center;background:${card};border:1px solid ${line};border-radius:26px;padding:34px}.rv>div:nth-child(2){flex:1;min-width:220px}.rv b{display:block;font-size:20px;margin-top:4px}.rv p{color:${mute}}
.rn{font:600 86px/1 'Fraunces',serif;color:${dark ? ac2 : ac}}.rv .stars{color:#f5a300}
.ct{display:grid;grid-template-columns:1fr 1.2fr;gap:44px}.map{min-height:340px;border-radius:24px;overflow:hidden;border:1px solid ${line}}.map iframe{width:100%;height:100%;min-height:340px;border:0}
@media(max-width:860px){.ct{grid-template-columns:1fr}}
.ft{padding:36px 0;border-top:1px solid ${line};font-size:14px;color:${mute}}.ft .wrap{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center}.ft b{color:${ink}}.ft a{text-decoration:underline}
.fab{position:fixed;right:20px;bottom:${opt.preview ? '96px' : '20px'};z-index:40;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:#25d366;color:#fff;box-shadow:0 12px 30px -8px #25d366}
${RIBBON_CSS}`;
  return page(d, 'Fraunces:opsz,wght@9..144,500;9..144,600&family=Outfit:wght@400;500;600', css, body);
}

const RIBBON_CSS = `.pv{position:fixed;left:12px;right:12px;bottom:12px;z-index:50;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 10px 10px 18px;border-radius:14px;background:#111;color:#fff;font:500 14px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.pv b{font-weight:700}.pv a{flex:none;background:#25d366;color:#04210f;text-decoration:none;font-weight:700;padding:11px 16px;border-radius:10px}
@media(max-width:560px){.pv{flex-direction:column;align-items:stretch;text-align:center}}@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}`;

function ribbon(opt, d) {
  if (!opt.preview) return '';
  const text = `Olá! Vi a prévia do novo site da ${d.name} e quero saber mais.`;
  const href = opt.agencyPhone ? `https://wa.me/${String(opt.agencyPhone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : null;
  return `<div class="pv"><span>Prévia do novo site da <b>${esc(d.name)}</b>${opt.agency ? `, criada por <b>${esc(opt.agency)}</b>` : ''}.</span>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">Quero este site</a>` : ''}</div><div style="height:84px"></div>`;
}

function creditLine(ps) {
  if (!ps.length) return '';
  const own = ps.some((p) => p.own); const stock = ps.filter((p) => !p.own);
  if (!stock.length) return '<span>Fotos do Perfil da empresa no Google.</span>';
  if (stock.some((p) => p.pexels)) return `<span>${own ? 'Fotos da empresa no Google e ' : 'Fotos ilustrativas: '}<a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a>.</span>`;
  return `<span>${own ? 'Fotos da empresa no Google. ' : ''}Fotos ilustrativas de domínio público e Creative Commons (${stock.slice(0, 2).map((p) => (p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">fonte</a>` : 'fonte')).join(', ')}).</span>`;
}

function page(d, fonts, css, body) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.name)}${d.label ? ` · ${esc(d.label)}` : ''}</title><meta name="robots" content="noindex">
<meta name="description" content="${esc(`${d.name}${d.where ? ` em ${d.where}` : ''}. ${d.sub}`)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=${fonts}&display=swap" rel="stylesheet"><style>${css}</style></head><body>${body}</body></html>`;
}

// ---------------------------------------------------------------- fotos escolhidas a dedo (Pexels, uso livre)
// Para os segmentos de referência as fotos são fixas e conferidas uma a uma: não dependem de
// busca, não falham e não repetem foto ruim. Papéis: hero, work, detail, cut, shave, space, tools.
const PX = (id, slug) => `https://images.pexels.com/photos/${id}/${slug || `pexels-photo-${id}.jpeg`}?auto=compress&cs=tinysrgb&w=1600`;
export const CURATED = {
  barbearia: {
    hero: PX(3998414), work: PX(2061820), detail: PX(7518723), cut: PX(12464837), shave: PX(3998421),
    space: PX(37764947, 'pexels-photo-37764947/free-photo-of-vintage-barber-shop-interior-with-classic-chairs.jpeg'), tools: PX(1319459), alt: PX(3998408), alt2: PX(18301169, 'pexels-photo-18301169/free-photo-of-haircut-with-electric-shaver.jpeg'),
    services: [PX(12464837), PX(7518723), PX(3998408), PX(3998403)],
  },
  salao: {
    hero: PX(14615063), work: PX(3993320), cut: PX(3356170), shave: PX(15507425, 'pexels-photo-15507425/free-photo-of-close-up-shot-of-woman-s-hair.jpeg'),
    space: PX(7195805), tools: PX(8468134), alt: PX(8834043),
  },
  estetica: {
    hero: PX(9335961), work: PX(3738349), cut: PX(6663564), shave: PX(3985329),
    space: PX(37229303, 'pexels-photo-37229303/free-photo-of-relaxing-facial-spa-treatment-captured.jpeg'), tools: PX(6663374), alt: PX(3764552),
  },
};
// Segmentos de beleza com cara de barbearia (escuro, letreiro); o resto usa a versão clara e delicada.
const PREMIUM_DARK = new Set(['barbearia', 'tatuagem']);

// Versão clara do premium (salão, estética, unhas): serifada leve, rosa-ameixa, cantos suaves.
const SOFT_CSS = `:root{--ink:#fbf6f3;--ink2:#2b1e21;--bone:#2b1e21;--mute:#7d6b6e;--line:#2b1e211c;--paper:#f3e6e1}
body{background:var(--ink);color:var(--bone)}
h1,h2,h3,.logo,.big,.bt{font-family:'Fraunces',Georgia,serif;font-weight:400;text-transform:none;letter-spacing:-.02em;line-height:1.02}
h1{font-size:clamp(52px,6.8vw,104px);max-width:11ch;font-weight:300}h2{font-size:clamp(40px,4.4vw,62px);font-weight:300}h3{font-size:25px;line-height:1.15}.logo{font-size:26px;font-weight:500}
.nav .logo,.hero h1{color:#fff}.eyebrow{font-weight:600}.hero .eyebrow{color:#fff;opacity:.85}
.btn{border-radius:999px;color:#fff}.btn.sm{border-radius:999px}
.hero{background:linear-gradient(90deg,#24181bf0 0%,#24181bb8 40%,#24181b26 75%,#24181b40 100%),var(--img,#3a2a2e) center/cover;color:#fff}
.lead{color:#ffffffd9}.rate{color:#ffffffd9}
.book{background:#fffdfc;color:#2b1e21;border:0;border-radius:24px;padding:28px;box-shadow:0 30px 60px -20px #0000004d}
.bt{font-size:30px}.book label span{border-radius:12px;border-color:#2b1e211f}.book label span:hover{border-color:#2b1e2155}
.book input:checked+span{background:color-mix(in srgb,var(--brass) 12%,#fff);color:#2b1e21;border-color:var(--brass)}
#nm{border-radius:12px;color:#2b1e21;border-color:#2b1e211f}.go{border-radius:999px}
.strip{gap:12px;padding:12px;background:var(--ink)}.strip div{border-radius:16px}
.sph,.cph{border-radius:24px}.menu .n{font-family:'Fraunces',serif;font-size:17px;font-weight:400}
.casa{color:#2b1e21}.casa .eyebrow{color:var(--brass)}.casa .lead.dk,.feats span{color:#6d5c5f}.feats,.feats li{border-color:#2b1e211c}
.rev{background:#2b1e21;color:#f8eeea}.rev .rt{color:#f8eeea}.big{font-weight:300;color:color-mix(in srgb,var(--brass) 55%,#fff)}.rev .st{color:color-mix(in srgb,var(--brass) 55%,#fff)}.rev .lnk{color:#fff}
.band{background:linear-gradient(0deg,#2b1e21c9,#2b1e21c9),var(--img,#3a2a2e) center/cover;color:#fff}
.map{filter:grayscale(.5) sepia(.15);border-radius:24px;overflow:hidden}.ft .logo{color:var(--bone)}`;

// ---------------------------------------------------------------- premium (barbearia e afins)
// Referência de qualidade: foto grande, título de letreiro, menu de serviços em lista com
// filete, faixa de fotos sem moldura, avaliação real e chamada final. Espaçamento em 8/16/24/40/64/104.
function premium(d, opt) {
  const c = CURATED[d.niche] || null;
  const pk = picker(d);
  const hero = (pk.own(0) && pk.own(0).url) || (c && c.hero) || pk.q(d.queries[0])?.url;
  const work = (c && c.work) || pk.q(d.queries[1] || d.queries[0])?.url;
  const strip = c ? [c.cut, c.shave, c.space] : [pk.q(d.queries[0])?.url, pk.q(d.queries[1] || d.queries[0])?.url, pk.q(d.queries[0])?.url].filter(Boolean);
  const space = (c && c.alt) || pk.q(d.queries[1] || d.queries[0])?.url;
  const band = (c && c.tools) || pk.q(d.queries[0])?.url;
  const soft = !PREMIUM_DARK.has(d.niche);
  const [, , ac] = d.pal; const brass = soft ? (lum(ac) < 0.3 ? ac : '#b0506a') : lum(ac) > 0.08 ? ac : '#c9a26b';
  const wa = d.waUrl ? d.waUrl.split('?')[0] : null;
  const cta = d.waUrl ? `<a class="btn" href="#agendar">${esc(d.cta)}</a>` : d.telUrl ? `<a class="btn" href="${esc(d.telUrl)}">Ligar ${esc(d.phone)}</a>` : '';
  const body = `
<header class="nav"><div class="wrap nin"><a class="logo" href="#">${esc(d.name)}</a><nav><a href="#servicos">Serviços</a><a href="#casa">${soft ? 'O espaço' : 'A casa'}</a><a href="#contato">Contato</a></nav>${cta.replace('class="btn"', 'class="btn sm"')}</div></header>
<section class="hero"${hero ? ` style="--img:url('${esc(hero)}')"` : ''}><div class="wrap hgrid">
<div class="htx"><p class="eyebrow">${esc(d.label)}${d.where ? `<span>·</span>${esc(d.where)}` : ''}</p>
<h1>${esc(d.heads[0])}</h1><p class="lead">${esc(d.sub)}</p>
<div class="hrow">${cta}${d.rating ? `<span class="rate"><span class="st">${ic('star', 16).repeat(5)}</span><b>${esc(d.rating.value)}</b> no Google · ${esc(d.rating.count)} avaliações</span>` : ''}</div></div>
<form class="book" id="agendar" onsubmit="return false" aria-label="Agendar horário"><p class="bt">Agende seu horário</p>
<div class="bsec"><span class="bl">Serviço</span><div class="chips">${d.services.map(([a], i) => `<label><input type="radio" name="s" value="${esc(a)}"${i === 0 ? ' checked' : ''}><span>${esc(a)}</span></label>`).join('')}</div></div>
<div class="bsec"><span class="bl">Dia</span><div class="days" id="days"></div></div>
<div class="bsec"><span class="bl">Período</span><div class="chips three">${['Manhã', 'Tarde', 'Noite'].map((x, i) => `<label><input type="radio" name="p" value="${x}"${i === 1 ? ' checked' : ''}><span>${x}</span></label>`).join('')}</div></div>
<input id="nm" placeholder="Seu nome" maxlength="60" aria-label="Seu nome">
${wa ? `<button class="go" id="go" type="button">${ic('wa', 19)}Pedir horário no WhatsApp</button>` : d.telUrl ? `<a class="go" href="${esc(d.telUrl)}">${ic('phone', 19)}Ligar para agendar</a>` : ''}
<p class="bn">A ${esc(d.name)} confirma o horário pelo WhatsApp.</p></form></div></section>
${strip.length === 3 ? `<section class="strip" aria-hidden="true">${strip.map((u) => `<div style="background-image:url('${esc(u)}')"></div>`).join('')}</section>` : ''}
<section class="sec svc" id="servicos"><div class="wrap sgrid">
${work ? `<div class="sph" style="background-image:url('${esc(work)}')"></div>` : ''}
<div>${d.nav !== d.title ? `<p class="eyebrow dark">${esc(d.nav)}</p>` : ''}<h2>${esc(d.title === d.nav && soft ? 'O que fazemos' : d.title)}</h2>
<ol class="menu">${d.services.map(([a, b], i) => `<li><span class="n">0${i + 1}</span><div><h3>${esc(a)}</h3><p>${esc(b)}</p></div><a href="#agendar" data-pick="${esc(a)}">Agendar</a></li>`).join('')}</ol></div></div></section>
<section class="sec casa" id="casa"><div class="wrap cgrid"><div><p class="eyebrow dark">${soft ? 'O espaço' : 'A casa'}</p><h2>${esc(d.heads[1] || d.heads[0])}</h2><p class="lead dk">${esc(d.about)}</p>
<ul class="feats">${d.features.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul></div>
${space ? `<div class="cph" style="background-image:url('${esc(space)}')"></div>` : ''}</div></section>
${d.rating ? `<section class="sec rev"><div class="wrap rgrid"><div class="big">${esc(d.rating.value)}</div><div><span class="st">${ic('star', 22).repeat(5)}</span><p class="rt">Nota ${esc(d.rating.value)} no Google, com ${esc(d.rating.count)} avaliações de clientes${d.where ? ` em ${esc(d.where)}` : ''}.</p>${d.mapsUrl ? `<a class="lnk" href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">Ler as avaliações</a>` : ''}</div></div></section>` : ''}
<section class="band"${band ? ` style="--img:url('${esc(band)}')"` : ''}><div class="wrap"><h2>${esc(d.heads[2] || d.heads[0])}</h2>${cta}</div></section>
<section class="sec ct" id="contato"><div class="wrap kgrid"><div><p class="eyebrow dark">Contato</p><h2>Onde estamos</h2>
<dl>${d.address ? `<dt>Endereço</dt><dd>${d.mapsUrl ? `<a href="${esc(d.mapsUrl)}" target="_blank" rel="noopener">${esc(d.address)}</a>` : esc(d.address)}</dd>` : ''}${d.phone ? `<dt>Telefone</dt><dd>${d.telUrl ? `<a href="${esc(d.telUrl)}">${esc(d.phone)}</a>` : esc(d.phone)}</dd>` : ''}${d.instagram ? `<dt>Instagram</dt><dd><a href="${esc(d.instagram)}" target="_blank" rel="noopener">${esc(d.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@'))}</a></dd>` : ''}</dl></div>
${d.mapEmbed ? `<div class="map"><iframe title="Mapa" src="${esc(d.mapEmbed)}" loading="lazy"></iframe></div>` : ''}</div></section>
<footer class="ft"><div class="wrap fin"><span class="logo">${esc(d.name)}</span><span>${esc(d.label)}${d.where ? ` · ${esc(d.where)}` : ''}</span><span>${c ? 'Fotos ilustrativas: <a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a>.' : ''}</span></div></footer>
${d.waUrl ? `<a class="fab" href="${esc(d.waUrl)}" target="_blank" rel="noopener" aria-label="Falar no WhatsApp">${ic('wa', 26)}</a>` : ''}
${ribbon(opt, d)}
<script>(()=>{const wa=${JSON.stringify(wa)};const name=${JSON.stringify(d.name)};const box=document.getElementById('days');const wd=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];const t=new Date();
for(let i=0;i<6;i++){const x=new Date(t);x.setDate(t.getDate()+i);const l=i===0?'Hoje':i===1?'Amanhã':wd[x.getDay()];const v=l+' '+x.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});box.insertAdjacentHTML('beforeend','<label><input type="radio" name="d" value="'+v+'"'+(i===0?' checked':'')+'><span><small>'+l+'</small><b>'+String(x.getDate()).padStart(2,'0')+'</b></span></label>');}
document.querySelectorAll('[data-pick]').forEach(a=>a.addEventListener('click',()=>{const r=[...document.querySelectorAll('input[name=s]')].find(i=>i.value===a.dataset.pick);if(r)r.checked=true;}));
const fab=document.querySelector('.fab');if(fab&&'IntersectionObserver' in window)new IntersectionObserver(([e])=>{fab.style.visibility=e.isIntersecting?'hidden':'';}).observe(document.getElementById('agendar'));
const go=document.getElementById('go');if(go)go.addEventListener('click',()=>{const v=n=>(document.querySelector('input[name='+n+']:checked')||{}).value||'';const nm=document.getElementById('nm').value.trim();
window.open(wa+'?text='+encodeURIComponent('Olá, '+name+'! Quero agendar:\\n• '+v('s')+'\\n• '+v('d')+', '+v('p').toLowerCase()+(nm?'\\n\\nMeu nome é '+nm+'.':'')),'_blank');});})();</script>`;
  const css = `:root{--ink:#0e0c0b;--ink2:#171412;--bone:#efe7da;--mute:#a39a8e;--brass:${brass};--line:#ffffff17;--paper:#f4efe7;--pink:#2a2420}
*{box-sizing:border-box;margin:0;padding:0}html{scroll-behavior:smooth}body{background:var(--ink);color:var(--bone);font:16px/1.6 'Instrument Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}button,input{font:inherit}.wrap{width:min(1200px,100% - 48px);margin-inline:auto}
h1,h2,h3,.logo,.big{font-family:'Big Shoulders Display',sans-serif;font-weight:800;text-transform:uppercase;letter-spacing:.01em;line-height:.9}
h2{font-size:clamp(44px,5.4vw,76px)}h3{font-size:28px;line-height:1}
.eyebrow{display:flex;gap:10px;align-items:center;font-size:14px;font-weight:600;color:var(--brass);letter-spacing:.02em}.eyebrow span{opacity:.5}.eyebrow.dark{margin-bottom:16px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:56px;padding:0 32px;background:var(--brass);color:#140f08;font-weight:700;border-radius:2px;transition:filter .2s}.btn:hover{filter:brightness(1.08)}.btn.sm{height:44px;padding:0 20px;font-size:15px}
.nav{position:absolute;inset:0 0 auto;z-index:10}.nin{display:flex;align-items:center;gap:40px;height:88px}.logo{font-size:30px}
.nav nav{display:flex;gap:32px;margin-left:auto;font-weight:500;font-size:15px;color:#e8dfd2cc}.nav nav a:hover{color:#fff}
@media(max-width:820px){.nav nav{display:none}.nav .btn{margin-left:auto}}
.hero{position:relative;min-height:100svh;display:flex;align-items:flex-end;background:linear-gradient(90deg,#0e0c0bf2 0%,#0e0c0bc0 38%,#0e0c0b33 70%,#0e0c0b55 100%),linear-gradient(0deg,var(--ink) 0%,#0e0c0b00 30%),var(--img,#1a1512) center/cover}
.hgrid{display:grid;grid-template-columns:1fr 400px;gap:64px;align-items:end;padding:160px 0 104px}
h1{font-size:clamp(64px,9.2vw,148px);margin:24px 0;max-width:9ch}.lead{font-size:19px;color:#e8dfd2d9;max-width:40ch}.lead.dk{color:var(--mute);font-size:18px;margin-top:24px}
.hrow{display:flex;flex-wrap:wrap;align-items:center;gap:24px 32px;margin-top:40px}.rate{display:flex;align-items:center;gap:8px;font-size:15px;color:#e8dfd2d9}.rate b{color:#fff}
.st{display:inline-flex;gap:2px;color:var(--brass)}.st svg{fill:currentColor}
.book{background:#120f0dEE;backdrop-filter:blur(16px);border:1px solid var(--line);padding:24px;display:flex;flex-direction:column;gap:16px}
.bt{font:800 28px/1 'Big Shoulders Display',sans-serif;text-transform:uppercase}.bl{display:block;font-size:12px;font-weight:600;color:var(--mute);margin-bottom:8px;letter-spacing:.06em;text-transform:uppercase}
.chips{display:grid;grid-template-columns:1fr 1fr;gap:8px}.chips.three{grid-template-columns:repeat(3,1fr)}.days{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.book label{position:relative}.book input[type=radio]{position:absolute;opacity:0}.book label span{display:flex;align-items:center;justify-content:center;flex-direction:column;min-height:44px;padding:8px;border:1px solid var(--line);font-size:14px;font-weight:500;text-align:center;line-height:1.2;cursor:pointer;transition:border-color .15s,background .15s}
.book label span:hover{border-color:#ffffff40}.book input:checked+span{border-color:var(--brass);background:#c9a26b1f;color:#fff}.book input:focus-visible+span{outline:2px solid var(--brass);outline-offset:2px}
.days small{font-size:11px;color:var(--mute)}.days b{font-size:18px}
#nm{height:48px;padding:0 14px;background:transparent;border:1px solid var(--line);color:#fff}#nm:focus{outline:2px solid var(--brass);border-color:transparent}
.go{display:flex;align-items:center;justify-content:center;gap:10px;height:56px;border:0;background:#25d366;color:#04210f;font-weight:700;font-size:16px;cursor:pointer}.bn{font-size:12.5px;color:var(--mute);text-align:center}
@media(max-width:980px){.hgrid{grid-template-columns:1fr;gap:40px;padding-bottom:64px}.book{max-width:480px}}
.strip{display:grid;grid-template-columns:1.2fr 1fr 1.4fr;height:clamp(220px,30vw,420px)}.strip div{background-size:cover;background-position:center}
.sec{padding:104px 0}.svc{background:var(--ink)}.sgrid{display:grid;grid-template-columns:5fr 7fr;gap:64px;align-items:start}
.sph{position:sticky;top:40px;aspect-ratio:4/5;background-size:cover;background-position:center}
.menu{list-style:none;margin-top:40px;border-top:1px solid var(--line)}.menu li{display:grid;grid-template-columns:56px 1fr auto;gap:16px;align-items:baseline;padding:28px 0;border-bottom:1px solid var(--line)}
.menu .n{font:700 15px 'Instrument Sans',sans-serif;color:var(--brass)}.menu p{color:var(--mute);margin-top:8px;font-size:15.5px}.menu a{font-weight:600;color:var(--brass);font-size:15px;white-space:nowrap}.menu a:hover{text-decoration:underline}
@media(max-width:900px){.sgrid{grid-template-columns:1fr;gap:40px}.sph{position:static;aspect-ratio:16/10}}
.casa{background:var(--paper);color:#1b1612}.casa .eyebrow{color:#8a6a3c}.casa .lead.dk{color:#5d554b}.cgrid{display:grid;grid-template-columns:6fr 5fr;gap:64px;align-items:center}
.feats{list-style:none;display:grid;gap:0;margin-top:40px;border-top:1px solid #1b16121f}.feats li{display:grid;grid-template-columns:200px 1fr;gap:24px;padding:20px 0;border-bottom:1px solid #1b16121f}.feats b{font-weight:700}.feats span{color:#5d554b}
.cph{aspect-ratio:4/5;background-size:cover;background-position:center}@media(max-width:900px){.cgrid{grid-template-columns:1fr;gap:40px}.feats li{grid-template-columns:1fr;gap:4px}}
.rev{background:var(--ink2)}.rgrid{display:grid;grid-template-columns:auto 1fr;gap:64px;align-items:center}.big{font-size:clamp(120px,16vw,220px);color:var(--brass);line-height:.8}.rt{font-size:clamp(22px,2.4vw,30px);line-height:1.3;margin:16px 0 24px;max-width:30ch}
.lnk{font-weight:600;border-bottom:1px solid var(--brass);padding-bottom:2px}@media(max-width:700px){.rgrid{grid-template-columns:1fr;gap:16px}}
.band{position:relative;padding:160px 0;background:linear-gradient(0deg,#0e0c0bd9,#0e0c0bd9),var(--img,#1a1512) center/cover;text-align:center}.band h2{font-size:clamp(56px,8vw,120px);max-width:12ch;margin:0 auto 40px}
.ct{background:var(--ink)}.kgrid{display:grid;grid-template-columns:5fr 7fr;gap:64px}dl{margin-top:40px;border-top:1px solid var(--line)}dt{font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);padding-top:20px}dd{font-size:19px;padding:4px 0 20px;border-bottom:1px solid var(--line)}dd a:hover{color:var(--brass)}
.map{min-height:420px;filter:grayscale(1) invert(.92) contrast(.9)}.map iframe{width:100%;height:100%;min-height:420px;border:0}@media(max-width:900px){.kgrid{grid-template-columns:1fr}}
.ft{border-top:1px solid var(--line);padding:40px 0;color:var(--mute);font-size:14px}.fin{display:flex;flex-wrap:wrap;gap:16px 40px;align-items:center}.ft .logo{color:var(--bone);font-size:24px;margin-right:auto}.ft a{text-decoration:underline}
.fab{position:fixed;right:24px;bottom:${opt.preview ? '96px' : '24px'};z-index:40;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:#25d366;color:#fff;box-shadow:0 12px 30px -8px #000}
${soft ? SOFT_CSS : ''}
${RIBBON_CSS}`;
  return page(d, soft ? 'Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500&family=Instrument+Sans:wght@400;500;600;700' : 'Big+Shoulders+Display:wght@700;800&family=Instrument+Sans:wght@400;500;600;700', css, body);
}

// ---------------------------------------------------------------- página
/** HTML completo do site. opt.preview mostra a faixa "Prévia… Quero este site". */
export function renderSite(tpl, d, opt = {}) {
  const id = TPL[tpl] ? tpl : 'classico';
  if (id === 'cardapio') return cardapio(d, opt);
  if (id === 'agenda') return agenda(d, opt);
  if (id === 'premium') return premium(d, opt);
  const pk = picker(d);
  const q0 = d.queries[0]; const q1 = d.queries[1] || q0;
  d = { ...d, photos: [
    pk.own(0) || pk.q(q0),
    ...d.services.map((sv, i) => pk.q(sv[2] || d.queries[i % d.queries.length])),
    pk.own(1) || pk.q(q1),
    pk.own(2) || pk.q(q0, true), pk.own(3) || pk.q(q1, true), pk.own(4) || pk.q(q0, true),
  ] };
  const t = theme(id, d.pal);
  const fams = [...new Set(FONT_CSS[id])].map((f) => `family=${f}`).join('&');
  const order = id === 'cartao'
    ? [hero(d, t), features(d), categories(d), review(d), location(d), ctaBand(d)]
    : id === 'corporativo'
      ? [hero(d, t), features(d), categories(d), about(d), review(d), location(d), ctaBand(d)]
      : [hero(d, t), features(d), categories(d), about(d), gallery(d), review(d), location(d), ctaBand(d)];
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.name)}${d.label ? ` · ${esc(d.label)}` : ''}</title><meta name="robots" content="noindex">
<meta name="description" content="${esc(`${d.name}${d.where ? ` em ${d.where}` : ''}. ${d.sub}`)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?${fams}&display=swap" rel="stylesheet">
<style>${css(t, id)}</style></head><body class="t-${id}">${nav(d, t)}<main>${order.join('')}</main>${footer(d, opt)}</body></html>`;
}

export const isTemplate = (id) => Boolean(TPL[id]);
