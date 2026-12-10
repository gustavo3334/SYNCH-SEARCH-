// Modo agência de marketing: o que a conta vende, exemplos de solução por segmento,
// cases reais da agência e os ganchos de marketing usados na abordagem e na IA.
import { getSetting } from './db.js';
import { NICHE_BY_ID } from './niches.js';
import { businessType } from './marketing.js';

export const AGENCY_BRIEF = `Somos uma agência de marketing digital que ajuda negócios locais a atrair mais clientes pela internet.
O que fazemos: Google Meu Negócio (perfil completo, fotos, posts e estratégia de avaliações para subir no Google Maps); tráfego pago no Google e no Instagram/Facebook, com Pixel do Meta e Google Analytics instalados para medir cada real investido; gestão de redes sociais; sites e páginas de captura que convertem visita em contato no WhatsApp.
Como vendemos: primeiro entendemos como os clientes encontram a empresa hoje e o que a empresa quer aumentar (agenda, pedidos, orçamentos); depois mostramos onde está a maior oportunidade. Oferecemos um diagnóstico gratuito da presença digital.
Objetivo da conversa: entender o objetivo e a situação atual, mostrar a oportunidade e marcar uma reunião rápida (ligação ou videochamada) para apresentar o diagnóstico e a proposta.
Preços e prazos: não informe valores. O consultor apresenta o plano e o investimento na reunião.`;

// Exemplo do que a agência faz por grupo de segmento (usado pela IA só depois de entender o objetivo).
const GROUP_SOLUTIONS = {
  'Saúde': 'Para clínicas e consultórios, por exemplo, trabalhamos o perfil no Google Maps e as avaliações para aparecer entre os primeiros quando alguém procura o serviço no bairro, e campanhas no Google que levam direto para o agendamento no WhatsApp.',
  'Serviços profissionais': 'Para escritórios, por exemplo, montamos campanhas no Google para quem já está procurando o serviço e uma página de captura que transforma a visita em contato no WhatsApp, medindo o custo de cada cliente.',
  'Beleza': 'Para negócios de beleza, por exemplo, trabalhamos Instagram e anúncios locais para encher a agenda nos dias mais vazios, com o Pixel do Meta medindo quem agenda.',
  'Fitness e educação': 'Para academias e escolas, por exemplo, criamos campanhas de matrícula no Instagram e no Google na época certa do ano, medindo o custo de cada matrícula.',
  'Automotivo': 'Para negócios automotivos, por exemplo, colocamos a empresa no topo do Google Maps da região e campanhas no Google para quem procura o serviço com urgência.',
  'Casa e construção': 'Para empresas de casa e construção, por exemplo, montamos campanhas no Google e no Instagram que geram pedidos de orçamento no WhatsApp, com acompanhamento do custo por orçamento.',
  'Alimentação': 'Para restaurantes e delivery, por exemplo, trabalhamos o Google Maps, o Instagram e anúncios no raio de entrega para aumentar os pedidos diretos, sem comissão de aplicativo.',
  'Comércio': 'Para lojas, por exemplo, criamos campanhas no Instagram e no Google para quem está perto da loja ou procurando o produto, com o Pixel medindo as vendas pelo WhatsApp.',
  'Hospedagem e eventos': 'Para hospedagem e eventos, por exemplo, criamos campanhas que levam para a reserva direta, sem comissão das plataformas, e cuidamos das avaliações no Google.',
  'Empresas e indústria': 'Para empresas B2B, por exemplo, criamos campanhas no Google e no LinkedIn para gerar pedidos de cotação qualificados, com medição de cada contato.',
};
export function agencySolutionFor(niche) {
  return GROUP_SOLUTIONS[NICHE_BY_ID[niche]?.group] || 'Por exemplo, colocamos a empresa entre os primeiros do Google Maps da região e criamos campanhas que levam o cliente direto para o WhatsApp, medindo o resultado de cada real investido.';
}

/** Cases cadastrados pela agência: [{ niche, title, result }]. Até 3, do segmento mais próximo para o geral. */
export function cases() {
  const list = getSetting('cases', []);
  return Array.isArray(list) ? list.filter((c) => c && c.title && c.result) : [];
}
export function casesFor(niche) {
  const group = NICHE_BY_ID[niche]?.group;
  const all = cases();
  const same = all.filter((c) => c.niche === niche);
  const sameGroup = all.filter((c) => c.niche !== niche && c.niche && NICHE_BY_ID[c.niche]?.group === group);
  const general = all.filter((c) => !c.niche);
  return [...same, ...sameGroup, ...general].slice(0, 3);
}
export function cleanCases(list) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map((c) => ({
    niche: NICHE_BY_ID[c?.niche] ? c.niche : '',
    title: String(c?.title || '').trim().slice(0, 120),
    result: String(c?.result || '').trim().slice(0, 300),
  })).filter((c) => c.title && c.result);
}

