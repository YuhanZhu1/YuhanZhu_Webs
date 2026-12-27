'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('./server');
const { mockReply } = require('./decision-demo');
const { createBudget, clientAddress } = require('./decision-guard');
const endpoint = require('./decision/endpoint');
const { source, target, files } = require('./decision-pages');

const body = JSON.stringify({ decision: 'Study or travel?', board: null, edited: [], turns: [], complete: false });
const production = 'https://yuhanzhu.com';
async function fixture(t, handler = mockReply) {
  let calls = 0;
  const app = createApp({ chat: { completions: { async create(options) {
    calls++;
    const reply = await handler(JSON.parse(options.messages[1].content));
    return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(reply) } }] };
  } } } });
  assert.equal(app.get('trust proxy'), false);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (origin, extra = {}, content = body) => fetch(url + '/api/decision', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...extra },
    body: content
  });
  const preflight = (origin, method = 'POST', headers = 'content-type') => fetch(url + '/api/decision', {
    method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': headers }
  });
  return { post, preflight, url, calls: () => calls };
}

test('Pages has the public files only, in sync with the local frontend and FaithTalk production origin', () => {
  assert.deepEqual(fs.readdirSync(target).sort(), [...files].sort());
  for (const name of files) {
    assert.ok(fs.readFileSync(path.join(source, name)).equals(fs.readFileSync(path.join(target, name))), name);
  }
  const home = fs.readFileSync(path.join(target, '../index.html'), 'utf8');
  assert.equal(home.match(/href="decision\/"/g).length, 2);
  const faith = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.ok(faith.includes('name="faithtalk-api" content="' + endpoint.backend + '"'));
  for (const site of [production, 'https://www.yuhanzhu.com']) {
    assert.equal(endpoint.resolve(site), 'https://yuhanzhu-webs.onrender.com/api/decision');
  }
  for (const site of ['http://localhost:3000', 'http://127.0.0.1:3187', 'http://[::1]:4200']) {
    assert.equal(endpoint.resolve(site), '/api/decision');
  }
  for (const site of ['null', 'https://yuhanzhu.com.invalid', 'http://yuhanzhu.com', 'http://localhost.evil.test']) {
    assert.equal(endpoint.resolve(site), null);
  }
});

test('allowlisted CORS preflight and JSON posts; no implicit third-party or unqualified access', async t => {
  const { post, preflight, url, calls } = await fixture(t);
  for (const origin of [production, 'https://www.yuhanzhu.com', url]) {
    const pre = await preflight(origin);
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), origin);
    assert.equal(pre.headers.get('access-control-allow-methods'), 'POST');
    assert.equal(pre.headers.get('access-control-allow-credentials'), null);
    const response = await post(origin);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  for (const origin of ['null', 'https://yuhanzhu.com.example', 'https://yuhanzhu.com:444', 'http://localhost:1234', 'http://yuhanzhu.com']) {
    assert.equal((await preflight(origin)).status, 403);
    const response = await post(origin);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await post(null)).status, 403);
  assert.equal((await preflight(production, 'GET')).status, 403);
  assert.equal((await preflight(production, 'POST', 'authorization')).status, 403);
  assert.equal((await post(production, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post(production, { 'Content-Encoding': 'gzip' })).status, 400);
  assert.equal((await post(production, {}, 'x'.repeat(49153))).status, 413);
  assert.equal(calls(), 3);
  const chat = await fetch(url + '/chat', { method: 'OPTIONS', headers: {
    Origin: 'http://localhost:8765', 'Access-Control-Request-Method': 'POST'
  } });
  assert.equal(chat.status, 204);
  assert.equal(chat.headers.get('access-control-allow-origin'), 'http://localhost:8765');
  assert.equal((await fetch(url + '/ping')).status, 200);
});

test('forwarding headers cannot rotate a direct caller through the limiter', async t => {
  const { post, calls } = await fixture(t);
  for (let i = 1; i <= 16; i++) {
    const reply = await post(production, { 'X-Forwarded-For': '192.0.2.' + i, 'CF-Connecting-IP': '192.0.2.' + i });
    assert.equal(reply.status, i === 16 ? 429 : 200);
    if (i === 16) assert.ok(Number(reply.headers.get('retry-after')) > 0);
  }
  assert.equal(calls(), 15);
});

test('proxy identification is opt-in, restricted to expected ingress and a single valid IP', () => {
  const req = { socket: { remoteAddress: '10.0.0.1' }, headers: {
    host: new URL(endpoint.backend).host, 'cf-ray': 'test', 'cf-connecting-ip': '203.0.113.8',
    'x-forwarded-for': '203.0.113.123, 203.0.113.8'
  } };
  assert.equal(clientAddress(req, false), '10.0.0.1');
  assert.equal(clientAddress(req, true), '203.0.113.8');
  for (const patch of [{ 'cf-ray': '' }, { host: 'other.test' }, { 'cf-connecting-ip': '10.0.0.2,10.0.0.3' }]) {
    assert.equal(clientAddress({ ...req, headers: { ...req.headers, ...patch } }, true), '10.0.0.1');
  }
});

test('aggregate request and concurrency guards recover, even on upstream failure', async t => {
  const budget = createBudget();
  for (let i = 0; i < 4; i++) assert.equal(budget.reserve('ip', 0), 0);
  assert.equal(budget.reserve('ip', 0), 5);
  for (let i = 0; i < 4; i++) budget.release();
  for (let i = 4; i < 200; i++) {
    const now = Math.floor(i / 40) * 60000;
    assert.equal(budget.reserve('ip' + i, now), 0);
    budget.release();
    if (i === 39) assert.equal(budget.reserve('extra', now), 60);
  }
  assert.ok(budget.reserve('extra', 300000) > 60);
  assert.equal(budget.reserve('extra', 86400000), 0);

  const { post, calls } = await fixture(t, () => { throw Error('private mock detail'); });
  for (let i = 0; i < 5; i++) {
    const response = await post(production);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('x-decision-error'), 'provider');
    assert.doesNotMatch(await response.text(), /private mock detail|Study or travel/);
  }
  assert.equal(calls(), 5);
});

test('simulated Render process never admits local-only origins or serves the local UI', async () => {
  // Child-only synthetic environment. No inherited provider credentials or dotenv.
  const { execFile } = require('node:child_process');
  const run = require('node:util').promisify(execFile);
  await run(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const { createApp } = require('./server');
    const server = createApp({}).listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      try {
        const check = origin => fetch(base + '/api/decision', {
          method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' }
        });
        assert.equal((await check(base)).status, 403);
        assert.equal((await check('https://yuhanzhu.com')).status, 204);
        assert.equal((await check('https://www.yuhanzhu.com')).status, 204);
        assert.equal((await check('https://preview.invalid')).status, 403);
        assert.equal((await fetch(base + '/decision/')).status, 404);
        assert.equal((await fetch(base + '/ping')).status, 200);
      } finally { server.close(); }
    });
  `], { cwd: __dirname, env: { RENDER: 'true', ALLOWED_ORIGINS: 'https://preview.invalid' }, timeout: 10000 });
});
