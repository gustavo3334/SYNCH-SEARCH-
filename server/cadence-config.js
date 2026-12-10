// Configuração da cadência de follow-up (separada de cadence.js para evitar import circular).
import { getSetting } from './db.js';

export const DEFAULT_CADENCE = {
  enabled: false,
  steps: [
    { days: 2, text: 'Oi! Passando só para saber se você viu minha mensagem. Hoje, o que mais toma tempo de vocês no dia a dia{empresa_curta}?' },
    { days: 4, text: 'Oi, {nome}! Uma ideia rápida: {solucao} Faz sentido para vocês?' },
    { days: 7, text: 'Última mensagem, prometo 🙂 Se em algum momento quiserem organizar processos ou aparecer melhor no Google, é só me chamar aqui. Abraço!' },
  ],
};

export function cadenceConfig() {
  const c = { ...DEFAULT_CADENCE, ...(getSetting('cadence', null) || {}) };
  c.steps = (Array.isArray(c.steps) ? c.steps : DEFAULT_CADENCE.steps)
    .map((s) => ({ days: Math.max(1, Math.min(30, Number(s.days) || 1)), text: String(s.text || '').slice(0, 1000) }))
    .filter((s) => s.text.trim())
    .slice(0, 5);
  return c;
}

/** O lead ainda tem follow-up automático por vir? (aí não é marcado como perdido por silêncio) */
export function cadencePending(row, cfg = cadenceConfig()) {
  return Boolean(cfg.enabled && !row.cadence_off && !row.replied_at && (row.cadence_step || 0) < cfg.steps.length);
}
