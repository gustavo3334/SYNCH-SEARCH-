// Recuperação de emergência do login "admin", para quando ninguém lembra a senha.
// No Render > Environment, o dono cria SYNCH_ADMIN_RESET_PASSWORD com a senha nova e salva.
// Ao subir, o sistema troca a senha, derruba as sessões antigas do admin e, se houver
// SYNCH_ADMIN_EMAIL, cadastra o e-mail. Cada valor é usado uma vez só: reiniciar não desfaz
// uma troca de senha feita depois. A senha nunca vai para os logs.
// Depois de entrar, apague SYNCH_ADMIN_RESET_PASSWORD do Render.
import { gdb, getGlobal, setGlobal } from './db.js';
import { hashPassword, verifyPassword, validatePassword, setEmailDirect } from './auth.js';

const USED = 'adminResetUsed';

export function recoverAdmin(env = process.env) {
  const password = env.SYNCH_ADMIN_RESET_PASSWORD;
  if (!password) return 'desligada';
  if (verifyPassword(password, getGlobal(USED, ''))) return 'já usada';
  const err = validatePassword(password);
  if (err) return `senha recusada: ${err}`;
  const admin = gdb.prepare(`SELECT id FROM users WHERE username = 'admin' AND role = 'admin'`).get();
  if (!admin) return 'login admin não encontrado';
  gdb.exec('BEGIN');
  try {
    gdb.prepare('UPDATE users SET pass_hash = ?, must_change = 0, active = 1 WHERE id = ?').run(hashPassword(password), admin.id);
    gdb.prepare('DELETE FROM sessions WHERE user_id = ?').run(admin.id);
    setGlobal(USED, hashPassword(password));
    gdb.exec('COMMIT');
  } catch (e) { gdb.exec('ROLLBACK'); throw e; }
  if (!env.SYNCH_ADMIN_EMAIL) return 'senha trocada';
  try { setEmailDirect(admin.id, env.SYNCH_ADMIN_EMAIL); return 'senha trocada e e-mail cadastrado'; }
  catch (e) { return `senha trocada; e-mail não cadastrado: ${e.message}`; }
}
