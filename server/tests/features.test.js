import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SYNCH_DB = ':memory:';
process.env.SYNCH_WA_AUTH = mkdtempSync(join(tmpdir(), 'synch-wa-'));
const { db, gdb, setSetting, getSetting, listAccounts } = await import('../db.js');
const { withAccount, currentAccount } = await import('../tenant.js');
const auth = await import('../auth.js');
const { isOptOut, addDnc, isBlocked, phoneKey } = await import('../dnc.js');
const guard = await import('../guard.js');
const sched = await import('../schedule.js');
const { chooseVariant } = await import('../variants.js');
const { fillTemplate, createPostSaleTasks, dueFollowups } = await import('../cadence.js');
const { cadencePending } = await import('../cadence-config.js');
const { examplesFrom, trainFromOutcomes } = await import('../scoring.js');
const { buildApproach } = await import('../approach.js');
const { renderProposal, fallbackDraft } = await import('../proposal.js');
const { _onIncoming } = await import('../conversations.js');

const add = (o) => Number(db.prepare(`INSERT INTO businesses(name, phone, status, niche, cnpj) VALUES(?,?,?,?,?)`).run(o.name, o.phone ?? null, o.status || 'novo', o.niche || 'dentista', o.cnpj ?? null).lastInsertRowid);

test('senha: hash com sal, verificação e regras mínimas', () => {
  const h = auth.hashPassword('abc12345');
  assert.notEqual(h, auth.hashPassword('abc12345'));
  assert.ok(auth.verifyPassword('abc12345', h));
  assert.ok(!auth.verifyPassword('abc12346', h));
  assert.ok(auth.validatePassword('1234567'));
  assert.ok(auth.validatePassword('12345678'));
  assert.equal(auth.validatePassword('senha123'), null);
});

test('primeiro uso cria 3 contas, 1 admin e 3 vendedores; vendedor fica preso à própria conta', () => {
  const created = auth.seedIfEmpty({ accounts: 3 });
  assert.equal(created.length, 4);
  assert.equal(listAccounts().length, 3);
  assert.equal(auth.seedIfEmpty(), null); // não roda de novo
  const v2 = created.find((c) => c.username === 'vendedor2');
  const s = auth.login('vendedor2', v2.password);
  assert.ok(s);
  assert.equal(s.user.role, 'vendedor');
  assert.equal(s.user.mustChange, true);
  const acc2 = listAccounts()[1].id;
  assert.equal(s.accountId, acc2);
  // Mesmo que alguém mexa na sessão, o vendedor continua na conta dele.
  gdb.prepare('UPDATE sessions SET account_id = ? WHERE token = ?').run(listAccounts()[0].id, s.token);
  assert.equal(auth.sessionFor(s.token).accountId, acc2);
  assert.equal(auth.login('vendedor2', 'errada123'), null);
  // Admin troca de conta.
  const a = auth.login('admin', created[0].password);
  auth.switchAccount(a.token, listAccounts()[2].id);
  assert.equal(auth.sessionFor(a.token).accountId, listAccounts()[2].id);
  // Trocar a senha libera o uso e derruba nada.
  auth.changeOwnPassword(s.user.id, v2.password, 'novaSenha99');
  assert.equal(auth.sessionFor(s.token).user.mustChange, false);
});

test('contas separadas: leads de uma conta não aparecem na outra', () => {
  const [a1, a2] = listAccounts();
  withAccount(a1.id, () => add({ name: 'Só da conta 1', phone: '(11) 91111-1111' }));
  const n2 = withAccount(a2.id, () => db.prepare(`SELECT COUNT(*) n FROM businesses WHERE name = 'Só da conta 1'`).get().n);
  const n1 = withAccount(a1.id, () => db.prepare(`SELECT COUNT(*) n FROM businesses WHERE name = 'Só da conta 1'`).get().n);
  assert.equal(n1, 1);
  assert.equal(n2, 0);
  withAccount(a1.id, () => setSetting('company', 'Empresa Um'));
  assert.equal(withAccount(a2.id, () => getSetting('company', 'padrão')), 'padrão');
  // Chaves globais valem para todas.
  withAccount(a1.id, () => setSetting('googleKey', 'chave-global'));
  assert.equal(withAccount(a2.id, () => getSetting('googleKey')), 'chave-global');
  setSetting('googleKey', '');
});

