// Serviço principal (como os cortes): o cliente escolhe só um; barba, sobrancelha e outros somam.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';
import { publicShop } from '../src/domain/accounts.ts';

describe('serviço principal', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, ids: Record<string, string> = {};
  before(async () => {
    E = await env(); A = await E.signupShop('principal');
    await E.req('/app/s/principal/pagina/publicar', { cookie: A.cookie, form: {} });
    for (const [name, main] of [['Degradê', '1'], ['Tesoura', '1'], ['Sobrancelha', '']] as const)
      await E.req('/app/s/principal/servicos', { cookie: A.cookie, form: { name, description: '', duration: '30', price: '20,00', ...(main ? { main } : {}) } });
    const shop = await publicShop(E.db, 'principal');
    for (const r of await E.db.tenant(shop!.id, (q) => q.all('select id, name, main from services'))) ids[r.name] = r.id;
  });
  after(() => E.db.close());

  test('painel salva a marcação e a página mostra principal como escolha única', async () => {
    const panel = await E.req('/app/s/principal/servicos', { cookie: A.cookie });
    assert.match(panel.text, /name="main" value="1" checked/);
    const page = await E.req('/b/principal');
    assert.match(page.text, new RegExp(`type="radio"[^>]*name="s" value="${ids["Degradê"]}"`));
    assert.match(page.text, new RegExp(`type="checkbox"[^>]*name="s" value="${ids["Sobrancelha"]}"`));
  });

  test('negócio novo já nasce com os cortes sugeridos como principais', async () => {
    const shop = await publicShop(E.db, 'principal');
    const rows = await E.db.tenant(shop!.id, (q) => q.all("select name, main from services where name in ('Corte', 'Barba', 'Corte e barba')"));
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.name, r.main])), { Corte: true, Barba: false, 'Corte e barba': true });
  });

  test('dois principais juntos são recusados; principal + adicional passa', async () => {
    const two = await E.req(`/b/principal?s=${ids['Degradê']}&s=${ids['Tesoura']}&pro=1`);
    assert.match(two.text, /Escolha só um destes/);
    const ok = await E.req(`/b/principal?s=${ids['Degradê']}&s=${ids['Sobrancelha']}&pro=1`);
    assert.doesNotMatch(ok.text, /Escolha só um destes/);
  });
});
