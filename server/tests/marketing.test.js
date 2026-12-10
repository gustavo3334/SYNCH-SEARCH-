import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.SYNCH_DB = ':memory:';
process.env.SYNCH_WA_AUTH = mkdtempSync(join(tmpdir(), 'synch-wa-'));
const { db, setSetting, listAccounts } = await import('../db.js');
const { withAccount } = await import('../tenant.js');
const { detectTracking } = await import('../tracking.js');
const m = await import('../marketing.js');
const { buildApproach } = await import('../approach.js');
const { marketingHook, casesFor, cleanCases } = await import('../agency.js');
const { extractFeatures } = await import('../scoring.js');
const reports = await import('../reports.js');
const { chooseVariant } = await import('../variants.js');

const auth = await import('../auth.js');
if (!listAccounts().length) auth.seedIfEmpty({ accounts: 1 });
const acc = listAccounts()[0].id;
const inAcc = (fn) => withAccount(acc, fn);

test('rastreamento: reconhece Pixel do Meta, GA4, GTM e Google Ads no HTML', () => {
  const html = `<script src="https://connect.facebook.net/en_US/fbevents.js"></script><script>fbq('init','123')</script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"></script><script>gtag('config','AW-99887766')</script>`;
  const t = detectTracking(html);
  assert.ok(t.metaPixel && t.ga4 && t.googleAds && t.analytics && t.any);
  assert.equal(detectTracking('<html><body>oi</body></html>').any, false);
  assert.ok(detectTracking("<script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-AB12CD');</script>").gtm);
});

test('Perfil do Google: completude, itens faltando e avaliações negativas recentes', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  const d = m.summarizeDetails({
    rating: 4.1, userRatingCount: 12, photos: [1, 2, 3], websiteUri: 'https://x.com.br', nationalPhoneNumber: '(11) 3333-4444',
    reviews: [{ rating: 1, text: { text: 'Péssimo' }, publishTime: '2026-11-20T10:00:00Z' }, { rating: 2, publishTime: '2025-01-01T00:00:00Z' }, { rating: 5, publishTime: '2026-11-25T00:00:00Z' }],
  }, now);
  assert.equal(d.recentNegative.length, 1, 'só a negativa dos últimos 90 dias');
  assert.ok(d.missing.includes('10 ou mais fotos') && d.missing.includes('horário de funcionamento'));
  assert.ok(d.completeness > 0.3 && d.completeness < 0.6);
});

test('posição no Maps: acha o lead por telefone e lista os 3 concorrentes à frente', () => {
  const places = [
    { id: 'a', displayName: { text: 'Sorriso Total' }, rating: 4.9, userRatingCount: 410, websiteUri: 'https://a' },
    { id: 'b', displayName: { text: 'OdontoMais' }, rating: 4.7, userRatingCount: 220 },
    { id: 'c', displayName: { text: 'Clínica Dente Feliz' }, rating: 4.8, userRatingCount: 180 },
    { id: 'd', displayName: { text: 'Dr. Paulo Odontologia' }, rating: 4.6, userRatingCount: 35, nationalPhoneNumber: '(71) 99876-5432' },
  ];
  const r = m.rankFromResults({ name: 'Paulo Odonto', phone: '71998765432' }, places, 'dentista em Barra, Salvador');
  assert.equal(r.position, 4);
  assert.deepEqual(r.top.map((c) => c.name), ['Sorriso Total', 'OdontoMais', 'Clínica Dente Feliz']);
  assert.equal(r.avgReviewsTop, 270);
  const none = m.rankFromResults({ name: 'Outra Clínica Qualquer', phone: '1133334444' }, places, 'q');
  assert.equal(none.position, null);
  assert.equal(none.ahead, 4);
  assert.equal(m.rankQuery({ niche: 'dentista', neighborhood: 'Barra', city: 'Salvador' }), 'dentista em Barra, Salvador');
});

const row = (o = {}) => ({
  name: 'Dr. Paulo Odontologia', niche: 'dentista', neighborhood: 'Barra', city: 'Salvador', phone: '71998765432', rating: 4.6, reviews: 35,
  website: 'https://paulo.com.br', sources: JSON.stringify(['google']),
  audit: JSON.stringify({ kind: 'ok', tracking: { any: false } }),
  maps_rank: JSON.stringify({ query: 'dentista em Barra, Salvador', position: 6, total: 20, top: [{ name: 'Sorriso Total', reviews: 410, rating: 4.9, hasWebsite: true }], avgReviewsTop: 300 }),
  gbp: JSON.stringify({ rating: 4.6, reviews: 35, completeness: 0.5, missing: ['10 ou mais fotos', 'descrição da empresa', 'horário de funcionamento'], recentNegative: [{ rating: 1 }] }),
  ...o,
});