test('não contatar: detecta pedido de parar, mas não confunde objeção', () => {
  assert.ok(isOptOut('Por favor não me mande mais mensagens'));
  assert.ok(isOptOut('para de mandar mensagem'));
  assert.ok(isOptOut('me tira da lista'));
  assert.ok(isOptOut('isso é spam, vou bloquear seu número'));
  assert.ok(isOptOut('NÃO QUERO RECEBER'));
  assert.ok(!isOptOut('agora não dá, me chama mês que vem'));
  assert.ok(!isOptOut('não tenho interesse no momento'));
  assert.ok(!isOptOut('quanto custa?'));
  assert.equal(phoneKey('+55 (31) 99876-5432'), phoneKey('3198765432'));
});

test('não contatar vale para todas as contas', () => {
  const [a1, a2] = listAccounts();
  const id1 = withAccount(a1.id, () => add({ name: 'Ótica Visão', phone: '(21) 98888-1234', status: 'contatado' }));
  const id2 = withAccount(a2.id, () => add({ name: 'Ótica Visão (outra conta)', phone: '21 8888-1234' }));
  withAccount(a1.id, () => addDnc({ phone: '21988881234', name: 'Ótica Visão', reason: 'teste', accountId: a1.id }));
  assert.ok(isBlocked({ phone: '(21) 98888-1234' }));
  const r1 = withAccount(a1.id, () => db.prepare('SELECT dnc, status FROM businesses WHERE id = ?').get(id1));
  const r2 = withAccount(a2.id, () => db.prepare('SELECT dnc, status FROM businesses WHERE id = ?').get(id2));
  assert.deepEqual([r1.dnc, r1.status], [1, 'descartado']);
  assert.deepEqual([r2.dnc, r2.status], [1, 'descartado']);
});

test('mensagem "não me mande mais" do cliente vira não contatar e perdido', async () => {
  const id = add({ name: 'Barbearia Navalha', phone: '(41) 99777-6655', status: 'contatado' });
  await _onIncoming({ id: 'X1', fromMe: false, jid: '5541997776655@s.whatsapp.net', pnJid: '5541997776655@s.whatsapp.net', text: 'Não me mande mais mensagens, obrigado' });
  const r = db.prepare('SELECT status, dnc, loss_reason, replied_at FROM businesses WHERE id = ?').get(id);
  assert.equal(r.status, 'perdido');
  assert.equal(r.dnc, 1);
  assert.equal(r.loss_reason, 'nao_contatar');
  assert.ok(isBlocked({ phone: '41997776655' }));
});

test('travas de envio: janela de horário, limite por hora e aquecimento', () => {
  const l = { ...guard.DEFAULT_LIMITS };
  assert.ok(guard.inWindow(new Date(2026, 11, 8, 10, 0), l)); // terça 10h
  assert.ok(!guard.inWindow(new Date(2026, 11, 8, 7, 0), l)); // cedo demais
  assert.ok(!guard.inWindow(new Date(2026, 11, 13, 10, 0), l)); // domingo
  const nx = guard.nextWindow(new Date(2026, 11, 12, 19, 0), l); // sábado 19h -> segunda 8:30
  assert.equal(nx.getDay(), 1);
  assert.equal(nx.getHours(), 8);
  assert.equal(guard.dailyFirstCap(l, new Date(Date.now() - 1 * 86_400_000).toISOString()) < l.firstPerDay, true);
  assert.equal(guard.dailyFirstCap(l, new Date(Date.now() - 30 * 86_400_000).toISOString()), l.firstPerDay);
  assert.equal(guard.dailyFirstCap(l, null), l.firstPerDay);
  // Limite por hora (dentro da janela).
  const tue10 = new Date(); tue10.setHours(10, 0, 0, 0);
  while (!guard.inWindow(tue10, l)) tue10.setDate(tue10.getDate() + 1);
  setSetting('sendLimits', { ...l, minGapSec: 10, weekdays: [0, 1, 2, 3, 4, 5, 6], start: '00:00', end: '23:59' });
  for (let i = 0; i < l.firstPerHour; i++) db.prepare(`INSERT INTO send_log(kind, at) VALUES('first', datetime('now', '-5 minutes'))`).run();
  const g = guard.checkSend('first');
  assert.equal(g.ok, false);
  assert.match(g.reason, /por hora/);
  assert.equal(guard.checkSend('followup').ok, true);
  db.prepare('DELETE FROM send_log').run();
  setSetting('sendLimits', null);
});

