import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createApp } from '../server.js';

export const password = 'a-test-only-passphrase';

export async function tempSession(t) {
  const directory = await mkdtemp(join(tmpdir(), 'speacah-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return join(directory, 'session.json');
}

export async function listen(app, port = 0) {
  app.server.listen(port, '127.0.0.1');
  await once(app.server, 'listening');
  return 'http://127.0.0.1:' + app.server.address().port;
}

export async function testApp(t) {
  const dataFile = await tempSession(t);
  const app = createApp({ password, dataFile });
  const origin = await listen(app);
  t.after(() => app.close());
  return { app, origin };
}

export function client(origin) {
  let cookie;
  return async (path, data, overrides = {}) => {
    const headers = { ...overrides };
    if (cookie) headers.Cookie = cookie;
    if (data !== undefined) {
      headers.Origin ??= origin;
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(origin + path, { method: data === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(data) });
    const result = response.headers.get('set-cookie');
    if (result !== null) cookie = result.split(';')[0];
    const value = response.headers.get('content-type').startsWith('application/json') ? await response.json() : await response.text();
    return { status: response.status, value, headers: response.headers };
  };
}
