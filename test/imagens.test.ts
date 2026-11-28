// Logo e foto de capa da página pública: envio (multipart), tipo conferido pelos bytes, limites, permissões,
// isolamento entre estabelecimentos, entrega com os cabeçalhos certos e remoção.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env, firstIds } from './helpers.ts';
import { publicShop } from '../src/domain/accounts.ts';
import { sniffImage } from '../src/domain/images.ts';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const WEBP = Uint8Array.from([...Buffer.from('RIFF'), 26, 0, 0, 0, ...Buffer.from('WEBPVP8 '), 0, 0, 0, 0]);
const pad = (head: Uint8Array, size: number) => { const b = new Uint8Array(size); b.set(head); return b; };

describe('logo e foto de capa', () => {
  let E: Awaited<ReturnType<typeof env>>, A: any, B: any;
  async function upload(slug: string, cookie: string, kind: string, bytes: Uint8Array, type = 'image/png', headers: Record<string, string> = {}) {
    const fd = new FormData();
    fd.set('kind', kind);
    fd.set('file', new File([bytes as Uint8Array<ArrayBuffer>], 'foto.png', { type }));
    const res = await E.app.request(`/app/s/${slug}/pagina/imagem`, { method: 'POST', body: fd, headers: { host: 'localhost', cookie, ...headers } });
    return { res, status: res.status, text: await res.text() };
  }
  before(async () => {
    E = await env();
    A = await E.signupShop('foto');
    B = await E.signupShop('outra');
    await E.req('/app/s/foto/pagina/publicar', { cookie: A.cookie, form: {} });
  });
  after(() => E.db.close());

  test('tipo vem dos bytes: JPEG, PNG e WebP sim; o resto não', () => {
    assert.equal(sniffImage(PNG), 'image/png');
    assert.equal(sniffImage(JPEG), 'image/jpeg');
    assert.equal(sniffImage(WEBP), 'image/webp');
    assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
    assert.equal(sniffImage(Buffer.from('GIF89a')), null);
  });

  test('envio ok: aparece no painel e na página pública com versão na URL', async () => {
    const r = await upload('foto', A.cookie, 'logo', PNG);
    assert.equal(r.status, 303);
    assert.equal(r.res.headers.get('location'), '/app/s/foto/pagina#imagens');
    const c = await upload('foto', A.cookie, 'cover', pad(JPEG, 500 * 1024), 'image/jpeg');
    assert.equal(c.status, 303);
    const page = await E.req('/b/foto');
    assert.match(page.text, /<img src="\/b\/foto\/img\/logo\?v=\d+"/);
    assert.match(page.text, /<img src="\/b\/foto\/img\/capa\?v=\d+"/);
    const panel = await E.req('/app/s/foto/pagina', { cookie: A.cookie });
    assert.match(panel.text, /enctype="multipart\/form-data"/);
    assert.match(panel.text, /Remover/);
    const shop = await publicShop(E.db, 'foto');
    const log = await E.db.tenant(shop!.id, (q) => q.all(`select meta from audit_log where action = 'page.image_updated'`));
    assert.equal(log.length, 2);
  });

  test('imagem servida com tipo certo, nosniff, inline e cache pela versão', async () => {
    const page = await E.req('/b/foto');
    const v = page.text.match(/\/b\/foto\/img\/logo\?v=(\d+)/)![1];
    const r = await E.app.request(`/b/foto/img/logo?v=${v}`, { headers: { host: 'localhost' } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('content-disposition'), 'inline');
    assert.match(r.headers.get('cache-control')!, /max-age=31536000/);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), PNG);
    // sem a versão certa: cache curto (a foto pode mudar)
    const old = await E.app.request('/b/foto/img/logo?v=1', { headers: { host: 'localhost' } });
    assert.match(old.headers.get('cache-control')!, /max-age=300/);
    const capa = await E.app.request('/b/foto/img/capa', { headers: { host: 'localhost' } });
    assert.equal(capa.headers.get('content-type'), 'image/jpeg');
    assert.equal((await E.req('/b/foto/img/outra')).status, 404);
  });

  test('tipo errado é recusado pelos bytes, mesmo dizendo que é PNG', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
    const r = await upload('foto', A.cookie, 'logo', svg, 'image/png');
    assert.equal(r.status, 422);
    assert.match(r.text, /JPG, PNG ou WebP/);
    const html = await upload('foto', A.cookie, 'cover', Buffer.from('<html><script>alert(1)</script></html>'), 'image/jpeg');
    assert.equal(html.status, 422);
    // a imagem anterior continua
    const got = await E.app.request('/b/foto/img/logo', { headers: { host: 'localhost' } });
    assert.deepEqual(new Uint8Array(await got.arrayBuffer()), PNG);
  });

  test('grande demais: mensagem para diminuir a foto', async () => {
    const logo = await upload('foto', A.cookie, 'logo', pad(PNG, 200 * 1024 + 1));
    assert.equal(logo.status, 422);
    assert.match(logo.text, /Diminua a foto e tente de novo/);
    const capa = await upload('foto', A.cookie, 'cover', pad(JPEG, 600 * 1024 + 1), 'image/jpeg');
    assert.equal(capa.status, 422);
    assert.match(capa.text, /Diminua a foto e tente de novo/);
    // muito acima do limite: barrado antes de ler o corpo
    const huge = await upload('foto', A.cookie, 'cover', pad(JPEG, 2 * 1024 * 1024), 'image/jpeg');
    assert.equal(huge.status, 413);
    // com a página de origem, volta para o painel com o aviso
    const back = await upload('foto', A.cookie, 'logo', pad(PNG, 300 * 1024), 'image/png', { referer: 'http://localhost/app/s/foto/pagina' });
    assert.equal(back.status, 303);
    assert.equal(back.res.headers.get('location'), '/app/s/foto/pagina');
  });

  test('envio de outra origem é recusado (multipart também passa pelo filtro de origem)', async () => {
    const r = await upload('foto', A.cookie, 'logo', JPEG, 'image/jpeg', { origin: 'https://site-malicioso.com' });
    assert.equal(r.status, 403);
    const s = await upload('foto', A.cookie, 'logo', JPEG, 'image/jpeg', { 'sec-fetch-site': 'cross-site' });
    assert.equal(s.status, 403);
    const got = await E.app.request('/b/foto/img/logo', { headers: { host: 'localhost' } });
    assert.equal(got.headers.get('content-type'), 'image/png');
  });

  test('quem não gerencia a página não envia nem remove', async () => {
    const shop = await publicShop(E.db, 'foto');
    await E.req('/app/s/foto/equipe', { cookie: A.cookie, form: { name: 'Caio Tesoura', title: '', commission: '40' } });
    const pro = (await firstIds(E.db, shop!.id)).pros.find((p: any) => p.name === 'Caio Tesoura')!.id;
    for (const [role, email] of [['barber', 'caio@foto.com'], ['reception', 'rec@foto.com']]) {
      await E.req('/app/s/foto/equipe/acesso', { cookie: A.cookie, form: { professionalId: pro, role, name: 'Pessoa ' + role, email, password: 'provisoria-123' } });
      const cookie = await E.loginAs(email, 'provisoria-123');
      assert.equal((await upload('foto', cookie, 'logo', JPEG, 'image/jpeg')).status, 403, role);
      assert.equal((await E.req('/app/s/foto/pagina/imagem/remover', { cookie, form: { kind: 'logo' } })).status, 403, role);
    }
    const got = await E.app.request('/b/foto/img/logo', { headers: { host: 'localhost' } });
    assert.equal(got.headers.get('content-type'), 'image/png');
  });

  test('outro estabelecimento não sobrescreve (rota e banco)', async () => {
    const r = await upload('foto', B.cookie, 'logo', JPEG, 'image/jpeg');
    assert.ok([403, 404].includes(r.status), String(r.status));
    assert.ok([403, 404].includes((await E.req('/app/s/foto/pagina/imagem/remover', { cookie: B.cookie, form: { kind: 'logo' } })).status));
    const a = await publicShop(E.db, 'foto'), b = await publicShop(E.db, 'outra');
    // no banco, o contexto de B não enxerga nem grava linhas de A
    await assert.rejects(E.db.tenant(b!.id, (q) => q.exec(`insert into shop_images (shop_id, kind, mime, bytes) values ($1, 'logo', 'image/png', $2)`, [a!.id, PNG])));
    assert.equal(await E.db.tenant(b!.id, (q) => q.exec(`update shop_images set bytes = $1 where shop_id = $2`, [JPEG, a!.id])), 0);
    assert.equal((await E.db.tenant(b!.id, (q) => q.all('select 1 from shop_images'))).length, 0);
    const got = await E.app.request('/b/foto/img/logo', { headers: { host: 'localhost' } });
    assert.equal(got.headers.get('content-type'), 'image/png');
  });

  test('página não publicada: imagem dá 404 para o público; a equipe vê, sem cache compartilhado', async () => {
    assert.equal((await upload('outra', B.cookie, 'logo', WEBP, 'image/webp')).status, 303);
    assert.equal((await E.req('/b/outra/img/logo')).status, 404);
    const own = await E.app.request('/b/outra/img/logo', { headers: { host: 'localhost', cookie: B.cookie } });
    assert.equal(own.status, 200);
    assert.equal(own.headers.get('content-type'), 'image/webp');
    assert.match(own.headers.get('cache-control')!, /no-store/);
    // dono de outro estabelecimento não vê
    assert.equal((await E.req('/b/outra/img/logo', { cookie: A.cookie })).status, 404);
  });

  test('remover: some da página e o endereço passa a dar 404', async () => {
    const r = await E.req('/app/s/foto/pagina/imagem/remover', { cookie: A.cookie, form: { kind: 'logo' } });
    assert.equal(r.status, 303);
    assert.equal((await E.req('/b/foto/img/logo')).status, 404);
    const page = await E.req('/b/foto');
    assert.doesNotMatch(page.text, /img\/logo/);
    assert.match(page.text, /img\/capa/, 'a capa continua');
    assert.equal((await E.req('/app/s/foto/pagina/imagem/remover', { cookie: A.cookie, form: { kind: 'qualquer' } })).status, 422);
  });
});
