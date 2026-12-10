// Login, sessões e contas.
//
// Papéis:
// - admin: vê e configura todas as contas (troca de conta pelo seletor), cria usuários e cadastra as chaves.
// - vendedor: entra só na própria conta, prospecta, conversa e conecta o WhatsApp da conta.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gdb, DATA_DIR, isMemory, listAccounts, openTenant } from './db.js';
import { slugify } from './brand.js';

const SESSION_DAYS = 30;
export const COOKIE = 'synch_sid';

export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, s, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const expected = Buffer.from(h, 'base64');
  const got = scryptSync(String(pw), Buffer.from(s, 'base64'), expected.length);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export function validatePassword(pw) {
  const p = String(pw || '');
  if (p.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/^\d+$/.test(p) || /^[a-z]+$/i.test(p)) return 'Misture letras e números na senha.';
  return null;
}

const randomPassword = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) out += abc[b[i] % abc.length];
  return out.slice(0, 4) + '-' + out.slice(4, 8) + '-' + out.slice(8);
};

// ---------------------------------------------------------------- usuários
const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, accountId: u.account_id, active: Boolean(u.active), mustChange: Boolean(u.must_change), lastLoginAt: u.last_login_at });

export function listUsers() {
  return gdb.prepare('SELECT * FROM users ORDER BY role, account_id, name').all().map(publicUser);
}

export function createUser({ username, name, password, role, accountId }) {
  const uname = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(uname)) throw new Error('Usuário: de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado.');
  if (!['admin', 'vendedor'].includes(role)) throw new Error('Papel inválido.');
  if (role === 'vendedor' && !gdb.prepare('SELECT 1 FROM accounts WHERE id = ?').get(Number(accountId))) throw new Error('Escolha a conta do vendedor.');
  const err = validatePassword(password);
  if (err) throw new Error(err);
  try {
    const r = gdb.prepare('INSERT INTO users(username, name, pass_hash, role, account_id, must_change) VALUES(?,?,?,?,?,1) RETURNING *')
      .get(uname, String(name || uname).trim().slice(0, 60), hashPassword(password), role, role === 'vendedor' ? Number(accountId) : null);
    return publicUser(r);
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new Error('Já existe um usuário com esse nome.');
    throw e;
  }
}

/**
 * O nome da pessoa é o que aparece como responsável pelos leads, nas mensagens ("Meu nome é…"),
 * na agenda e no histórico. Ao trocar, atualiza tudo nas contas em que ela trabalha.
 */
function renameEverywhere(user, from, to) {
  if (isMemory && !listAccounts().length) return;
  const ids = user.role === 'admin' ? listAccounts().map((a) => a.id) : [user.account_id].filter(Boolean);
  for (const id of ids) {
    const t = openTenant(id);
    t.exec('BEGIN');
    try {
      const clash = t.prepare('SELECT id FROM sellers WHERE name = ?').get(to);
      if (clash) t.prepare('DELETE FROM sellers WHERE name = ?').run(from);
      else t.prepare('UPDATE sellers SET name = ? WHERE name = ?').run(to, from);
      t.prepare('UPDATE businesses SET owner = ? WHERE owner = ?').run(to, from);
      t.prepare('UPDATE events SET who = ? WHERE who = ?').run(to, from);
      t.prepare('UPDATE searches SET created_by = ? WHERE created_by = ?').run(to, from);
      t.prepare('UPDATE meetings SET created_by = ? WHERE created_by = ?').run(to, from);
      t.exec('COMMIT');
    } catch (e) { t.exec('ROLLBACK'); throw e; }
  }
}

export function updateUser(id, { name, password, active, accountId }) {
  const u = gdb.prepare('SELECT * FROM users WHERE id = ?').get(Number(id));
  if (!u) throw new Error('Usuário não encontrado.');
  if (name !== undefined) {
    const next = String(name).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (next && next !== u.name) {
      gdb.prepare('UPDATE users SET name = ? WHERE id = ?').run(next, u.id);
      renameEverywhere(u, u.name, next);
    }
  }
  if (password !== undefined) {
    const err = validatePassword(password);
    if (err) throw new Error(err);
    gdb.prepare('UPDATE users SET pass_hash = ?, must_change = 1 WHERE id = ?').run(hashPassword(password), u.id);
    gdb.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // senha nova derruba as sessões abertas
  }
  if (active !== undefined) {
    if (!active && u.role === 'admin' && gdb.prepare(`SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1`).get().n <= 1) throw new Error('Não dá para desativar o único admin.');
    gdb.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, u.id);
    if (!active) gdb.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  }
  if (accountId !== undefined && u.role === 'vendedor') {
    if (!gdb.prepare('SELECT 1 FROM accounts WHERE id = ?').get(Number(accountId))) throw new Error('Conta inválida.');
    gdb.prepare('UPDATE users SET account_id = ? WHERE id = ?').run(Number(accountId), u.id);
    gdb.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  }
  return publicUser(gdb.prepare('SELECT * FROM users WHERE id = ?').get(u.id));
}

export function changeOwnPassword(userId, current, next) {
  const u = gdb.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u || !verifyPassword(current, u.pass_hash)) throw new Error('A senha atual não confere.');
  const err = validatePassword(next);
  if (err) throw new Error(err);
  if (current === next) throw new Error('A senha nova precisa ser diferente da atual.');
  gdb.prepare('UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(next), userId);
}

