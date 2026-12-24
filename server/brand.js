// White label: cada conta é um cliente com a própria identidade visual.
//
// O cliente define: nome exibido, logo, tema (escuro ou claro), cor principal, fonte e cantos.
// A plataforma assina embaixo do logo ("by Synch Search"); esse nome é global e o admin muda.
// As cores de significado (quente, morno, frio, ganho, perda, WhatsApp) não mudam por cliente:
// elas são a linguagem do produto e precisam ser lidas igual em qualquer marca.
import { currentAccount } from './tenant.js';
import { gdb, getGlobal, setGlobal, openTenant } from './db.js';

export const FONTS = [
  { id: 'Fira Sans', label: 'Fira Sans (padrão)', google: null },
  { id: 'Inter', label: 'Inter', google: null },
  { id: 'Manrope', label: 'Manrope', google: 'Manrope:wght@400..800' },
  { id: 'DM Sans', label: 'DM Sans', google: 'DM+Sans:opsz,wght@9..40,400..700' },
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', google: 'Plus+Jakarta+Sans:wght@400..700' },
  { id: 'Montserrat', label: 'Montserrat', google: 'Montserrat:wght@400..700' },
  { id: 'Poppins', label: 'Poppins', google: 'Poppins:wght@400;500;600;700' },
  { id: 'Nunito Sans', label: 'Nunito Sans', google: 'Nunito+Sans:opsz,wght@6..12,400..700' },
  { id: 'Roboto', label: 'Roboto', google: 'Roboto:wght@400;500;700' },
  { id: 'Lato', label: 'Lato', google: 'Lato:wght@400;700' },
  { id: 'IBM Plex Sans', label: 'IBM Plex Sans', google: 'IBM+Plex+Sans:wght@400;500;600;700' },
];
const FONT_IDS = new Set(FONTS.map((f) => f.id));
export const RADII = ['reto', 'padrao', 'arredondado'];
export const THEMES = ['escuro', 'claro'];

export const DEFAULT_BRAND = { theme: 'escuro', accent: null, font: 'Fira Sans', radius: 'padrao', logo: false, logoVersion: 0 };
const LOGO_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const MAX_LOGO_BYTES = 400 * 1024;

/** Nome da plataforma (o que vem depois do "by"). O dono da instalação troca em Identidade visual. */
export function platformName() {
  return String(getGlobal('platformName', '') || '').trim() || 'Synch Search';
}
/** Se a assinatura "by <plataforma>" aparece embaixo do logo dos clientes. */
export function showBy() {
  return getGlobal('platformShowBy', true) !== false;
}
/** Nome da empresa da conta atual (usado nas mensagens, na IA, na proposta e na agenda). */
export function companyName(accountId = currentAccount()) {
  return brandFor(accountId).name;
}