test('nota de presença: partes medidas, nível e as 3 maiores oportunidades', () => {
  const p = m.presence(row());
  assert.ok(p.score > 0 && p.score < 70, `nota ${p.score}`);
  assert.deepEqual(p.parts.map((x) => x.key), ['site', 'tracking', 'instagram', 'gbp', 'reputation', 'maps']);
  assert.equal(p.opportunities.length, 3);
  assert.equal(p.opportunities[0].title, 'Aparecer no topo do Google Maps');
  assert.match(p.opportunities[0].text, /5 concorrentes antes/);
  // Sem nada medido além do site: só a parte do site pesa.
  const bare = m.presence({ name: 'X', website: null, sources: '[]' });
  assert.equal(bare.parts.length, 1);
  assert.equal(bare.score, 0);
});

test('sinais de marketing entram na nota do lead (só quando medidos)', () => {
  const f = extractFeatures({ ...row(), audit: { kind: 'ok', tracking: { any: false } }, sources: ['google'] });
  assert.equal(f.m_no_tracking, 1);
  assert.equal(f.m_maps_low, 1);
  assert.equal(f.m_gbp_incomplete, 1);
  assert.equal(f.m_bad_reviews, 1);
  const g = extractFeatures({ name: 'Y', niche: 'dentista', audit: { kind: 'ok' }, sources: ['google'] });
  assert.equal(g.m_no_tracking + g.m_maps_low + g.m_gbp_incomplete + g.m_bad_reviews, 0);
});

test('modo agência: abordagem usa o fato medido, roteiro e objeções de marketing, e o Raio-X vira variante D', () => {
  const b = { ...row(), audit: { kind: 'ok', tracking: { any: false } } };
  const ag = buildApproach(b, { seller: 'Ana', company: 'Agência Luz', mode: 'agencia', variant: 'D', raioxUrl: 'https://x/r/abc' });
  assert.equal(ag.variant, 'D');
  assert.match(ag.whatsappText, /Raio-X gratuito/);
  assert.match(ag.whatsappText, /6º no Maps/);
  assert.ok(ag.alternatives.some((a) => a.id === 'A' && /agência de marketing digital/.test(a.text)));
  assert.ok(ag.call.some((c) => /diagnóstico gratuito/.test(c.text)));
  assert.ok(ag.objections.some((o) => /Já tentei anúncio/.test(o.q)));
  const tech = buildApproach(b, { seller: 'Ana', company: 'Synch', mode: 'tecnologia' });
  assert.match(tech.whatsappText, /empresa de tecnologia/);
  assert.ok(!tech.alternatives.some((a) => a.id === 'D'));
  assert.match(marketingHook({ maps_rank: { query: 'q', position: null, total: 20 } }), /não aparecem entre os 20/);
  const stats = ['A', 'B', 'D'].map((id) => ({ id, sent: 0, replied: 0 }));
  for (let i = 0; i < 30; i += 1) assert.notEqual(chooseVariant({ canRaiox: false, stats }), 'D');
});

test('cases: limpa a entrada e prioriza o mesmo segmento, depois o grupo, depois os gerais', () => inAcc(() => {
  setSetting('cases', cleanCases([
    { niche: 'clinica', title: 'Clínica Vida', result: '+40% agendamentos em 3 meses' },
    { niche: '', title: 'Geral', result: 'resultado geral' },
    { niche: 'dentista', title: 'Odonto Sul', result: '1º no Maps em 60 dias' },
    { niche: 'pizzaria', title: 'Pizza', result: 'x' },
    { title: '', result: 'sem título' },
  ]));
  assert.deepEqual(casesFor('dentista').map((c) => c.title), ['Odonto Sul', 'Clínica Vida', 'Geral']);
}));

