// Cadência de follow-up automática e tarefas de pós-venda.
//
// Quem recebeu a primeira mensagem e não respondeu ganha até 3 lembretes (D+2, D+4, D+7 por padrão,
// editáveis em Configurações). Para na hora em que o cliente responde, pede para parar, ou quando o
// vendedor desliga a cadência no lead. Os envios respeitam as travas do número (guard.js).
import { companyName } from './brand.js';
import { db, getSetting } from './db.js';
import { currentAccount } from './tenant.js';
import { NICHE_BY_ID } from './niches.js';
import { solutionFor } from './approach.js';
import { waStatus } from './whatsapp.js';
import { sendAutomated } from './conversations.js';
import { checkSend, recordSend, jitter } from './guard.js';
import { cadenceConfig } from './cadence-config.js';

export { cadenceConfig } from './cadence-config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Set();

function shortName(name) {
  if (!name) return null;
  const legal = /\b(ltda|eireli|epp|s\/?a|sociedade|limitada|me)\b\.?$/i.test(name.trim());
  const shouting = name === name.toUpperCase() && /[A-Z]{4}/.test(name);
  return legal || shouting || name.split(/\s+/).length > 5 ? null : name;
}

export function fillTemplate(text, lead, { company = 'Synch', seller = '' } = {}) {
  const nm = shortName(lead.name);
  const sol = solutionFor(lead.niche) || 'automatizamos tarefas repetitivas (agenda, orçamentos, cobrança e atendimento no WhatsApp) para sobrar tempo para vender.';
  return String(text)
    .replace(/\{nome\}/g, nm || 'tudo bem')
    .replace(/\{empresa_curta\}/g, nm ? ` na ${nm}` : '')
    .replace(/\{empresa\}/g, company)
    .replace(/\{vendedor\}/g, seller || '')
    .replace(/\{segmento\}/g, (NICHE_BY_ID[lead.niche]?.label || 'seu segmento').toLowerCase())
    .replace(/\{solucao\}/g, sol.charAt(0).toLowerCase() + sol.slice(1))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Leads com follow-up vencido, do mais quente para o mais frio. */
export function dueFollowups(cfg = cadenceConfig()) {
  if (!cfg.enabled || !cfg.steps.length) return [];
  const rows = db.prepare(`
    SELECT b.*, m.at last_out_at FROM businesses b
    JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE business_id = b.id)
    WHERE b.status = 'contatado' AND b.replied_at IS NULL AND b.cadence_off = 0 AND b.dnc = 0 AND b.inbound = 0
      AND b.wa_jid IS NOT NULL AND b.first_contact_at IS NOT NULL AND b.cadence_step < ? AND m.direction = 'out'
    ORDER BY b.score DESC LIMIT 200`).all(cfg.steps.length);
  const now = Date.now();
  return rows.filter((r) => {
    const step = cfg.steps[r.cadence_step];
    return step && now - Date.parse(`${r.last_out_at.replace(' ', 'T')}Z`) >= step.days * 86_400_000;
  });
}

/** Roda a cadência da conta atual. Envia poucos por rodada, com intervalos aleatórios. */
export async function runCadence({ maxPerRun = 3 } = {}) {
  const acc = currentAccount();
  if (running.has(acc)) return 0;
  const cfg = cadenceConfig();
  if (!cfg.enabled || waStatus().status !== 'open') return 0;
  running.add(acc);
  let sent = 0;
  try {
    const company = companyName();
    for (const lead of dueFollowups(cfg)) {
      if (sent >= maxPerRun) break;
      const g = checkSend('followup');
      if (!g.ok) break;
      const text = fillTemplate(cfg.steps[lead.cadence_step].text, lead, { company, seller: lead.owner || '' });
      try {
        await sendAutomated(lead.id, text, 'cadencia');
        recordSend('followup', lead.id);
        db.prepare('UPDATE businesses SET cadence_step = cadence_step + 1 WHERE id = ?').run(lead.id);
        db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(lead.id, 'Cadência', 'followup', `follow-up ${lead.cadence_step + 1} de ${cfg.steps.length} enviado`);
        sent++;
      } catch (e) {
        // Número sem WhatsApp etc.: tira da cadência para não tentar de novo.
        db.prepare('UPDATE businesses SET cadence_off = 1 WHERE id = ?').run(lead.id);
        db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(lead.id, 'Cadência', 'followup', `não enviado: ${e.message}`);
      }
      if (sent < maxPerRun) await sleep(jitter(45_000, 120_000));
    }
  } finally {
    running.delete(acc);
  }
  return sent;
}

// ---------------------------------------------------------------- pós-venda
const POST_SALE = [
  { days: 7, kind: 'satisfacao', title: 'Perguntar se está tudo certo com a entrega' },
  { days: 30, kind: 'indicacao', title: 'Pedir indicação de outro empresário' },
  { days: 60, kind: 'upsell', title: 'Oferecer o próximo passo (automação ou sistema)' },
];

export function createPostSaleTasks(businessId) {
  if (db.prepare(`SELECT 1 FROM tasks WHERE business_id = ? AND kind IN ('satisfacao','indicacao','upsell')`).get(businessId)) return 0;
  const ins = db.prepare(`INSERT INTO tasks(business_id, due_date, kind, title) VALUES(?, date('now', 'localtime', ?), ?, ?)`);
  for (const t of POST_SALE) ins.run(businessId, `+${t.days} days`, t.kind, t.title);
  return POST_SALE.length;
}

export function dueTasks({ owner = null } = {}) {
  return db.prepare(`SELECT t.*, b.name, b.phone, b.owner, b.niche FROM tasks t JOIN businesses b ON b.id = t.business_id
    WHERE t.done_at IS NULL AND t.due_date <= date('now', 'localtime') ${owner ? 'AND (b.owner = ? OR b.owner IS NULL)' : ''}
    ORDER BY t.due_date LIMIT 100`).all(...(owner ? [owner] : []));
}

export function tasksFor(businessId) {
  return db.prepare('SELECT * FROM tasks WHERE business_id = ? ORDER BY due_date').all(businessId);
}

export function completeTask(id, done = true) {
  db.prepare(`UPDATE tasks SET done_at = ${done ? "datetime('now')" : 'NULL'} WHERE id = ?`).run(Number(id));
}
