// Troca de senha com código enviado por e-mail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SYNCH_DB = ':memory:';
process.env.MAIL_FROM = 'Teste <no-reply@teste.com>';
process.env.BREVO_API_KEY = 'chave-de-teste';
const { gdb } = await import('../db.js');
const auth = await import('../auth.js');
const { captureMail } = await import('../mailer.js');
const box = captureMail();
const codeFrom = (m) => m.text.match(/\b(\d{6})\b/)[1];

test('código por e-mail: confirmar e-mail, trocar senha, esqueci a senha', async () => {
  auth.seedIfEmpty({ accounts: 1 });
  const u = gdb.prepare(`SELECT * FROM users WHERE username = 'vendedor1'`).get();
  assert.equal(auth.emailCodesOn(), true);
  await assert.rejects(auth.sendPasswordCode(u.id), /Cadastre seu e-mail/);

  // e-mail só grava depois do código
  await auth.sendEmailCode(u.id, 'Vend@Empresa.com');
  assert.equal(box.at(-1).to, 'vend@empresa.com');
  assert.equal(gdb.prepare('SELECT email FROM users WHERE id = ?').get(u.id).email, null);
  assert.throws(() => auth.confirmEmail(u.id, 'vend@empresa.com', '000000'.replace('0', codeFrom(box.at(-1))[0] === '0' ? '1' : '0')), /incorreto/);
  auth.confirmEmail(u.id, 'vend@empresa.com', codeFrom(box.at(-1)));
  assert.equal(gdb.prepare('SELECT email FROM users WHERE id = ?').get(u.id).email, 'vend@empresa.com');

  // trocar a senha logado: código + limite de 1 por minuto
  gdb.exec('DELETE FROM auth_codes');
  const r = await auth.sendPasswordCode(u.id);
  assert.match(r.to, /^ve•+@empresa\.com$/);
  await assert.rejects(auth.sendPasswordCode(u.id), /1 minuto/);
  assert.throws(() => auth.resetPasswordWithCode(u.id, codeFrom(box.at(-1)), '123'), /8 caracteres/);
  auth.resetPasswordWithCode(u.id, codeFrom(box.at(-1)), 'senhaNova123');
  assert.ok(auth.login('vendedor1', 'senhaNova123'));
  assert.throws(() => auth.resetPasswordWithCode(u.id, codeFrom(box.at(-1)), 'outraSenha1'), /vencido/); // código não serve duas vezes

  // esqueci a senha: pelo e-mail; bloqueia depois de 5 erros
  gdb.exec('DELETE FROM auth_codes');
  const before = box.length;
  assert.deepEqual(await auth.forgotPassword('ninguem@x.com'), { userId: null });
  assert.equal(box.length, before, 'login inexistente não manda nada');
  await auth.forgotPassword('VEND@empresa.com');
  const good = codeFrom(box.at(-1));
  const wrong = good === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) assert.throws(() => auth.resetPasswordWithCode(u.id, wrong, 'senhaNova456'));
  assert.throws(() => auth.resetPasswordWithCode(u.id, good, 'senhaNova456'), /bloqueado/);
});
