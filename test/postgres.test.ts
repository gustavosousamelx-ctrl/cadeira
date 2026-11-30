// O adaptador de Postgres de verdade (driver "pg", protocolo de rede) roda as migrações e as regras principais.
// Sem Postgres instalado, o teste usa o PGlite servindo o protocolo do Postgres por socket.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { openPgDb, type Db } from '../src/db/db.ts';
import { createApp } from '../src/app.ts';
import { sandboxProvider } from '../src/billing/providers.ts';
import { cancelByCustomer, createBooking, rescheduleByCustomer } from '../src/domain/booking.ts';
import { publicShop } from '../src/domain/accounts.ts';
import { clock, resetRateLimits, localToUtc } from '../src/lib/core.ts';
import { http, NOW, THU, firstIds } from './helpers.ts';

let server: PGLiteSocketServer | undefined, raw: PGlite | undefined, db: Db | undefined;
before(async () => {
  clock.now = () => NOW; resetRateLimits();
  const native = process.env.TEST_DATABASE_URL;
  if (native) {
    const url = new URL(native);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && /^\/cadeira_test_[a-z0-9_]+$/.test(url.pathname),
      'Use um banco descartável cadeira_test_* no PostgreSQL local.');
    db = await openPgDb(native, { max: 4 });
    return;
  }
  raw = await PGlite.create({ extensions: { btree_gist } });
  const port = 54000 + Math.floor(Math.random() * 1000);
  server = new PGLiteSocketServer({ db: raw, port, host: '127.0.0.1', maxConnections: 1 });
  await server.start();
  db = await openPgDb(`postgres://postgres@127.0.0.1:${port}/postgres`, { max: 1 });
});
after(async () => { await db?.close(); await server?.stop(); await raw?.close(); });

test('Postgres: migrações, cadastro, isolamento, conflito de horário e aviso de pagamento pelo driver pg', async () => {
  assert.ok(db);
  const database = db;
  assert.equal(database.kind, 'postgres');
  const migs = await db.system((q) => q.all('select version from schema_migrations order by 1'));
  assert.ok(migs.length >= 5);
  const prov = sandboxProvider(db, 'segredo');
  const app = createApp(db, { billing: prov });
  const H = http(app);
  const A = await H.signupShop('pgum'), B = await H.signupShop('pgdois');
  assert.equal((await H.req('/app/s/pgdois', { cookie: A.cookie })).status, 404);
  const a = (await publicShop(db, 'pgum'))!, b = (await publicShop(db, 'pgdois'))!;
  await assert.rejects(db.tenant(a.id, (q) => q.exec(`insert into services (shop_id, name, duration_min, price_cents) values ($1,'x',30,100)`, [b.id])), /row-level security/);
  const n = await db.tenant(a.id, (q) => q.one<{ n: number }>('select count(*) n from services'));
  assert.equal(typeof n!.n, 'number', 'contagens voltam como número, igual ao banco embutido');
  const ids = await firstIds(db, a.id);
  const mk = (i: number) => createBooking(database, a, { serviceIds: [ids.services[0].id], professionalId: ids.pros[0].id, startsAt: localToUtc(THU, 600, 'America/Sao_Paulo').toISOString(), name: 'Cliente ' + i, phone: '1190000000' + i }, { kind: 'customer' });
  const res = await Promise.allSettled([mk(1), mk(2)]);
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
  await db.system((q) => q.exec(`update plans set price_cents = 4990 where id = 'essencial'`));
  const r = await H.req('/app/s/pgum/assinatura/contratar', { cookie: A.cookie, form: { plan: 'essencial' } });
  const body = await prov.settle(r.location.split('/').pop()!, 'confirmed');
  const hook = (bd: string) => app.request('/webhooks/billing/sandbox', { method: 'POST', body: bd, headers: { host: 'localhost', 'x-sandbox-signature': prov.sign(bd) } });
  assert.equal(((await (await hook(body)).json()) as any).result, 'applied:confirmed');
  assert.equal(((await (await hook(body)).json()) as any).result, 'duplicate');
  assert.ok(B.cookie);
});


test('cancelamento e remarcação simultâneos geram um evento por mudança', async () => {
  assert.ok(db);
  const h = http(createApp(db, { billing: null }));
  await h.signupShop('pgconcorrencia');
  const shop = (await publicShop(db, 'pgconcorrencia'))!;
  const ids = await firstIds(db, shop.id);
  const at = (minutes: number) => localToUtc(THU, minutes, shop.timezone).toISOString();
  const { booking, token } = await createBooking(db, shop, {
    serviceIds: [ids.services[0].id], professionalId: ids.pros[0].id,
    startsAt: at(600), name: 'Cliente de Teste', phone: '11900000000',
  }, { kind: 'customer' });

  const moves = await Promise.all([
    rescheduleByCustomer(db, shop, token, at(660)),
    rescheduleByCustomer(db, shop, token, at(660)),
  ]);
  assert.equal(moves.filter((result) => result.changed).length, 1);

  const cancels = await Promise.allSettled([
    cancelByCustomer(db, shop, token), cancelByCustomer(db, shop, token),
  ]);
  assert.equal(cancels.filter((result) => result.status === 'fulfilled').length, 1);
  assert.ok(cancels.some((result) => result.status === 'rejected' && /já foi cancelada/.test(result.reason?.message)));
  const events = await db.tenant(shop.id, (q) => q.all(`select to_status, note from booking_events where booking_id = $1`, [booking.id]));
  assert.equal(events.filter((event) => event.note?.startsWith('Remarcado pelo cliente')).length, 1);
  assert.equal(events.filter((event) => event.to_status === 'cancelled').length, 1);
});

test('dois pedidos de recuperação deixam apenas um link válido por conta', async () => {
  assert.ok(db);
  const h = http(createApp(db, { billing: null }));
  const email = 'recuperacao@example.test';
  await h.signupShop('pgrecuperacao', email);
  const { requestPasswordReset, resetTokenValid } = await import('../src/domain/accounts.ts');
  const requests = await Promise.all([
    requestPasswordReset(db, email, 'local'), requestPasswordReset(db, email, 'local'),
  ]);
  assert.ok(requests[0] && requests[1]);
  const valid = await Promise.all([resetTokenValid(db, requests[0].token), resetTokenValid(db, requests[1].token)]);
  assert.equal(valid.filter(Boolean).length, 1);
});
