// Lista de "não contatar" (LGPD). Quem pede para não receber mensagens entra aqui e fica bloqueado
// em TODAS as contas: nenhum número da empresa volta a falar com essa pessoa, e buscas futuras já
// trazem o lead como descartado.
import { gdb, db, listAccounts } from './db.js';
import { withAccount } from './tenant.js';
import { classifyPhone } from './scoring.js';

/** DDD + 8 últimos dígitos: ignora o 9º dígito e o +55. */
export function phoneKey(raw) {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length >= 10 ? `${d.slice(0, 2)}${d.slice(-8)}` : null;
}
const cleanCnpj = (c) => (c ? String(c).replace(/\D/g, '') || null : null);

// Frases de quem não quer mais ser contatado. Uma objeção ("agora não") NÃO entra aqui.
const OPT_OUT = /\b(n[aã]o (me )?(mande|mandem|envie|enviem|chame|chamem|ligue|liguem|contate|contatem|procure|procurem)( mais)?|para(r)? de (me )?(mandar|enviar|chamar|ligar)|parem de|me (tire|tira|remova|remove|exclua|exclui)( d[aeo]s?)? (lista|contatos?|cadastro)|descadastr|sair da lista|n[aã]o quero (mais )?(receber|mensage(m|ns)|contato|ser contatad[oa])|bloquear (seu|esse|este) n[uú]mero|vou (te )?bloquear|isso [eé] spam|denunciar)\b/i;

export function isOptOut(text) {
  return OPT_OUT.test(String(text || '').normalize('NFC'));
}

export function isBlocked({ phone, cnpj, jid } = {}) {
  const keys = [phoneKey(phone), jid ? phoneKey(String(jid).split('@')[0].split(':')[0]) : null].filter(Boolean);
  for (const k of keys) if (gdb.prepare('SELECT 1 FROM dnc WHERE phone_key = ?').get(k)) return true;
  const c = cleanCnpj(cnpj);
  return Boolean(c && gdb.prepare('SELECT 1 FROM dnc WHERE cnpj = ?').get(c));
}

export function listDnc() {
  return gdb.prepare(`SELECT d.id, d.phone_key, d.cnpj, d.name, d.reason, d.added_by, d.at, a.name account
    FROM dnc d LEFT JOIN accounts a ON a.id = d.account_id ORDER BY d.id DESC LIMIT 2000`).all();
}

/** Marca, em todas as contas, os leads com esse telefone/CNPJ como descartados e desliga a IA. */
function applyEverywhere(key, cnpj) {
  for (const acc of listAccounts()) {
    withAccount(acc.id, () => {
      const rows = db.prepare(`SELECT id, phone, wa_jid, cnpj, status FROM businesses WHERE dnc = 0 AND (phone IS NOT NULL OR wa_jid IS NOT NULL OR cnpj IS NOT NULL)`).all();
      for (const r of rows) {
        const hit = (key && (phoneKey(classifyPhone(r.phone).digits) === key || phoneKey((r.wa_jid || '').split('@')[0]) === key)) || (cnpj && cleanCnpj(r.cnpj) === cnpj);
        if (!hit) continue;
        db.prepare(`UPDATE businesses SET dnc = 1, ai_enabled = 0, cadence_off = 1,
          status = CASE WHEN status IN ('ganho') THEN status ELSE 'descartado' END, updated_at = datetime('now') WHERE id = ?`).run(r.id);
        db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(r.id, 'Sistema', 'dnc', 'Entrou na lista de não contatar');
      }
    });
  }
}

export function addDnc({ phone = null, cnpj = null, name = null, reason = null, accountId = null, who = null }) {
  const key = phoneKey(phone);
  const c = cleanCnpj(cnpj);
  if (!key && !c) throw new Error('Informe um telefone ou CNPJ válido.');
  if (key) gdb.prepare('INSERT OR IGNORE INTO dnc(phone_key, name, reason, account_id, added_by) VALUES(?,?,?,?,?)').run(key, name, reason, accountId, who);
  if (c) gdb.prepare('INSERT OR IGNORE INTO dnc(cnpj, name, reason, account_id, added_by) VALUES(?,?,?,?,?)').run(c, name, reason, accountId, who);
  applyEverywhere(key, c);
  return { phoneKey: key, cnpj: c };
}

export function removeDnc(id) {
  gdb.prepare('DELETE FROM dnc WHERE id = ?').run(Number(id));
}
