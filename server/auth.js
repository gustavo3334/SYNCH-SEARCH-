// Login, sessões e contas.
//
// Papéis:
// - admin: vê e configura todas as contas (troca de conta pelo seletor), cria usuários e cadastra as chaves.
// - vendedor: entra só na própria conta, prospecta, conversa e conecta o WhatsApp da conta.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gdb, DATA_DIR, isMemory, listAccounts, openTenant, getGlobal } from './db.js';
import { slugify, platformName } from './brand.js';
import { sendMail, mailEnabled } from './mailer.js';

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
const maskEmail = (e) => { if (!e) return null; const [a, d] = String(e).split('@'); return `${a.slice(0, 2)}${'•'.repeat(Math.max(1, a.length - 2))}@${d}`; };
const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, email: u.email || null, emailMasked: maskEmail(u.email), role: u.role, accountId: u.account_id, active: Boolean(u.active), mustChange: Boolean(u.must_change), lastLoginAt: u.last_login_at });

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

export function updateUser(id, { name, password, active, accountId, email }) {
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
  if (email !== undefined) setEmailDirect(u.id, email);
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

// ---------------------------------------------------------------- código por e-mail
// Troca de senha (logado ou "esqueci minha senha") e confirmação de e-mail novo usam um código de
// 6 dígitos que vale 15 minutos, aceita 5 tentativas e só pode ser pedido 1 vez por minuto.
const CODE_MINUTES = 15;
const MAX_TRIES = 5;
export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normEmail(e)) && normEmail(e).length <= 120;
const codeHash = (userId, purpose, code) => scryptSync(`${userId}:${purpose}:${code}`, 'synch-code', 32).toString('base64');

function issueCode(userId, purpose) {
  const recent = gdb.prepare(`SELECT COUNT(*) n FROM auth_codes WHERE user_id = ? AND created_at > datetime('now', '-60 seconds')`).get(userId).n;
  if (recent) throw new Error('Já mandamos um código agora há pouco. Espere 1 minuto para pedir outro.');
  const hour = gdb.prepare(`SELECT COUNT(*) n FROM auth_codes WHERE user_id = ? AND created_at > datetime('now', '-1 hour')`).get(userId).n;
  if (hour >= 6) throw new Error('Muitos códigos pedidos na última hora. Tente de novo mais tarde.');
  const code = String(randomBytes(4).readUInt32BE() % 1000000).padStart(6, '0');
  gdb.prepare(`DELETE FROM auth_codes WHERE (user_id = ? AND purpose = ?) OR created_at < datetime('now', '-1 day')`).run(userId, purpose);
  gdb.prepare(`INSERT INTO auth_codes(user_id, purpose, code_hash, expires_at) VALUES(?,?,?, datetime('now', '+${CODE_MINUTES} minutes'))`).run(userId, purpose, codeHash(userId, purpose, code));
  return code;
}

function checkCode(userId, purpose, code) {
  const row = gdb.prepare(`SELECT * FROM auth_codes WHERE user_id = ? AND purpose = ? ORDER BY id DESC LIMIT 1`).get(userId, purpose);
  const clean = String(code || '').replace(/\D/g, '');
  if (!row || row.expires_at < gdb.prepare(`SELECT datetime('now') t`).get().t) throw new Error('Código vencido ou inexistente. Peça um novo.');
  if (row.attempts >= MAX_TRIES) throw new Error('Código bloqueado depois de várias tentativas. Peça um novo.');
  const ok = clean.length === 6 && timingSafeEqual(Buffer.from(codeHash(userId, purpose, clean)), Buffer.from(row.code_hash));
  if (!ok) {
    gdb.prepare('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    const left = MAX_TRIES - row.attempts - 1;
    throw new Error(left > 0 ? `Código incorreto. Restam ${left} tentativa${left > 1 ? 's' : ''}.` : 'Código incorreto. Peça um novo.');
  }
  gdb.prepare('DELETE FROM auth_codes WHERE id = ?').run(row.id);
}

async function mailCode(to, code, what) {
  const brand = platformName();
  const text = `Seu código para ${what} no ${brand}: ${code}\n\nEle vale ${CODE_MINUTES} minutos. Se não foi você que pediu, ignore este e-mail: sua senha continua a mesma.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1d2327;max-width:460px">
<p>Seu código para ${what} no <b>${brand.replace(/[<>&]/g, '')}</b>:</p>
<p style="font-size:30px;letter-spacing:6px;font-weight:bold;margin:18px 0">${code}</p>
<p>Ele vale ${CODE_MINUTES} minutos.</p>
<p style="color:#666;font-size:13px">Se não foi você que pediu, ignore este e-mail: sua senha continua a mesma.</p></div>`;
  await sendMail({ to, subject: `${code} é o seu código de verificação`, text, html });
}

export const emailCodesOn = () => mailEnabled();

/** Logado: manda o código para o e-mail cadastrado, para trocar a senha. */
export async function sendPasswordCode(userId) {
  const u = gdb.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u?.email) throw new Error('Cadastre seu e-mail primeiro, em Configurações > Seu perfil.');
  const code = issueCode(u.id, 'password');
  try { await mailCode(u.email, code, 'trocar a senha'); }
  catch (e) { gdb.prepare(`DELETE FROM auth_codes WHERE user_id = ? AND purpose = 'password'`).run(u.id); throw e; }
  return { to: maskEmail(u.email) };
}

