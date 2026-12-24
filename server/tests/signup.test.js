// Criar conta pela tela de login.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SYNCH_DB = ':memory:';
const { gdb, setGlobal, listAccounts } = await import('../db.js');
const auth = await import('../auth.js');

const ok = { name: 'Ana Lima', company: 'Agência Lima', email: 'Ana@Lima.com', password: 'senhaBoa123' };

test('criar conta: conta própria, papel de vendedor e login por e-mail', () => {
  auth.seedIfEmpty({ accounts: 1 });
  const before = listAccounts().length;
  const r = auth.signUp({ ...ok, role: 'admin', accountId: 1 }); // campos extras não dão poder nenhum
  assert.equal(listAccounts().length, before + 1);
  assert.equal(r.user.role, 'vendedor');
  assert.notEqual(r.user.accountId, 1);
  assert.equal(r.user.mustChange, false);
  assert.equal(auth.sessionFor(r.token).accountId, r.user.accountId);
  assert.ok(auth.login('ana@LIMA.com', ok.password));
  assert.ok(auth.login('ana', ok.password));
  assert.equal(auth.login('ana@lima.com', 'errada123'), null);
  assert.equal(auth.login('ninguem@lima.com', ok.password), null);
});

test('criar conta: recusa dados ruins e e-mail repetido sem deixar conta órfã', () => {
  const n = listAccounts().length;
  assert.throws(() => auth.signUp(ok), /Já existe/);
  assert.throws(() => auth.signUp({ ...ok, email: 'x' }), /e-mail/);
  assert.throws(() => auth.signUp({ ...ok, email: 'b@b.com', password: '123' }), /8 caracteres/);
  assert.throws(() => auth.signUp({ ...ok, email: 'b@b.com', company: '' }), /agência/);
  assert.equal(listAccounts().length, n);
  assert.equal(auth.signUp({ ...ok, email: 'ana@outra.com' }).user.username, 'ana2');
});

test('criar conta: o admin pode fechar', () => {
  setGlobal('signupOpen', false);
  assert.throws(() => auth.signUp({ ...ok, email: 'c@c.com' }), /fechada/);
  setGlobal('signupOpen', true);
  assert.equal(auth.signupOpen(), true);
});
