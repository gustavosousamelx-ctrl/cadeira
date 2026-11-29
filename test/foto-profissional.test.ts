// Foto de cada profissional: envio pelo painel Equipe, aparece no "Com quem?" da página pública,
// tipo conferido pelos bytes, limite de tamanho e isolamento entre estabelecimentos.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';
import { publicShop } from '../src/domain/accounts.ts';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const pad = (head: Uint8Array, size: number) => { const b = new Uint8Array(size); b.set(head); return b; };

describe('foto do profissional', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, B: any, proA: string, proB: string;
  async function upload(slug: string, cookie: string, pro: string, bytes: Uint8Array) {
    const fd = new FormData();
    fd.set('file', new File([bytes as Uint8Array<ArrayBuffer>], 'foto.jpg', { type: 'image/jpeg' }));
    const res = await E.app.request(`/app/s/${slug}/equipe/${pro}/foto`, { method: 'POST', body: fd, headers: { host: 'localhost', cookie } });
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }
  const firstPro = async (slug: string) => { const s = await publicShop(E.db, slug); return (await E.db.tenant(s!.id, (q) => q.one('select id from professionals order by sort limit 1')))!.id as string; };
  before(async () => {
    E = await env();
    A = await E.signupShop('fotopro');
    B = await E.signupShop('fotooutra');
    await E.req('/app/s/fotopro/pagina/publicar', { cookie: A.cookie, form: {} });
    // com um profissional só a página pula o "Com quem?"; com dois, a lista aparece
    await E.req('/app/s/fotopro/equipe', { cookie: A.cookie, form: { name: 'Segundo', title: '', commission: '40' } });
    proA = await firstPro('fotopro'); proB = await firstPro('fotooutra');
  });
  after(() => E.db.close());

  test('envio ok: aparece no painel e na escolha de profissional', async () => {
    const r = await upload('fotopro', A.cookie, proA, JPEG);
    assert.equal(r.status, 303);
    assert.equal(r.location, `/app/s/fotopro/equipe#p-${proA}`);
    const panel = await E.req('/app/s/fotopro/equipe', { cookie: A.cookie });
    assert.ok(panel.text.includes(`/b/fotopro/foto/${proA}?v=`));
    assert.match(panel.text, /Remover foto/);
    const sv = (await E.req('/b/fotopro')).text.match(/name="s" value="([0-9a-f-]{36})"/);
    const page = await E.req(`/b/fotopro?s=${sv![1]}&pro=1`);
    assert.ok(page.text.includes(`<img src="/b/fotopro/foto/${proA}?v=`));
    const img = await E.app.request(`/b/fotopro/foto/${proA}`, { headers: { host: 'localhost' } });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  });

  test('arquivo que não é foto e foto grande demais são recusados', async () => {
    assert.equal((await upload('fotopro', A.cookie, proA, Buffer.from('<svg onload="alert(1)"></svg>'))).status, 422);
    const big = await upload('fotopro', A.cookie, proA, pad(JPEG, 151 * 1024));
    assert.equal(big.status, 422);
    assert.match(big.text, /até 150 KB/);
  });

  test('não dá para pôr foto em profissional de outro estabelecimento, nem ver a foto pelo endereço errado', async () => {
    assert.notEqual((await upload('fotopro', A.cookie, proB, JPEG)).status, 303);
    assert.notEqual((await upload('fotooutra', A.cookie, proB, JPEG)).status, 303);
    assert.equal((await E.req(`/b/fotooutra/foto/${proA}`)).status, 404);
    assert.equal((await E.req('/b/fotopro/foto/nao-e-id')).status, 404);
  });

  test('remover tira a foto e volta às iniciais', async () => {
    const r = await E.req(`/app/s/fotopro/equipe/${proA}/foto/remover`, { cookie: A.cookie, form: {} });
    assert.equal(r.status, 303);
    assert.equal((await E.req(`/b/fotopro/foto/${proA}`)).status, 404);
  });
});
