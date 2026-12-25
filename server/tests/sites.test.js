// Modelos de site: todos renderizam, com e sem fotos, sem inventar dados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SYNCH_DB = ':memory:';
const { TEMPLATES, templatesFor, siteData, renderSite } = await import('../sites.js');

const row = { id: 1, name: 'Bernardo Hamburgueria', niche: 'lanchonete', phone: '(71) 99876-5432', neighborhood: 'Pituba', city: 'Salvador', address: 'Rua A, 10 - Pituba', rating: 4.7, reviews: 312, instagram: '@bernardoburger' };

test('modelos indicados seguem o segmento', () => {
  const t = templatesFor('lanchonete');
  assert.equal(t.group, 'food');
  assert.equal(t.recommended[0], 'cardapio', 'cardápio digital primeiro para alimentação');
  assert.ok(t.recommended.includes('classico') && t.recommended.includes('impacto') && !t.recommended.includes('agenda'));
  assert.ok(templatesFor('barbearia').recommended.includes('agenda'));
  assert.ok(!t.recommended.includes('corporativo'));
  assert.equal(t.all.length, TEMPLATES.length);
  assert.ok(templatesFor('advocacia').recommended.includes('corporativo'));
});

test('todos os modelos renderizam com os dados reais da empresa', () => {
  for (const photos of [{ own: [], pools: {} }, { own: [{ google: 'places/x/photos/y', own: true, credit: 'Dono' }], pools: { burger: [{ url: 'https://x.test/a.jpg', credit: 'Foto por A (CC0)' }, { url: 'https://x.test/b.jpg', credit: 'B' }] } }]) {
    const d = siteData(row, { photos, photoBase: '/s/tok' });
    assert.match(d.waUrl, /^https:\/\/wa\.me\/5571998765432\?text=/);
    for (const t of TEMPLATES) {
      const html = renderSite(t.id, d, { preview: true, agency: 'Elite', agencyPhone: '5571911112222' });
      assert.ok(html.startsWith('<!DOCTYPE html>'), t.id);
      assert.ok(html.includes('Bernardo Hamburgueria'), t.id);
      assert.ok(html.includes('noindex'), t.id);
      assert.ok(html.includes('Quero este site'), t.id);
      assert.ok(!/R\$\s?\d/.test(html), `${t.id} não pode inventar preço`);
      if (photos.own.length) assert.ok(html.includes('/s/tok/foto/0'), `${t.id} usa a foto da empresa`);
    }
  }
});

test('fixo vira botão de ligar; cor escolhida entra no tema; texto escapado', () => {
  const d = siteData({ ...row, name: 'Ótica <Visão>', niche: 'otica', phone: '(71) 3241-5566' }, { accent: '#123abc' });
  assert.equal(d.waUrl, null);
  assert.match(d.telUrl, /^tel:\+557132415566/);
  assert.equal(d.pal[2], '#123abc');
  const html = renderSite('editorial', d);
  assert.ok(html.includes('Ótica &lt;Visão&gt;') && !html.includes('<Visão>'));
  assert.ok(html.includes('Ligar (71) 3241-5566'));
  assert.ok(!html.includes('Quero este site'), 'sem a faixa fora da prévia');
});

test('fotos prontas para todos os segmentos, sem buscar nada na internet', async () => {
  const { photosFor, photoQueries, asThumb } = await import('../sites.js');
  const { NICHES } = await import('../niches.js');
  const real = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('a prévia não pode ir à internet'); };
  try {
    for (const n of NICHES) {
      const p = await photosFor({ id: 1, niche: n.id });
      const faltando = photoQueries(n.id).filter((q) => !p.pools[q].length);
      assert.deepEqual(faltando, [], `${n.id} sem foto`);
      const html = asThumb(renderSite(templatesFor(n.id).recommended[0], siteData({ ...row, niche: n.id }, { photos: p }), {}));
      assert.ok(html.includes('images.pexels.com') && !html.includes('w=1600') && !html.includes('<iframe'), n.id);
    }
  } finally { globalThis.fetch = real; }
});