test('relatório mensal: compara fotos, alerta quando o cliente piora e gera as páginas com a marca', async () => {
  await inAcc(async () => {
    const id = Number(db.prepare(`INSERT INTO businesses(name, niche, status, sources, audit, maps_rank, gbp, rating, reviews) VALUES(?,?,?,?,?,?,?,?,?)`)
      .run('Cliente Bom', 'dentista', 'ganho', '["google"]', JSON.stringify({ kind: 'ok', tracking: { any: true, analytics: true, metaPixel: true } }),
        JSON.stringify({ query: 'q', position: 2, total: 20, top: [] }), JSON.stringify({ rating: 4.8, reviews: 100, completeness: 1, missing: [], recentNegative: [] }), 4.8, 100).lastInsertRowid);
    const first = await reports.takeSnapshot(id, { refresh: false });
    assert.equal(first.worse.length, 0);
    db.prepare('UPDATE businesses SET maps_rank = ?, gbp = ? WHERE id = ?').run(JSON.stringify({ query: 'q', position: 6, total: 20, top: [] }),
      JSON.stringify({ rating: 4.5, reviews: 104, completeness: 1, missing: [], recentNegative: [{ rating: 1 }] }), id);
    const second = await reports.takeSnapshot(id, { refresh: false });
    assert.ok(second.worse.some((w) => /Caiu para 6º/.test(w)));
    assert.ok(second.worse.some((w) => /Nota no Google caiu/.test(w)));
    assert.ok(second.better.some((w) => /4 avaliações novas/.test(w)));
    const alert = db.prepare(`SELECT * FROM alerts WHERE kind = 'cliente_piorou' AND business_id = ?`).get(id);
    assert.ok(alert, 'alerta de cliente piorou');
    const r = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
    const brand = { name: 'Agência Luz', platform: 'Synch', accent: '#2457ff', logoUrl: null, fontCss: null };
    const html = reports.renderReport(r, m.snapshotsFor(id), { brand });
    assert.match(html, /Relatório mensal: Cliente Bom/);
    assert.match(html, /by Synch/);
    assert.match(html, /Pede atenção/);
    const rx = reports.renderRaiox({ ...row(), name: 'Dr. <Paulo>' }, { brand, salesPhone: '5571999990000' });
    assert.match(rx, /Raio-X digital: Dr\. &lt;Paulo&gt;/);
    assert.match(rx, /Quem aparece antes no Google Maps/);
    assert.match(rx, /wa\.me\/5571999990000/);
    assert.match(reports.linkFor('raiox', id).path, /^\/r\/[\w-]+$/);
  });
});

test('tráfego pago: página de conversão, Instagram e verba para anúncio', () => {
  const html = '<a href="https://instagram.com/clinicavida/">IG</a><a href="tel:7133334444">Ligar</a>';
  const t = detectTracking(html);
  assert.equal(t.instagramHandle, 'clinicavida');
  const r = row({ audit: JSON.stringify({ kind: 'ok', hasWhats: false, hasForm: false, hasTel: true, tracking: { ...t, any: false } }) });
  const p = m.presence(r);
  const conv = p.parts.find((x) => x.key === 'conversion');
  assert.equal(conv.points, 3);
  assert.match(conv.detail, /telefone clicável/);
  assert.equal(p.parts.find((x) => x.key === 'instagram').points, 10);
  assert.ok(p.opportunities.some((o) => o.title === 'Transformar visita em contato'));
  const f = extractFeatures({ ...r, audit: JSON.parse(r.audit), sources: ['google'], reviews: 120, opened_at: '2015-03-01' });
  assert.equal(f.m_no_conversion, 1);
  assert.equal(f.m_budget, 1, 'dentista (ticket alto) com 120 avaliações');
  const small = extractFeatures({ name: 'Lanche do Zé', niche: 'lanchonete', mei: true, opened_at: '2026-06-01', sources: ['rfb'] });
  assert.equal(small.m_budget, 0);
  assert.equal(small.m_low_budget, 1);
  assert.match(marketingHook({ audit: { kind: 'ok', hasWhats: false, hasForm: false } }), /botão de WhatsApp nem formulário/);
});

test('filtro de telefone: padrão só com número; celular; todos', async () => {
  const { phoneFilter } = await import('../jobs.js');
  const { classifyPhone } = await import('../scoring.js');
  await inAcc(async () => {
    assert.equal(phoneFilter(), 'telefone', 'padrão: celular (WhatsApp) e fixo (ligação)');
    const { phoneFilterSql, phoneKindSql } = await import('../jobs.js');
    setSetting('phoneFilter', 'celular');
    const ids = ['(71) 99876-5432', '+55 71 98888-7777', '(71) 3333-4444', '', null, '0800 123 4567'].map((ph) => Number(db.prepare('INSERT INTO businesses(name, phone) VALUES(?, ?)').run(`Tel ${ph}`, ph).lastInsertRowid));
    const ok = db.prepare(`SELECT phone FROM businesses b WHERE id IN (${ids.join(',')}) AND ${phoneFilterSql('b')}`).all().map((r) => r.phone);
    assert.deepEqual(ok, ['(71) 99876-5432', '+55 71 98888-7777']);
    setSetting('phoneFilter', 'telefone');
    const ok2 = db.prepare(`SELECT phone FROM businesses b WHERE id IN (${ids.join(',')}) AND ${phoneFilterSql('b')}`).all().map((r) => r.phone);
    assert.deepEqual(ok2, ['(71) 99876-5432', '+55 71 98888-7777', '(71) 3333-4444'], '0800 e sem número ficam de fora');
    const fixo = db.prepare(`SELECT phone FROM businesses b WHERE id IN (${ids.join(',')}) AND ${phoneKindSql('landline', 'b')}`).all().map((r) => r.phone);
    assert.deepEqual(fixo, ['(71) 3333-4444']);
    setSetting('phoneFilter', 'xyz'); assert.equal(phoneFilter(), 'telefone');
    setSetting('phoneFilter', 'celular');
  });
  assert.equal(classifyPhone('').kind, 'none');
  assert.equal(classifyPhone('(71) 3333-4444').kind, 'landline');
  assert.equal(classifyPhone('(71) 99876-5432').kind, 'mobile');
});

