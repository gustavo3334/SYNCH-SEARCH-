export const TEMP_LABEL = { quente: 'Quente', morno: 'Morno', frio: 'Frio' };

export const PAINS = [
  { code: 'site_fora', label: 'Site fora do ar' },
  { code: 'site_desativado', label: 'Site desativado' },
  { code: 'sem_site', label: 'Sem site' },
  { code: 'so_social', label: 'Só rede social' },
  { code: 'so_marketplace', label: 'Só marketplace' },
  { code: 'site_fraco', label: 'Site fraco' },
  { code: 'site_ok', label: 'Site ok (automação e sistemas)' },
];

export function painClass(code) {
  if (code === 'site_fora' || code === 'site_desativado') return 'broken';
  if (code === 'site_ok') return 'ok';
  return 'need';
}

export const fmtInt = (n) => (n == null ? '—' : Number(n).toLocaleString('pt-BR'));
export const fmtRating = (r) => (r == null ? '—' : Number(r).toFixed(1).replace('.', ','));
export const fmtMoney = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));

export function initials(name = '') {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?';
}

// Identidade preto e branco: avatares monocromáticos, diferenciados pelas iniciais.
// Tons sóbrios, um por vendedor (o mesmo nome sempre ganha a mesma cor).
const AVATAR_TONES = ['#2f6f66', '#7a5a2e', '#465a8a', '#8a4a44', '#5f4f86', '#3d6f86', '#6b6f2e'];
export function avatarColor(name = '') {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

export function relTime(iso) {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'agora';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  if (days < 30) return `há ${days} d`;
  return d.toLocaleDateString('pt-BR');
}

export function phoneDisplay(p) {
  if (!p) return '';
  const d = p.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p;
}

/**
 * Rota de visitas presenciais: ordena os leads pelo vizinho mais próximo (a partir do primeiro)
 * e monta um link do Google Maps com até 10 paradas. Só entram leads com localização.
 */
export function visitRoute(leads, max = 10) {
  const pts = leads.filter((l) => l.lat != null && l.lon != null).slice(0, 40);
  if (pts.length < 2) return null;
  const d = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));
  const order = [pts[0]];
  const rest = pts.slice(1);
  while (rest.length && order.length < max) {
    const last = order[order.length - 1];
    let bi = 0;
    for (let i = 1; i < rest.length; i++) if (d(last, rest[i]) < d(last, rest[bi])) bi = i;
    order.push(rest.splice(bi, 1)[0]);
  }
  const fmt = (l) => `${l.lat},${l.lon}`;
  const p = new URLSearchParams({ api: '1', origin: fmt(order[0]), destination: fmt(order[order.length - 1]), travelmode: 'driving' });
  if (order.length > 2) p.set('waypoints', order.slice(1, -1).map(fmt).join('|'));
  return { url: `https://www.google.com/maps/dir/?${p}`, stops: order.length };
}

// ---------------------------------------------------------------- white label
/** Contraste WCAG entre duas cores #RRGGBB. */
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const onAccentFor = (hex) => (contrastRatio(hex, '#000000') >= contrastRatio(hex, '#ffffff') ? '#000000' : '#ffffff');

/** Ícone da aba com a inicial do nome, na cor da marca (para quem ainda não enviou logo). */
function letterIcon(name = '?', bg = '#0e6b73', fg = '#ffffff') {
  const ch = String(name).trim().charAt(0).toUpperCase() || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="32" y="44" font-family="Georgia,serif" font-size="38" font-weight="700" text-anchor="middle" fill="${fg}">${ch.replace(/[<&]/g, '')}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Aplica a identidade visual do cliente na página inteira (tema, cor, fonte, cantos, favicon, título). */
/** Segunda cor do gradiente: a cor da marca girada no círculo cromático, um pouco mais clara. */
export function hueShift(hex, deg) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ff5fa2';
  const n = parseInt(m[1], 16);
  let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0; const l = (max + min) / 2; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + deg + 360) % 360;
  const s2 = Math.max(s, 0.7), l2 = Math.min(Math.max(l, 0.55), 0.68);
  const c = (1 - Math.abs(2 * l2 - 1)) * s2, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m0 = l2 - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r1, g1, b1].map((v) => Math.round((v + m0) * 255).toString(16).padStart(2, '0')).join('');
}

export function applyBrand(b) {
  if (!b) return;
  const root = document.documentElement;
  root.dataset.theme = b.theme || 'escuro';
  root.dataset.radius = b.radius || 'padrao';
  root.style.setProperty('--accent', b.accent);
  root.style.setProperty('--on-accent', b.onAccent || onAccentFor(b.accent));
  root.style.setProperty('--accent-2', hueShift(b.accent, 48));
  // Fira Sans (padrão) e Inter vêm junto com o sistema; as outras, do Google Fonts.
  const body = !b.font || b.font === 'Fira Sans' ? "'Fira Sans'" : b.font === 'Inter' ? "'Inter Variable'" : `'${b.font}'`;
  root.style.setProperty('--font', body);
  // Títulos e números em Bitter só com a fonte padrão; com a fonte do cliente, tudo nela.
  root.style.setProperty('--font-display', !b.font || b.font === 'Fira Sans' ? "'Bitter'" : body);
  let link = document.getElementById('brand-font');
  if (b.fontCss) {
    if (!link) { link = document.createElement('link'); link.id = 'brand-font'; link.rel = 'stylesheet'; document.head.appendChild(link); }
    if (link.href !== b.fontCss) link.href = b.fontCss;
  } else if (link) link.remove();
  const icon = document.querySelector("link[rel='icon']");
  if (icon) icon.href = b.logoUrl || (b.isDefault && (!b.platform || b.platform === 'Synch Search') ? '/favicon.svg' : letterIcon(b.isDefault ? b.platform : b.name, b.accent, b.onAccent));
  document.title = b.isDefault ? `${b.platform} · Prospecção` : `${b.name} · Prospecção`;
  try { if (b.slug) localStorage.setItem('synch.brand', b.slug); } catch { /* armazenamento indisponível */ }
}
