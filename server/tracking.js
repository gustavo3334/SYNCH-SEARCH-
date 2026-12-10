// Ferramentas de marketing instaladas no site (lidas do HTML da página inicial).
// Para uma agência, "anuncia mas não mede" e "não mede nada" são ganchos fortes de venda.

const RULES = {
  metaPixel: [/connect\.facebook\.net\/[^"']*fbevents\.js/i, /fbq\(\s*['"]init['"]/i],
  ga4: [/googletagmanager\.com\/gtag\/js\?id=G-/i, /gtag\(\s*['"]config['"]\s*,\s*['"]G-[A-Z0-9]+/i],
  gtm: [/googletagmanager\.com\/gtm\.js/i, /GTM-[A-Z0-9]{4,}/],
  googleAds: [/gtag\(\s*['"]config['"]\s*,\s*['"]AW-\d+/i, /googleadservices\.com\/pagead\/conversion/i, /googletagmanager\.com\/gtag\/js\?id=AW-/i],
  tiktok: [/analytics\.tiktok\.com\/i18n\/pixel/i, /ttq\.load\(/i],
  clarity: [/clarity\.ms\/tag\//i],
  hotjar: [/static\.hotjar\.com/i],
};

export const TRACKING_LABELS = {
  metaPixel: 'Pixel do Meta',
  ga4: 'Google Analytics 4',
  gtm: 'Google Tag Manager',
  googleAds: 'Conversão do Google Ads',
  tiktok: 'Pixel do TikTok',
  clarity: 'Microsoft Clarity',
  hotjar: 'Hotjar',
};

/** Devolve { metaPixel: bool, ga4: bool, ... , any: bool, analytics: bool, instagram: bool }. */
export function detectTracking(html = '') {
  const h = String(html).slice(0, 1_500_000);
  const out = {};
  for (const [k, list] of Object.entries(RULES)) out[k] = list.some((re) => re.test(h));
  // Tag Manager pode carregar Analytics e Pixel por dentro: conta como "mede alguma coisa".
  out.analytics = out.ga4 || out.gtm;
  out.any = Object.keys(RULES).some((k) => out[k]);
  const ig = h.match(/instagram\.com\/(?!p\/|reel\/|reels\/|explore\/|stories\/|accounts\/|sharer)([a-z0-9._]{2,30})/i);
  out.instagram = Boolean(ig);
  out.instagramHandle = ig ? ig[1].replace(/\.$/, '') : null;
  return out;
}