test('agenda: horários livres respeitam expediente, almoço, antecedência e reuniões marcadas', () => {
  const cfg = { ...sched.DEFAULT_AGENDA };
  const mon = new Date(2026, 11, 7, 8, 0); // segunda 8h
  const slots = sched.freeSlots(mon, cfg, []);
  assert.ok(slots.length > 10);
  assert.ok(!slots.some((s) => s.startsWith('2026-12-07T09:')), 'antecedência mínima de 3 h');
  assert.ok(slots.includes('2026-12-07T11:00'));
  assert.ok(!slots.some((s) => s.endsWith('T12:00') || s.endsWith('T13:00')), 'almoço');
  assert.ok(!slots.some((s) => s.startsWith('2026-12-12') || s.startsWith('2026-12-13')), 'fim de semana');
  const busy = sched.freeSlots(mon, cfg, [{ starts_at: '2026-12-07T11:00', duration_min: 20 }]);
  assert.ok(!busy.includes('2026-12-07T11:00'));
  const offer = sched.pickOffer(slots);
  assert.ok(offer.length >= 2 && offer.length <= 4);
  assert.match(sched.humanSlot('2026-12-08T10:00', mon), /amanhã \(08\/12\) às 10:00/);
});

test('agenda: marcar reunião muda o status, bloqueia o horário e entra no .ics', () => {
  const id = add({ name: 'Clínica Sorriso', phone: '(11) 97777-0000', status: 'respondeu' });
  const when = sched.offerSlots()[0];
  assert.ok(when, 'tem horário livre');
  sched.bookMeeting(id, when, { who: 'IA' });
  assert.equal(db.prepare('SELECT status FROM businesses WHERE id = ?').get(id).status, 'reuniao');
  assert.throws(() => sched.bookMeeting(add({ name: 'Outra' }), when), /ocupado/);
  const ics = sched.icsFeed('Synch');
  assert.match(ics, /BEGIN:VEVENT/);
  assert.match(ics, /Clínica Sorriso/);
});

test('teste A/B: a variante que mais responde é escolhida mais vezes, sem abandonar as outras', () => {
  const stats = [
    { id: 'A', sent: 100, replied: 10 },
    { id: 'B', sent: 100, replied: 35 },
    { id: 'D', sent: 0, replied: 0 },
  ];
  const picks = { A: 0, B: 0, D: 0 };
  for (let i = 0; i < 2000; i++) picks[chooseVariant({ canRaiox: false, stats })]++;
  assert.equal(picks.D, 0, 'sem Raio-X, D não entra');
  assert.ok(picks.B > picks.A * 5, JSON.stringify(picks));
  const withD = { A: 0, B: 0, D: 0 };
  for (let i = 0; i < 2000; i++) withD[chooseVariant({ canRaiox: true, stats })]++;
  assert.ok(withD.D > 0, 'variante nova ainda é testada');
});

test('abordagem: variantes A e B, sem prévia de site', () => {
  const b = { name: 'Pet Amigo', niche: 'petshop', phone: '(19) 99111-2222', sources: ['rfb'], audit: { kind: 'none' } };
  const a = buildApproach(b, { seller: 'Ana', company: 'Synch', variant: 'C' });
  assert.equal(a.variant, 'A', 'C não existe mais e cai para A');
  assert.equal(a.alternatives.length, 2);
  assert.ok(!/prévia/i.test(a.whatsappText));
});

test('cadência: modelo preenchido, pendência e vencimento', () => {
  const txt = fillTemplate('Oi, {nome}! {solucao}', { name: 'Odonto Vida', niche: 'dentista' });
  assert.match(txt, /^Oi, Odonto Vida! para clínicas odontológicas/);
  assert.ok(cadencePending({ cadence_step: 0, cadence_off: 0, replied_at: null }, { enabled: true, steps: [{}, {}] }));
  assert.ok(!cadencePending({ cadence_step: 2, cadence_off: 0, replied_at: null }, { enabled: true, steps: [{}, {}] }));
  assert.ok(!cadencePending({ cadence_step: 0, cadence_off: 0, replied_at: 'x' }, { enabled: true, steps: [{}] }));
  const id = add({ name: 'Academia Força', phone: '(11) 95555-4444', status: 'contatado' });
  db.prepare(`UPDATE businesses SET wa_jid = '5511955554444@s.whatsapp.net', first_contact_at = datetime('now','-3 days'), score = 80 WHERE id = ?`).run(id);
  db.prepare(`INSERT INTO messages(business_id, direction, author, text, at) VALUES(?, 'out', 'Ana', 'oi', datetime('now','-3 days'))`).run(id);
  const due = dueFollowups({ enabled: true, steps: [{ days: 2, text: 'x' }] });
  assert.ok(due.some((d) => d.id === id));
  assert.equal(dueFollowups({ enabled: true, steps: [{ days: 5, text: 'x' }] }).some((d) => d.id === id), false);
});

