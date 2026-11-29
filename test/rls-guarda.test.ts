// Guarda contra regressão: toda tabela que o papel das barbearias (app_tenant) pode ler ou gravar precisa ter
// RLS ligado e pelo menos uma política. E as tabelas da plataforma continuam fora do alcance dele.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { env } from './helpers.ts';

describe('isolamento: nenhuma tabela liberada sem política', () => {
  let E: Awaited<ReturnType<typeof env>>;
  before(async () => { E = await env(); });
  after(() => E.db.close());

  test('tabelas com permissão para app_tenant têm RLS e política', async () => {
    const rows = await E.db.system((q) => q.all(`
      select c.relname t, c.relrowsecurity rls, (select count(*) from pg_policy p where p.polrelid = c.oid)::int policies
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and (has_table_privilege('app_tenant', c.oid, 'SELECT') or has_table_privilege('app_tenant', c.oid, 'INSERT')
          or has_table_privilege('app_tenant', c.oid, 'UPDATE') or has_table_privilege('app_tenant', c.oid, 'DELETE'))`));
    assert.ok(rows.length > 5, 'esperava várias tabelas do negócio');
    const bad = rows.filter((r) => r.t !== 'plans' && (!r.rls || r.policies === 0)).map((r) => r.t);
    assert.deepEqual(bad, [], 'tabela liberada para as barbearias sem RLS/política: ' + bad.join(', '));
  });

  test('tabelas da plataforma não são acessíveis pelo papel das barbearias', async () => {
    for (const t of ['users', 'sessions', 'password_resets', 'saas_subscriptions', 'saas_payments', 'platform_settings', 'memberships']) {
      const r = await E.db.system((q) => q.one(`select has_table_privilege('app_tenant', $1, 'SELECT') s, has_table_privilege('app_tenant', $1, 'INSERT') i, has_table_privilege('app_tenant', $1, 'UPDATE') u`, ['public.' + t]));
      assert.deepEqual([r!.s, r!.i, r!.u], [false, false, false], t);
    }
  });
});