export function defaultBrief() {
  return businessType() === 'agencia' ? AGENCY_BRIEF : null;
}

const parse = (v) => { if (!v) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return null; } };

/** Um fato de marketing medido sobre o lead, na voz da agência. Null se não houver nenhum. */
export function marketingHook(b) {
  const rank = parse(b.maps_rank);
  const gbp = parse(b.gbp);
  const a = b.audit && typeof b.audit === 'object' ? b.audit : parse(b.audit) || {};
  if (rank && rank.position == null) return `Pesquisei “${rank.query}” no Google e vocês não aparecem entre os ${rank.total} primeiros resultados do Maps; os concorrentes aparecem antes.`;
  if (rank && rank.position > 3) return `Pesquisei “${rank.query}” no Google e vocês aparecem em ${rank.position}º no Maps, depois de ${rank.position - 1} concorrentes. A maioria dos clientes escolhe entre os 3 primeiros.`;
  if ((a.kind === 'ok' || a.kind === 'weak') && a.tracking && !a.tracking.any) return 'Dei uma olhada no site de vocês e ele não tem Pixel do Meta nem Google Analytics: hoje não dá para saber quantos clientes chegam por ele.';
  if ((a.kind === 'ok' || a.kind === 'weak') && a.hasWhats === false && a.hasForm === false) return 'Entrei no site de vocês e não achei botão de WhatsApp nem formulário: quem chega por um anúncio ou pelo Google não tem um jeito rápido de pedir orçamento.';
  if (gbp?.recentNegative?.length) return `Vi que vocês receberam ${gbp.recentNegative.length === 1 ? 'uma avaliação negativa recente' : `${gbp.recentNegative.length} avaliações negativas recentes`} no Google, e quem pesquisa antes de escolher vê isso primeiro.`;
  if (gbp?.missing?.length >= 2) return `Vi que o perfil de vocês no Google está sem ${gbp.missing.slice(0, 2).join(' e ')}, itens que o Google usa para decidir quem aparece primeiro no Maps.`;
  if (rank && rank.position <= 3 && rank.avgReviewsTop && (b.reviews || 0) < rank.avgReviewsTop) return `Vi que vocês já aparecem em ${rank.position}º no Google Maps em “${rank.query}”. Dá para garantir essa posição antes que um concorrente passe na frente.`;
  return null;
}

/** Linhas de marketing para o contexto da IA (só o que foi medido). */
export function marketingContext(b) {
  const lines = [];
  const rank = parse(b.maps_rank);
  const gbp = parse(b.gbp);
  const a = b.audit && typeof b.audit === 'object' ? b.audit : parse(b.audit) || {};
  if (rank) lines.push(`Google Maps em “${rank.query}”: ${rank.position ? `${rank.position}º lugar` : `fora dos ${rank.total} primeiros`}${rank.top?.length ? `; à frente: ${rank.top.map((c) => `${c.name} (${c.reviews} avaliações)`).join(', ')}` : ''}`);
  if (a.tracking) lines.push(`Medição no site: ${a.tracking.any ? ['metaPixel', 'ga4', 'gtm', 'googleAds'].filter((k) => a.tracking[k]).map((k) => ({ metaPixel: 'Pixel do Meta', ga4: 'GA4', gtm: 'GTM', googleAds: 'Google Ads' }[k])).join(', ') || 'alguma ferramenta' : 'nenhuma (sem Pixel nem Analytics)'}`);
  if (a.kind === 'ok' || a.kind === 'weak') lines.push(`Conversão no site: ${[a.hasWhats && 'botão de WhatsApp', a.hasForm && 'formulário', a.hasTel && 'telefone clicável'].filter(Boolean).join(', ') || 'nenhum botão de WhatsApp nem formulário'}`);
  if (a.tracking?.instagramHandle || b.instagram) lines.push(`Instagram: ${a.tracking?.instagramHandle ? `@${a.tracking.instagramHandle} (linkado no site)` : `${b.instagram} (o site não leva até ele)`}`);
  if (gbp) lines.push(`Perfil do Google: ${gbp.missing.length ? `falta ${gbp.missing.join(', ')}` : 'completo'}${gbp.recentNegative?.length ? `; ${gbp.recentNegative.length} avaliações negativas recentes` : ''}`);
  const cs = casesFor(b.niche);
  if (cs.length) lines.push(`Cases reais da agência (pode citar, sem mudar nenhum número):\n${cs.map((c) => `- ${c.title}: ${c.result}`).join('\n')}`);
  else lines.push('Cases: nenhum cadastrado. Não cite clientes nem resultados.');
  return lines.join('\n');
}

export function isAgency() { return businessType() === 'agencia'; }
