// Proposta comercial pronta para imprimir/salvar em PDF (Ctrl+P → Salvar como PDF).
// O conteúdo é rascunhado pela IA a partir da conversa e editável no painel do lead antes de enviar.
import { NICHE_BY_ID } from './niches.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const list = (items) => (Array.isArray(items) && items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '');

/** Proposta sem IA: estrutura mínima a partir do segmento e da dor detectada. */
export function fallbackDraft(lead) {
  const niche = NICHE_BY_ID[lead.niche]?.label || 'empresa';
  let pain = null;
  try { pain = JSON.parse(lead.pain || 'null'); } catch { /* sem dor */ }
  return {
    titulo: `Proposta para ${lead.name}`,
    contexto: `${lead.name} atua no segmento de ${niche.toLowerCase()}${lead.city ? `, em ${lead.city}` : ''}.`,
    problema: pain?.label ? `Ponto principal identificado: ${pain.label.toLowerCase()}.` : 'A definir com o cliente na reunião.',
    solucao: 'Solução sob medida para o problema principal da empresa, apresentada e ajustada na reunião.',
    itens: ['Diagnóstico do processo atual', 'Desenho da solução', 'Implementação', 'Treinamento da equipe', 'Suporte após a entrega'],
    beneficios: ['Menos tempo gasto com tarefas repetitivas', 'Atendimento mais rápido ao cliente', 'Mais visibilidade online'],
    prazo: 'a combinar',
    investimento: 'a definir na reunião',
    proximos_passos: ['Validar o escopo com o cliente', 'Enviar a proposta final com valores', 'Iniciar o projeto'],
  };
}

export function renderProposal(lead, draft, { company = 'Synch', seller = '', date = new Date(), logoUrl = null, accent = null } = {}) {
  const d = draft || fallbackDraft(lead);
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.titulo)}</title>
<style>
@page{size:A4;margin:18mm}
body{font:11.5pt/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;max-width:760px;margin:32px auto;padding:0 24px}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#111'};padding-bottom:12px;margin-bottom:24px}
.brand{font-weight:800;font-size:22pt;letter-spacing:-.02em}.meta{text-align:right;color:#555;font-size:10pt}
h1{font-size:20pt;margin:0 0 4px;letter-spacing:-.01em}h2{font-size:12.5pt;text-transform:uppercase;letter-spacing:.06em;color:#444;margin:26px 0 8px}
p{margin:0 0 10px}ul{margin:0;padding-left:20px}li{margin:3px 0}
.box{background:#f4f4f5;border-radius:10px;padding:14px 16px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
footer{margin-top:36px;padding-top:12px;border-top:1px solid #ddd;color:#666;font-size:9.5pt}
.print{position:fixed;right:20px;top:20px;background:#111;color:#fff;border:0;border-radius:999px;padding:10px 18px;font-weight:600;cursor:pointer}
@media print{.print{display:none}body{margin:0;padding:0}}
</style></head><body>
<button class="print" onclick="window.print()">Imprimir / salvar PDF</button>
<header><div class="brand">${logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(company)}" style="max-height:44px;max-width:220px;display:block">` : esc(company)}</div><div class="meta">Proposta comercial<br>${esc(date.toLocaleDateString('pt-BR'))}</div></header>
<h1>${esc(d.titulo)}</h1>
<p style="color:#555">Para ${esc(lead.name)}${seller ? ` · Consultor: ${esc(seller)}` : ''}</p>
<h2>Contexto</h2><p>${esc(d.contexto)}</p>
<h2>O desafio</h2><p>${esc(d.problema)}</p>
<h2>A solução</h2><p>${esc(d.solucao)}</p>
<h2>O que está incluído</h2>${list(d.itens)}
<h2>Resultados esperados</h2>${list(d.beneficios)}
<div class="grid" style="margin-top:22px"><div class="box"><b>Prazo</b><br>${esc(d.prazo)}</div><div class="box"><b>Investimento</b><br>${esc(d.investimento)}</div></div>
<h2>Próximos passos</h2>${list(d.proximos_passos)}
<footer>Proposta válida por 15 dias. ${esc(company)}${seller ? ` · ${esc(seller)}` : ''}</footer>
</body></html>`;
}