test('trocar o nome da pessoa leva junto os leads, o histórico e a capacidade', async () => {
  const users = auth.listUsers ? auth.listUsers() : null;
  const { gdb } = await import('../db.js');
  const v = gdb.prepare(`SELECT * FROM users WHERE role = 'vendedor' ORDER BY id LIMIT 1`).get();
  await withAccount(v.account_id, () => {
    db.prepare('INSERT OR IGNORE INTO sellers(name, capacity) VALUES(?, 40)').run(v.name);
    const id = Number(db.prepare('INSERT INTO businesses(name, owner) VALUES(?, ?)').run('Lead do vendedor', v.name).lastInsertRowid);
    db.prepare('INSERT INTO events(business_id, who, type) VALUES(?, ?, ?)').run(id, v.name, 'nota');
    auth.updateUser(v.id, { name: '  Gustavo   Mendes ' });
    assert.equal(gdb.prepare('SELECT name FROM users WHERE id = ?').get(v.id).name, 'Gustavo Mendes');
    assert.equal(db.prepare('SELECT owner FROM businesses WHERE id = ?').get(id).owner, 'Gustavo Mendes');
    assert.equal(db.prepare('SELECT who FROM events WHERE business_id = ?').get(id).who, 'Gustavo Mendes');
    assert.equal(db.prepare('SELECT capacity FROM sellers WHERE name = ?').get('Gustavo Mendes').capacity, 40);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sellers WHERE name = ?').get(v.name).n, 0);
  });
});

test('busca automática: cria, roda quando vence, conta as empresas novas e avisa', async () => {
  const autos = await import('../autosearch.js');
  await inAcc(async () => {
    const id = autos.createAutoSearch({ city: 'Salvador, BA', niches: ['dentista'], radiusKm: 3, everyDays: 7 });
    let list = autos.listAutoSearches();
    assert.equal(list.find((a) => a.id === id).label, 'Dentistas em Salvador, BA');
    // simula uma rodada que terminou e trouxe 2 empresas novas
    const sid = Number(db.prepare(`INSERT INTO searches(city, niches, radius_km, status, created_at) VALUES('Salvador, BA','["dentista"]',3,'done', datetime('now','-1 minutes'))`).run().lastInsertRowid);
    for (const n of ['Nova 1', 'Nova 2']) {
      const b = Number(db.prepare('INSERT INTO businesses(name, phone) VALUES(?, ?)').run(n, '71999990000').lastInsertRowid);
      db.prepare('INSERT INTO search_results(search_id, business_id) VALUES(?, ?)').run(sid, b);
    }
    db.prepare(`UPDATE auto_searches SET last_run_at = datetime('now'), last_search_id = ?, counted = 0 WHERE id = ?`).run(sid, id);
    assert.equal(autos.collectAutoResults(), 1);
    list = autos.listAutoSearches();
    assert.equal(list.find((a) => a.id === id).lastNew, 2);
    assert.ok(db.prepare(`SELECT 1 FROM alerts WHERE dedupe_key = ?`).get(`auto:${id}:${sid}`));
    // acabou de rodar: não vence de novo; fora do horário: não roda
    assert.equal(autos.runDueAutoSearches(new Date('2026-12-10T12:00:00')), null);
    assert.equal(autos.runDueAutoSearches(new Date('2026-12-10T23:30:00')), null);
    autos.updateAutoSearch(id, { active: false });
    assert.equal(autos.listAutoSearches().find((a) => a.id === id).active, false);
    autos.deleteAutoSearch(id);
    assert.ok(!autos.listAutoSearches().some((a) => a.id === id));
    assert.throws(() => autos.createAutoSearch({ city: 'Recife', niches: [] }), /segmento/);
  });
});

