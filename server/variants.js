// Teste A/B das mensagens de abertura.
//
// Cada primeira mensagem guarda a variante usada (businesses.variant). A taxa de resposta de cada
// uma é medida e a próxima escolha usa "amostragem de Thompson": a variante que mais responde é
// usada mais vezes, mas as outras continuam sendo testadas de vez em quando (o vencedor pode mudar).
import { db } from './db.js';
import { VARIANTS } from './approach.js';

/** Amostra de uma distribuição Beta(a, b) (via duas Gamma). Suficiente para a escolha. */
function gamma(k) {
  // Marsaglia–Tsang (k >= 1); para k < 1 usa o truque de potência.
  if (k < 1) return gamma(1 + k) * Math.random() ** (1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do {
      const u1 = Math.random(); const u2 = Math.random();
      x = Math.sqrt(-2 * Math.log(u1 || 1e-12)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v ** 3;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const beta = (a, b) => { const x = gamma(a); return x / (x + gamma(b)); };

/**
 * Resultados por variante. Só conta abordagens com pelo menos 2 dias (ou que já responderam),
 * para não punir mensagens que acabaram de sair.
 */
export function variantStats() {
  const rows = db.prepare(`
    SELECT variant, COUNT(*) sent,
      SUM(replied_at IS NOT NULL) replied,
      SUM(status IN ('reuniao','proposta','ganho')) meetings
    FROM businesses
    WHERE variant IS NOT NULL AND first_contact_at IS NOT NULL
      AND (replied_at IS NOT NULL OR first_contact_at <= datetime('now', '-2 days'))
    GROUP BY variant`).all();
  return Object.keys(VARIANTS).map((id) => {
    const r = rows.find((x) => x.variant === id) || { sent: 0, replied: 0, meetings: 0 };
    return { id, label: VARIANTS[id], sent: r.sent, replied: r.replied || 0, meetings: r.meetings || 0, rate: r.sent ? (r.replied || 0) / r.sent : null };
  });
}

/** Escolhe a variante para um lead. 'D' (Raio-X) só entra com Raio-X gerado e link público. */
export function chooseVariant({ canRaiox = false, stats = variantStats() } = {}) {
  const pool = stats.filter((s) => s.id !== 'D' || canRaiox);
  let best = pool[0].id;
  let bestDraw = -1;
  for (const s of pool) {
    const draw = beta(1 + s.replied, 1 + (s.sent - s.replied));
    if (draw > bestDraw) { bestDraw = draw; best = s.id; }
  }
  return best;
}
