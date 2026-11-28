// Nichos: o mesmo sistema para salão, unhas, estética, tatuagem e banho e tosa; barbearia continua o padrão.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, shopRow, firstIds } from './helpers.ts';
import { NICHE } from '../src/domain/niches.ts';

const signup = (E: any, o: Record<string, string>) => E.req('/criar-conta', { form: { name: 'Dona ' + o.slug, email: `${o.slug}@teste.com.br`, password: 'senha-forte-123', shopName: 'Casa ' + o.slug, ...o } });
/** Nenhuma palavra de barbearia visível (o valor interno do papel, "barber", não aparece para ninguém). */
const noBarber = (t: string) => assert.doesNotMatch(t.replace(/value="barber"/g, '').replace(/<select[^>]*name="niche"[\s\S]*?<\/select>/, ''), /barbe/i);
const sid = (r: any) => r.cookies.find((c: string) => c.startsWith('sid='))!.split(';')[0];

describe('nichos', () => {
  let E: Awaited<ReturnType<typeof env>>;
  before(async () => { E = await env(); });
  after(() => E.db.close());

  test('cadastro sem nicho continua barbearia, com os serviços de sempre', async () => {
    const A = await E.signupShop('nbarba');
    const shop = await shopRow(E.db, 'nbarba');
    assert.equal(shop.niche, 'barbearia');
    const ids = await firstIds(E.db, shop.id);
    assert.deepEqual(ids.services.map((s: any) => s.name), ['Corte', 'Barba', 'Corte e barba']);
    const team = await E.req('/app/s/nbarba/equipe', { cookie: A.cookie });
    assert.match(team.text, /<option value="barber">Barbeiro<\/option>/);
  });

  test('cadastro de estúdio de tatuagem: serviços do nicho e palavras no painel e na página', async () => {
    const r = await signup(E, { slug: 'ntattoo', niche: 'tatuagem' });
    assert.equal(r.status, 303);
    const cookie = sid(r);
    const shop = await shopRow(E.db, 'ntattoo');
    assert.equal(shop.niche, 'tatuagem');
    const ids = await firstIds(E.db, shop.id);
    assert.deepEqual(ids.services.map((s: any) => s.name), NICHE.tatuagem.services.map((s) => s[0]));
    assert.equal(ids.services[0].price_cents, NICHE.tatuagem.services[0][3]);

    const welcome = await E.req(r.location, { cookie: r.cookies.map((c: string) => c.split(';')[0]).join('; ') });
    assert.match(welcome.text, /Estúdio criado\./);
    assert.match(welcome.text, /Quando o estúdio abre\?/);
    const team = await E.req('/app/s/ntattoo/equipe', { cookie });
    assert.match(team.text, /<option value="barber">Tatuador<\/option>/);
    assert.match(team.text, /para o estúdio/);
    noBarber(team.text);
    const hours = await E.req('/app/s/ntattoo/horarios', { cookie });
    assert.match(hours.text, /Estúdio inteiro/); noBarber(hours.text);
    const page = await E.req('/app/s/ntattoo/pagina', { cookie });
    assert.match(page.text, /WhatsApp do estúdio/); noBarber(page.text);

    await E.req('/app/s/ntattoo/pagina/publicar', { cookie, form: {} });
    const pub = await E.req('/b/ntattoo');
    assert.equal(pub.status, 200);
    assert.match(pub.text, /Tatuagem pequena/);
    assert.match(pub.text, /"@type":"TattooParlor"/);
    noBarber(pub.text);
  });

  test('banho e tosa: página pública com as palavras do pet shop', async () => {
    const r = await signup(E, { slug: 'npet', niche: 'pet' });
    assert.equal(r.status, 303);
    const cookie = sid(r);
    await E.req('/app/s/npet/pagina/publicar', { cookie, form: {} });
    const shop = await shopRow(E.db, 'npet'), ids = await firstIds(E.db, shop.id);
    assert.equal(ids.services[0].name, 'Banho');
    // tela "seus dados" da reserva: pagamento no pet shop
    const pros = ids.pros[0].id, t = encodeURIComponent('2026-12-03T13:00:00.000Z');
    const step = await E.req(`/b/npet?s=${ids.services[0].id}&p=${pros}&t=${t}`);
    assert.equal(step.status, 200);
    assert.match(step.text, /Pagamento no pet shop/);
    noBarber(step.text);
  });

  test('trocar o nicho nas configurações muda as palavras e não mexe nos serviços', async () => {
    const A = await E.signupShop('ntroca');
    const shop = await shopRow(E.db, 'ntroca');
    const before = await firstIds(E.db, shop.id);
    const r = await E.req('/app/s/ntroca/pagina/nicho', { cookie: A.cookie, form: { niche: 'salao' } });
    assert.equal(r.status, 303);
    assert.equal((await shopRow(E.db, 'ntroca')).niche, 'salao');
    assert.deepEqual(await firstIds(E.db, shop.id), before);
    const team = await E.req('/app/s/ntroca/equipe', { cookie: A.cookie });
    assert.match(team.text, /<option value="barber">Profissional<\/option>/);
    assert.match(team.text, /para o salão/);
    const page = await E.req('/app/s/ntroca/pagina', { cookie: A.cookie });
    assert.match(page.text, /<option value="salao" selected>/);
    // valor inválido: recusado no servidor, nada muda
    const bad = await E.req('/app/s/ntroca/pagina/nicho', { cookie: A.cookie, form: { niche: 'oficina' } });
    assert.equal(bad.status, 422);
    assert.equal((await shopRow(E.db, 'ntroca')).niche, 'salao');
    // o banco também recusa
    await assert.rejects(E.db.system((q) => q.exec(`update shops set niche = 'oficina' where slug = 'ntroca'`)));
  });

  test('cadastro com nicho inválido é recusado e nada é criado', async () => {
    const r = await signup(E, { slug: 'nerro', niche: 'oficina' });
    assert.equal(r.status, 422);
    assert.match(r.text, /Escolha o tipo de negócio/);
    assert.equal(await E.db.system((q) => q.one(`select 1 from shops where slug = 'nerro'`)), undefined);
  });

  test('páginas dos nichos: textos do nicho e cadastro com o nicho escolhido', async () => {
    for (const n of ['salao', 'unhas', 'estetica', 'tatuagem', 'pet']) {
      const r = await E.req('/' + n);
      assert.equal(r.status, 200, n);
      assert.match(r.text, new RegExp(`href="/criar-conta\\?nicho=${n}"`), n);
      assert.doesNotMatch(r.text, /<script>/, n); // sem script embutido (CSP script-src 'self')
    }
    const salao = await E.req('/salao');
    assert.match(salao.text, /Sistema para salão de beleza/);
    assert.match(salao.text, /Escova/);
    const form = await E.req('/criar-conta?nicho=salao');
    assert.match(form.text, /<option value="salao" selected>/);
    assert.match(form.text, /Criar meu salão/);
    const plain = await E.req('/criar-conta?nicho=xyz');
    assert.match(plain.text, /<option value="barbearia" selected>/);
    const home = await E.req('/');
    assert.match(home.text, /Não é barbearia\?/);
    for (const n of ['salao', 'unhas', 'estetica', 'tatuagem', 'pet']) assert.match(home.text, new RegExp(`href="/${n}"`));
  });
});