test('busca por estado e pelo Brasil inteiro na base CNPJ, pulando quem já está no sistema', async () => {
  const { gdb, setGlobal } = await import('../db.js');
  const rfb = await import('../sources/rfb.js');
  const jobs = await import('../jobs.js');
  gdb.prepare(`INSERT OR IGNORE INTO rfb_municipio(cod, nome, norm) VALUES('3849','SALVADOR','SALVADOR'),('7107','SAO PAULO','SAO PAULO')`).run();
  const ins = gdb.prepare(`INSERT OR IGNORE INTO rfb_estab(cnpj, basico, fantasia, niche, uf, mun_cod, tel1, inicio) VALUES(?,?,?,?,?,?,?,?)`);
  ins.run('11111111000101', '11111111', 'CLINICA BAHIA UM', 'dentista', 'BA', '3849', '71999990001', '20180101');
  ins.run('22222222000102', '22222222', 'CLINICA BAHIA DOIS', 'dentista', 'BA', '3849', '7133330002', '20190101');
  ins.run('33333333000103', '33333333', 'CLINICA PAULISTA', 'dentista', 'SP', '7107', '11988880003', '20170101');
  ins.run('44444444000104', '44444444', 'PIZZARIA SP', 'pizzaria', 'SP', '7107', '11977770004', '20170101');
  setGlobal('rfbMeta', { ufs: ['BA', 'SP'], importedAt: new Date().toISOString() });
  const ba = rfb.rfbRegionCandidates({ ufs: ['BA'], niches: ['dentista'], mobileOnly: true });
  assert.deepEqual(ba.candidates.map((c) => c.name), ['Clinica Bahia Um']);
  assert.equal(ba.candidates[0].city, 'Salvador, BA');
  const br = rfb.rfbRegionCandidates({ niches: ['dentista'], mobileOnly: true });
  assert.equal(br.candidates.length, 2);
  const skip = rfb.rfbRegionCandidates({ niches: ['dentista'], mobileOnly: true, exclude: new Set(['11111111000101']) });
  assert.deepEqual(skip.candidates.map((c) => c.cnpj), ['33333333000103']);
  await inAcc(async () => {
    setSetting('phoneFilter', 'celular');
    assert.throws(() => jobs.startSearch({ niches: ['dentista'], radiusKm: 5, scope: 'estado', uf: 'XX' }), /estado/);
    const id = jobs.startSearch({ niches: ['dentista'], radiusKm: 5, scope: 'brasil' });
    for (let i = 0; i < 50 && db.prepare('SELECT status FROM searches WHERE id = ?').get(id).status === 'running'; i++) await new Promise((r) => setTimeout(r, 100));
    const s = db.prepare('SELECT * FROM searches WHERE id = ?').get(id);
    assert.equal(s.status, 'done', s.error || '');
    assert.equal(s.city, 'Brasil inteiro');
    assert.equal(s.scope, 'brasil');
    assert.equal(s.found, 2);
    // segunda rodada: as duas já estão no sistema, então não traz de novo
    const id2 = jobs.startSearch({ niches: ['dentista'], radiusKm: 5, scope: 'brasil' });
    for (let i = 0; i < 50 && db.prepare('SELECT status FROM searches WHERE id = ?').get(id2).status === 'running'; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(db.prepare('SELECT found FROM searches WHERE id = ?').get(id2).found, 0);
  });
});

test('nuvem: empacota e desempacota a pasta da conta (sessão do WhatsApp) sem perder arquivos', async () => {
  const { packDir, unpackDir, cloudEnabled } = await import('../cloud.js');
  const { mkdtempSync, mkdirSync: mk, writeFileSync: wf, readFileSync: rf } = await import('node:fs');
  const a = mkdtempSync(join(tmpdir(), 'pack-a-'));
  mk(join(a, 'wa-auth'), { recursive: true });
  wf(join(a, 'wa-auth', 'creds.json'), '{"me":"5571"}');
  wf(join(a, 'logo.bin'), Buffer.from([0, 1, 2, 255]));
  const b = mkdtempSync(join(tmpdir(), 'pack-b-'));
  assert.equal(unpackDir(packDir(a), b), 2);
  assert.equal(rf(join(b, 'wa-auth', 'creds.json'), 'utf8'), '{"me":"5571"}');
  assert.deepEqual([...rf(join(b, 'logo.bin'))], [0, 1, 2, 255]);
  assert.equal(unpackDir(Buffer.from(JSON.stringify({ '../fora.txt': 'eA==' })), b), 1);
  assert.equal(cloudEnabled(), false, 'sem variáveis, a nuvem fica desligada');
});
