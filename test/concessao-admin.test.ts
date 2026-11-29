import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';
import { openDb } from '../src/db/db.ts';
import { http } from './helpers.ts';

test('concessão explícita por ID encerra sessões e registra a mudança uma única vez', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cadeira-admin-'));
  const cli = fileURLToPath(new URL('../scripts/make-admin.ts', import.meta.url));
  const grant = (id: string) => promisify(execFile)(process.execPath, [cli, id], {
    env: { ...process.env, DATA_DIR: dataDir, DATABASE_URL: '' },
  });
  try {
    const before = await openDb(dataDir);
    let id: string, cookie: string;
    try {
      const h = http(createApp(before, { billing: null }));
      cookie = (await h.signupShop('adminlocal', 'gestor@example.test')).cookie;
      id = (await before.system((q) => q.one('select id from users where email = $1', ['gestor@example.test'])))!.id;
      assert.equal((await h.req('/admin', { cookie })).status, 404);
    } finally {
      await before.close();
    }
    await grant(id);
    await grant(id);
    const after = await openDb(dataDir);
    try {
      const h = http(createApp(after, { billing: null }));
      assert.equal((await h.req('/admin', { cookie })).status, 404);
      const newCookie = await h.loginAs('gestor@example.test', 'senha-forte-123');
      assert.equal((await h.req('/admin', { cookie: newCookie })).status, 200);
      const events = await after.system((q) => q.all("select user_id, entity_id from audit_log where action = 'admin.granted'"));
      assert.deepEqual(events, [{ user_id: null, entity_id: id }]);
    } finally {
      await after.close();
    }
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
});