/** Troca a senha com o código do e-mail (logado ou pela tela "Esqueci minha senha"). */
export function resetPasswordWithCode(userId, code, next) {
  const u = gdb.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!u || !u.active) throw new Error('Código vencido ou inexistente. Peça um novo.');
  const err = validatePassword(next);
  if (err) throw new Error(err);
  checkCode(u.id, 'password', code);
  gdb.prepare('UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(next), u.id);
  gdb.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id); // derruba as sessões antigas
  return publicUser(gdb.prepare('SELECT * FROM users WHERE id = ?').get(u.id));
}

/** "Esqueci minha senha": aceita usuário ou e-mail. Responde igual exista ou não, para não revelar contas. */
export async function forgotPassword(login) {
  const v = String(login || '').trim();
  if (!v) throw new Error('Escreva seu usuário ou e-mail.');
  const u = gdb.prepare('SELECT * FROM users WHERE (username = ? COLLATE NOCASE OR lower(email) = ?) AND active = 1').get(v, normEmail(v));
  if (!u?.email) return { userId: null };
  const code = issueCode(u.id, 'password');
  try { await mailCode(u.email, code, 'criar uma senha nova'); }
  catch (e) { gdb.prepare(`DELETE FROM auth_codes WHERE user_id = ? AND purpose = 'password'`).run(u.id); throw e; }
  return { userId: u.id };
}
export function userIdForLogin(login) {
  const v = String(login || '').trim();
  return gdb.prepare('SELECT id FROM users WHERE (username = ? COLLATE NOCASE OR lower(email) = ?) AND active = 1').get(v, normEmail(v))?.id ?? null;
}

/** E-mail novo: manda um código para ele e só grava depois de confirmado. */
export async function sendEmailCode(userId, email) {
  const e = normEmail(email);
  if (!validEmail(e)) throw new Error('Esse e-mail não parece válido.');
  if (gdb.prepare('SELECT 1 FROM users WHERE lower(email) = ? AND id != ?').get(e, userId)) throw new Error('Esse e-mail já está em outro login.');
  const code = issueCode(userId, `email:${e}`);
  try { await mailCode(e, code, 'confirmar seu e-mail'); }
  catch (err) { gdb.prepare('DELETE FROM auth_codes WHERE user_id = ? AND purpose = ?').run(userId, `email:${e}`); throw err; }
  return { to: e };
}
export function confirmEmail(userId, email, code) {
  const e = normEmail(email);
  checkCode(userId, `email:${e}`, code);
  gdb.prepare('UPDATE users SET email = ? WHERE id = ?').run(e, userId);
  return publicUser(gdb.prepare('SELECT * FROM users WHERE id = ?').get(userId));
}
/** Sem envio de e-mail configurado, ou pelo admin: grava direto. */
export function setEmailDirect(userId, email) {
  const e = normEmail(email);
  if (e && !validEmail(e)) throw new Error('Esse e-mail não parece válido.');
  if (e && gdb.prepare('SELECT 1 FROM users WHERE lower(email) = ? AND id != ?').get(e, userId)) throw new Error('Esse e-mail já está em outro login.');
  gdb.prepare('UPDATE users SET email = ? WHERE id = ?').run(e || null, userId);
  return publicUser(gdb.prepare('SELECT * FROM users WHERE id = ?').get(userId));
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

// ---------------------------------------------------------------- cadastro pela tela de login
// Quem se cadastra ganha uma conta própria e vazia: não enxerga leads, conversas nem WhatsApp de
// nenhuma outra conta. O admin liga e desliga em Administração > Criar conta.
export const signupOpen = () => getGlobal('signupOpen', true) !== false;

export function signUp({ name, company, email, password }) {
  if (!signupOpen()) throw new Error('A criação de contas está fechada. Fale com o administrador.');
  const person = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const agency = String(company || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const e = normEmail(email);
  if (person.length < 2) throw new Error('Escreva seu nome.');
  if (agency.length < 2) throw new Error('Escreva o nome da sua agência.');
  if (!validEmail(e)) throw new Error('Esse e-mail não parece válido.');
  const err = validatePassword(password);
  if (err) throw new Error(err);
  if (gdb.prepare('SELECT 1 FROM users WHERE lower(email) = ?').get(e)) throw new Error('Já existe uma conta com esse e-mail. Entre ou use "Esqueci minha senha".');
  // A pessoa entra pelo e-mail; o usuário interno sai do começo dele.
  const base = (e.split('@')[0].replace(/[^a-z0-9._-]/g, '') || 'usuario').slice(0, 24).padEnd(3, '0');
  let username = base;
  for (let i = 2; gdb.prepare('SELECT 1 FROM users WHERE username = ?').get(username); i++) username = `${base}${i}`;
  gdb.exec('BEGIN');
  try {
    const acc = createAccount(agency);
    const u = createUser({ username, name: person, password, role: 'vendedor', accountId: acc.id });
    gdb.prepare('UPDATE users SET email = ?, must_change = 0 WHERE id = ?').run(e, u.id);
    gdb.exec('COMMIT');
  } catch (x) { gdb.exec('ROLLBACK'); throw x; }
  return login(e, password);
}

// ---------------------------------------------------------------- sessões
export function login(username, password) {
  // Aceita usuário ou e-mail (usuário nunca tem @, então um não se confunde com o outro).
  const v = String(username || '').trim();
  const u = v.includes('@') ? gdb.prepare('SELECT * FROM users WHERE lower(email) = ?').get(normEmail(v)) : gdb.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(v);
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
  if (adminPass === process.env.SYNCH_ADMIN_PASSWORD) gdb.prepare(`UPDATE users SET must_change = 0 WHERE username = 'admin'`).run(); // senha fixa do servidor
  if (validEmail(process.env.SYNCH_ADMIN_EMAIL)) gdb.prepare(`UPDATE users SET email = ? WHERE username = 'admin'`).run(normEmail(process.env.SYNCH_ADMIN_EMAIL));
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