test('pós-venda: ganho cria 3 tarefas uma única vez', () => {
  const id = add({ name: 'Ganho SA' });
  assert.equal(createPostSaleTasks(id), 3);
  assert.equal(createPostSaleTasks(id), 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks WHERE business_id = ?').get(id).n, 3);
});

test('modelo aprende também com reunião/proposta e com quem nunca respondeu', () => {
  const f = (o) => JSON.stringify({ p_none: 1, ...o });
  const old = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
  const rows = [
    { features: f({ tier_A: 1 }), status: 'ganho' },
    { features: f({ tier_A: 1 }), status: 'reuniao' },
    { features: f({ tier_A: 1 }), status: 'proposta' },
    { features: f({ tier_C: 1 }), status: 'perdido', loss_reason: 'preco' },
    { features: f({ tier_C: 1 }), status: 'perdido', loss_reason: 'nao_contatar' }, // não conta
    { features: f({ tier_C: 1 }), status: 'contatado', first_contact_at: old },
    { features: f({ tier_C: 1 }), status: 'contatado', first_contact_at: old },
    { features: f({ tier_C: 1 }), status: 'contatado', first_contact_at: old },
    { features: f({ tier_C: 1 }), status: 'contatado', first_contact_at: old },
    { features: f({ tier_C: 1 }), status: 'perdido', loss_reason: 'sem_necessidade' },
    { features: f({ tier_A: 1 }), status: 'ganho' },
  ];
  const ex = examplesFrom(rows);
  assert.equal(ex.length, 10);
  assert.equal(ex.filter((e) => e.weight === 0.5).length, 2);
  const r = trainFromOutcomes(rows);
  assert.equal(r.trained, true);
  setSetting('model', null);
});

test('proposta: HTML com os dados do lead', () => {
  const p = renderProposal({ name: 'Clínica X', niche: 'clinica' }, fallbackDraft({ name: 'Clínica X', niche: 'clinica' }), { company: 'Synch' });
  assert.match(p, /Proposta comercial/);
  assert.match(p, /a definir na reunião/);
});

test('contexto de conta: sem conta ativa, o banco recusa em vez de misturar dados', async () => {
  const { setFallbackAccount } = await import('../tenant.js');
  setFallbackAccount(null);
  assert.equal(currentAccount(), null);
  assert.throws(() => db.prepare('SELECT 1').get(), /Nenhuma conta ativa/);
  setFallbackAccount(1);
});

test('white label: endereço por conta, marca, contraste automático e logo seguro', async () => {
  const { brandFor, brandBySlug, updateBrand, setLogo, logoOf, setSlug, ensureSlugs, contrast } = await import('../brand.js');
  ensureSlugs();
  const [a1, a2] = listAccounts();
  assert.ok(a1.slug && a2.slug && a1.slug !== a2.slug);
  // escuro padrão: ação branca com texto preto
  assert.equal(brandFor(a1.id).accent, '#4fb7be', 'cor de fábrica: azul-petróleo');
  assert.equal(brandFor(a1.id).onAccent, '#000000');
  // cliente com marca clara e cor azul-escura: texto da ação vira branco
  const b = updateBrand(a2.id, { theme: 'claro', accent: '#1a3cff', font: 'Manrope', radius: 'arredondado' });
  assert.equal(b.theme, 'claro');
  assert.equal(b.onAccent, '#ffffff');
  assert.match(b.fontCss, /Manrope/);
  assert.throws(() => updateBrand(a2.id, { accent: 'azul' }), /Cor inválida/);
  assert.throws(() => updateBrand(a2.id, { theme: 'neon' }), /Tema/);
  assert.ok(contrast('#ffffff', '#000000') > 20);
  // marca de uma conta não vaza para a outra
  assert.equal(brandFor(a1.id).theme, 'escuro');
  // endereço
  setSlug(a2.id, 'clinica-bela');
  assert.equal(brandBySlug('clinica-bela').accountId, a2.id);
  assert.throws(() => setSlug(a1.id, 'clinica-bela'), /outra conta/);
  assert.throws(() => setSlug(a1.id, 'A B'), /Endereço/);
  // logo: PNG aceito, SVG com script recusado, tamanho limitado
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
  assert.match(setLogo(a2.id, png).logoUrl, /^\/brand\/\d+\/logo\?v=\d+$/);
  assert.equal(logoOf(a2.id).mime, 'image/png');
  const evil = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  assert.throws(() => setLogo(a2.id, evil), /código embutido/);
  assert.throws(() => setLogo(a2.id, 'data:image/png;base64,' + Buffer.alloc(500 * 1024).toString('base64')), /400 KB/);
  assert.throws(() => setLogo(a2.id, 'data:text/html;base64,PGgxPg=='), /PNG, JPG/);
  assert.equal(setLogo(a2.id, null).logoUrl, null);
});