export function slugify(name) {
  const base = String(name || 'conta').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'conta';
  let slug = base;
  for (let i = 2; gdb.prepare('SELECT 1 FROM accounts WHERE slug = ?').get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

/** Contas criadas antes do white label ganham um endereço (slug). */
export function ensureSlugs() {
  for (const a of gdb.prepare('SELECT id, name FROM accounts WHERE slug IS NULL').all()) {
    gdb.prepare('UPDATE accounts SET slug = ? WHERE id = ?').run(slugify(a.name), a.id);
  }
}

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

/** Luminância relativa (WCAG) e contraste, para escolher o texto sobre a cor principal. */
export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

function companyOf(accountId) {
  try {
    const row = openTenant(accountId).prepare(`SELECT value FROM settings WHERE key = 'company'`).get();
    return row ? JSON.parse(row.value) : null;
  } catch { return null; }
}

/** Marca pública de uma conta (o que a interface precisa para se vestir). */
export function brandFor(accountId) {
  const acc = accountId != null ? gdb.prepare('SELECT id, name, slug, brand FROM accounts WHERE id = ?').get(accountId) : null;
  const platform = platformName();
  if (!acc) return { accountId: null, name: platform, slug: null, platform, showBy: showBy(), ...DEFAULT_BRAND, accent: defaultAccent(DEFAULT_BRAND.theme), onAccent: '#ffffff', logoUrl: null, fontCss: null, isDefault: true };
  let b = {};
  try { b = { ...DEFAULT_BRAND, ...JSON.parse(acc.brand || '{}') }; } catch { b = { ...DEFAULT_BRAND }; }
  const bg = b.theme === 'claro' ? '#f2f3ef' : '#191b1e';
  const accent = isHex(b.accent) ? b.accent : defaultAccent(b.theme);
  const onAccent = contrast(accent, '#000000') >= contrast(accent, '#ffffff') ? '#000000' : '#ffffff';
  const font = FONTS.find((f) => f.id === b.font) || FONTS[0];
  return {
    accountId: acc.id,
    slug: acc.slug,
    name: companyOf(acc.id) || acc.name,
    platform,
    showBy: showBy(),
    theme: b.theme,
    accent,
    onAccent,
    accentContrast: Math.round(contrast(accent, bg) * 10) / 10,
    font: font.id,
    fontCss: font.google ? `https://fonts.googleapis.com/css2?family=${font.google}&display=swap` : null,
    radius: b.radius,
    logoUrl: b.logo ? `/brand/${acc.id}/logo?v=${b.logoVersion || 0}` : null,
    isDefault: false,
  };
}

export function brandBySlug(slug) {
  const acc = gdb.prepare('SELECT id FROM accounts WHERE slug = ? AND active = 1').get(String(slug || '').toLowerCase());
  return acc ? brandFor(acc.id) : null;
}

/** Cor principal de fábrica, quando o cliente ainda não escolheu a dele: azul-petróleo. */
export function defaultAccent(theme) { return theme === 'claro' ? '#5b3df5' : '#7c5cff'; }

/** Uma vez: contas que estavam na fonte padrão antiga (Inter) passam para a nova padrão. */
export function migrateDesign() {
  if (getGlobal('designV2', false)) return;
  for (const acc of gdb.prepare('SELECT id, brand FROM accounts').all()) {
    let b = {};
    try { b = JSON.parse(acc.brand || '{}'); } catch { b = {}; }
    if (!b.font || b.font === 'Inter') b.font = 'Fira Sans';
    if (['#ffffff', '#111111'].includes(String(b.accent || '').toLowerCase())) b.accent = null; // cores padrão antigas
    gdb.prepare('UPDATE accounts SET brand = ? WHERE id = ?').run(JSON.stringify(b), acc.id);
  }
  setGlobal('designV2', true);
}
/** Visual vibrante: quem estava na cor de fábrica antiga (azul-petróleo) passa para a nova. */
export function migrateDesignV3() {
  if (getGlobal('designV3', false)) return;
  for (const acc of gdb.prepare('SELECT id, brand FROM accounts').all()) {
    let b = {};
    try { b = JSON.parse(acc.brand || '{}'); } catch { b = {}; }
    if (['#4fb7be', '#0e6b73'].includes(String(b.accent || '').toLowerCase())) {
      b.accent = null;
      gdb.prepare('UPDATE accounts SET brand = ? WHERE id = ?').run(JSON.stringify(b), acc.id);
    }
  }
  setGlobal('designV3', true);
}

export function updateBrand(accountId, patch = {}) {
  const acc = gdb.prepare('SELECT brand FROM accounts WHERE id = ?').get(accountId);
  if (!acc) throw new Error('Conta não encontrada.');
  const cur = { ...DEFAULT_BRAND, ...JSON.parse(acc.brand || '{}') };
  if (patch.theme !== undefined) { if (!THEMES.includes(patch.theme)) throw new Error('Tema inválido.'); cur.theme = patch.theme; }
  if (patch.accent !== undefined) { if (patch.accent && !isHex(patch.accent)) throw new Error('Cor inválida. Use o formato #RRGGBB.'); cur.accent = patch.accent || null; }
  if (patch.font !== undefined) { if (!FONT_IDS.has(patch.font)) throw new Error('Fonte inválida.'); cur.font = patch.font; }
  if (patch.radius !== undefined) { if (!RADII.includes(patch.radius)) throw new Error('Cantos inválidos.'); cur.radius = patch.radius; }
  gdb.prepare('UPDATE accounts SET brand = ? WHERE id = ?').run(JSON.stringify(cur), accountId);
  return brandFor(accountId);
}

export function setSlug(accountId, slug) {
  const s = String(slug || '').toLowerCase().trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(s)) throw new Error('Endereço: de 3 a 40 letras minúsculas, números ou hífen.');
  const other = gdb.prepare('SELECT id FROM accounts WHERE slug = ?').get(s);
  if (other && other.id !== Number(accountId)) throw new Error('Esse endereço já é de outra conta.');
  gdb.prepare('UPDATE accounts SET slug = ? WHERE id = ?').run(s, accountId);
}

/** Recebe o logo como data URL (PNG, JPG, WebP ou SVG, até 400 KB). */
export function setLogo(accountId, dataUrl) {
  const acc = gdb.prepare('SELECT brand FROM accounts WHERE id = ?').get(accountId);
  if (!acc) throw new Error('Conta não encontrada.');
  const b = { ...DEFAULT_BRAND, ...JSON.parse(acc.brand || '{}') };
  if (!dataUrl) {
    gdb.prepare('UPDATE accounts SET brand = ?, logo = NULL, logo_mime = NULL WHERE id = ?').run(JSON.stringify({ ...b, logo: false, logoVersion: (b.logoVersion || 0) + 1 }), accountId);
    return brandFor(accountId);
  }
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m || !LOGO_TYPES[m[1]]) throw new Error('Envie o logo em PNG, JPG, WebP ou SVG.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_LOGO_BYTES) throw new Error('O logo passa de 400 KB. Exporte numa resolução menor (até 600 px de largura basta).');
  if (m[1] === 'image/svg+xml' && /<script|on\w+\s*=|javascript:|<foreignObject/i.test(buf.toString('utf8'))) throw new Error('Esse SVG tem código embutido. Exporte de novo como imagem simples ou use PNG.');
  gdb.prepare('UPDATE accounts SET logo = ?, logo_mime = ?, brand = ? WHERE id = ?').run(buf, m[1], JSON.stringify({ ...b, logo: true, logoVersion: (b.logoVersion || 0) + 1 }), accountId);
  return brandFor(accountId);
}

export function logoOf(accountId) {
  const row = gdb.prepare('SELECT logo, logo_mime FROM accounts WHERE id = ?').get(Number(accountId));
  return row?.logo ? { data: Buffer.from(row.logo), mime: row.logo_mime } : null;
}