// ---------------------------------------------------------------- contas
export function createAccount(name) {
  const n = String(name || '').trim().slice(0, 60);
  if (!n) throw new Error('Dê um nome para a conta.');
  return gdb.prepare('INSERT INTO accounts(name, slug) VALUES(?, ?) RETURNING id, name, slug, active, created_at').get(n, slugify(n));
}
export function renameAccount(id, name) {
  const n = String(name || '').trim().slice(0, 60);
  if (!n) throw new Error('Dê um nome para a conta.');
  gdb.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(n, Number(id));
}

// ---------------------------------------------------------------- sessões
export function login(username, password) {
  const u = gdb.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(username || '').trim());
  // Compara mesmo quando o usuário não existe, para não revelar quais nomes existem pelo tempo de resposta.
  const ok = verifyPassword(password, u?.pass_hash || 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86));
  if (!u || !ok || !u.active) return null;
  if (u.role === 'vendedor' && !gdb.prepare('SELECT 1 FROM accounts WHERE id = ? AND active = 1').get(u.account_id)) return null;
  const token = randomBytes(32).toString('base64url');
  const accountId = u.role === 'vendedor' ? u.account_id : (listAccounts({ activeOnly: true })[0]?.id ?? null);
  gdb.prepare(`INSERT INTO sessions(token, user_id, account_id, expires_at) VALUES(?,?,?, datetime('now', '+${SESSION_DAYS} days'))`).run(token, u.id, accountId);
  gdb.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(u.id);
  gdb.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run();
  return { token, user: publicUser(u), accountId };
}

export function logout(token) { gdb.prepare('DELETE FROM sessions WHERE token = ?').run(token); }

export function sessionFor(token) {
  if (!token) return null;
  const s = gdb.prepare(`SELECT u.*, s.account_id AS session_account FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > datetime('now') AND u.active = 1`).get(token);
  if (!s) return null;
  const user = publicUser(s);
  // Vendedor fica sempre preso à própria conta, mesmo que a sessão diga outra coisa.
  if (s.role === 'vendedor') return { token, user, accountId: user.accountId };
  const valid = s.session_account != null && gdb.prepare('SELECT 1 FROM accounts WHERE id = ?').get(s.session_account);
  return { token, user, accountId: valid ? s.session_account : listAccounts({ activeOnly: true })[0]?.id ?? null };
}

export function switchAccount(token, accountId) {
  if (!gdb.prepare('SELECT 1 FROM accounts WHERE id = ?').get(Number(accountId))) throw new Error('Conta não encontrada.');
  gdb.prepare('UPDATE sessions SET account_id = ? WHERE token = ?').run(Number(accountId), token);
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(token, { secure = false, clear = false } = {}) {
  return `${COOKIE}=${clear ? '' : token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}

// ---------------------------------------------------------------- tentativas de login
const attempts = new Map(); // ip -> { n, until }
export function loginBlocked(ip) {
  const a = attempts.get(ip);
  return a && a.until > Date.now() ? Math.ceil((a.until - Date.now()) / 1000) : 0;
}
export function loginFailed(ip) {
  const a = attempts.get(ip) || { n: 0, until: 0 };
  a.n += 1;
  if (a.n >= 5) { a.until = Date.now() + Math.min(15 * 60_000, 30_000 * 2 ** (a.n - 5)); }
  attempts.set(ip, a);
}
export function loginOk(ip) { attempts.delete(ip); }

// ---------------------------------------------------------------- primeiro uso
/**
 * Na primeira vez: cria 3 contas, 1 admin e 3 vendedores (um por conta) com senhas aleatórias.
 * As senhas aparecem no terminal e ficam em data/primeiro-acesso.txt (apague depois de anotar).
 * Cada pessoa troca a própria senha no primeiro login.
 */
export function seedIfEmpty({ accounts = 3 } = {}) {
  if (gdb.prepare('SELECT COUNT(*) n FROM users').get().n > 0) return null;
  const created = [];
  if (!listAccounts().length) for (let i = 1; i <= accounts; i++) createAccount(`Conta ${i}`);
  const accs = listAccounts();
  const adminPass = process.env.SYNCH_ADMIN_PASSWORD && !validatePassword(process.env.SYNCH_ADMIN_PASSWORD) ? process.env.SYNCH_ADMIN_PASSWORD : randomPassword();
  createUser({ username: 'admin', name: 'Admin', password: adminPass, role: 'admin' });
  created.push({ username: 'admin', password: adminPass, role: 'admin', account: 'todas' });
  accs.slice(0, accounts).forEach((a, i) => {
    const pw = randomPassword();
    createUser({ username: `vendedor${i + 1}`, name: `Vendedor ${i + 1}`, password: pw, role: 'vendedor', accountId: a.id });
    created.push({ username: `vendedor${i + 1}`, password: pw, role: 'vendedor', account: a.name });
  });
  const text = [
    'Synch Search: logins criados no primeiro uso.',
    'Cada pessoa troca a própria senha no primeiro acesso. Depois de anotar, APAGUE este arquivo.',
    '',
    ...created.map((c) => `${c.role === 'admin' ? 'ADMIN   ' : 'VENDEDOR'}  usuário: ${c.username.padEnd(11)} senha: ${c.password}   conta: ${c.account}`),
    '',
  ].join('\n');
  if (!isMemory) writeFileSync(resolve(DATA_DIR, 'primeiro-acesso.txt'), text, { mode: 0o600 });
  console.log(`\n${text}`);
  return created;
}
