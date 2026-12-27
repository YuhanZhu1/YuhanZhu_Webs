// Optional UI smoke test. Requires Chrome and opens only a fresh, disposable profile.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { files, target } = require('./decision-pages');
const { createDemo } = require('./decision-demo');

async function checkPage(direct) {
  const byId = id => document.getElementById(id);
  const click = id => byId(id).click();
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const changeLanguage = locale => {
    byId('locale').value = locale;
    byId('locale').dispatchEvent(new Event('change'));
    assert(document.documentElement.lang === locale, 'page language');
    assert(document.documentElement.scrollWidth <= innerWidth, 'horizontal overflow');
  };
  const type = (id, value) => {
    byId(id).value = value;
    byId(id).dispatchEvent(new Event('input'));
  };
  const waitForResponse = async id => {
    click(id);
    assert(byId('locale').disabled, 'selector disabled during submission');
    while (byId('locale').disabled) await new Promise(resolve => setTimeout(resolve, 30));
  };
  const fetchOriginal = window.fetch;
  const calls = [];
  let fail = false, legacy = false;
  window.fetch = (url, options) => {
    calls.push(JSON.parse(options.body));
    if (fail === 502) return Promise.resolve(new Response(null, { status: 502 }));
    if (fail) return Promise.reject(Error('test network failure'));
    return fetchOriginal(url, options).then(async response => {
      if (!response.ok) return response;
      const reply = await response.json();
      if (legacy) return Response.json({ question: reply.question, board: reply.board });
      return Response.json(reply);
    });
  };
  if (direct === 'detailed') {
    const checkCards = () => {
      const cards = [...byId('cards').children];
      assert(!byId('overview').hidden && cards.length === 2, 'two original options');
      const [a, b] = cards.map(card => card.getBoundingClientRect());
      assert(a.width > 0 && a.top === b.top && a.right <= b.left && b.right <= innerWidth, 'cards side by side');
      assert(document.documentElement.scrollWidth <= innerWidth, 'no horizontal overflow');
      assert(cards.map(c => c.querySelector('h4').textContent).join('|') === '周末上绘画课|在家自学', 'original names');
      assert(cards.map(c => c.querySelectorAll('dd')[1].textContent).join('|') === '每月300元|免费', 'named fees');
      assert(cards.every(c => c.querySelector('dd').textContent === t('unconfirmed')), 'no invented benefits');
      assert(!/两小时|反馈|灵活/.test(byId('cards').textContent), 'no common or desired features assigned');
    };
    type('entry', '我在考虑周末上绘画课还是在家自学：绘画课每月300元，在家自学免费，两种都需要每周两小时。我希望有老师反馈，又在意时间灵活。');
    await waitForResponse('send');
    assert(byId('question').lang === 'zh-CN' && byId('locale').value === 'en', 'original locale path');
    checkCards();
    click('view');
    checkCards();
    click('resume');
    click('edit-priorities');
    type('change', '保留这条偏好');
    click('save');
    checkCards();
    legacy = true;
    type('entry', '我在意老师反馈');
    await waitForResponse('send');
    checkCards();
    legacy = false;
    await waitForResponse('refresh');
    click('other');
    type('entry', 'Quiero saber si hay una clase de prueba y si el horario me conviene antes de decidir.');
    await waitForResponse('send');
    assert(byId('question').lang === 'es' && byId('locale').value === 'en', 'Spanish response in English UI');
    assert(byId('edit-priorities').closest('article').querySelector('p').textContent === '保留这条偏好', 'locked note');
    checkCards();
    click('view');
    checkCards();
    changeLanguage('ko');
    checkCards();
    changeLanguage('zh-CN');
    checkCards();
    return true;
  }
  if (direct === 'drawing') {
    type('entry', '每月300元周末绘画课 vs 免费在家自学，每周两小时');
    await waitForResponse('send');
    assert(byId('question').lang === 'zh-CN' && byId('locale').value === 'en', 'Chinese input in English UI');
    const cards = () => Array.from(byId('cards').querySelectorAll('h4'), h => h.textContent).join('|');
    assert(cards() === '每月300元周末绘画课|免费在家自学', 'explicit options on board without model rows');
    click('view');
    assert(!byId('overview').hidden && byId('cards').children.length === 2, 'same cards in analysis');
    click('resume');
    type('entry', '周末绘画课和在家自学');
    await waitForResponse('send');
    await waitForResponse('choice-0');
    await waitForResponse('unsure');
    assert(byId('question').lang === 'zh-CN' && !byId('scale').hidden, 'unsure keeps Chinese');
    click('other');
    type('entry', 'Quiero saber si hay una clase de prueba y si el horario me conviene antes de decidir.');
    await waitForResponse('send');
    assert(calls.at(-1).auto.source === 'answer' && calls.at(-1).auto.fallback === 'zh-CN', 'language signal from Other');
    assert(byId('question').lang === 'es' && byId('question').textContent.startsWith('¿'), 'Spanish follow-up');
    assert(byId('locale').value === 'en' && cards() === '每月300元周末绘画课|免费在家自学', 'UI and quotes unchanged');
    assert(document.documentElement.scrollWidth <= innerWidth, 'drawing board fits');
    return true;
  }
  for (const [locale, button, privacy, retry] of [
    ['en', 'Build my board', 'local server', 'Retry'],
    ['zh-CN', '生成决策看板', '本地服务器', '重试'],
    ['ko', '보드 만들기', '로컬 서버', '다시 시도']
  ]) {
    changeLanguage(locale);
    assert(byId('send').textContent.includes(button), 'start button');
    assert(byId('privacy').textContent.includes(privacy), 'practice notice');
    assert(byId('retry').textContent === retry, 'retry label');
    assert(byId('entry').validationMessage === t('required'), 'validation');
    assert(byId('locale').labels.length === 1, 'language label');
    assert(!document.body.innerText.includes('undefined'), 'missing copy');
  }
  changeLanguage('zh-CN');
  click('laptop');
  const original = byId('entry').value;
  assert(byId('output').value === 'auto', 'automatic default');
  changeLanguage('en');
  assert(byId('entry').value === original && calls.length === 0, 'example preserved');
  await waitForResponse('send');
  assert(byId('cards').children.length === 2 && !byId('overview').hidden, 'evidence cards');
  assert(byId('question').lang === 'zh-CN' && document.documentElement.lang === 'en', 'auto independent of interface');
  changeLanguage('zh-CN');
  const question = byId('question').textContent;
  assert(question.endsWith('？') && document.activeElement.id === 'question', 'Chinese question and focus');
  click('edit-tradeoffs');
  assert(byId('editor').open && byId('editLabel').textContent === '利弊权衡', 'edit dialog');
  const locked = '我的备注 + 내 메모 + my note';
  type('change', locked);
  click('save');
  assert(byId('overview').hidden, 'stale cards removed');
  type('entry', '서울 or 上海');
  byId('output').value = 'ko';
  changeLanguage('ko');
  assert(calls.length === 1 && byId('entry').value === '서울 or 上海', 'draft survives switch');
  assert(byId('question').textContent === question && byId('question').lang === 'zh-CN', 'old question retained');
  assert(byId('edit-tradeoffs').getAttribute('aria-label').includes('수정'), 'accessible edit label');
  assert(byId('edit-tradeoffs').previousElementSibling.textContent === '잠금 해제', 'lock retained');
  fail = true;
  await waitForResponse('send');
  assert(byId('error').textContent.includes('서버') && !byId('failure').hidden, 'Korean error');
  changeLanguage('en');
  assert(byId('error').textContent.includes('server') && !byId('failure').hidden, 'error relocalized');
  changeLanguage('zh-CN');
  fail = 502;
  await waitForResponse('retry');
  assert(byId('error').textContent.includes('AI 回复'), '502 is distinct from network failure');
  changeLanguage('ko');
  fail = false;
  await waitForResponse('retry');
  const data = calls.at(-1);
  assert(data.locale === 'ko' && data.decision === original && data.turns.length === 1 &&
    data.turns[0].answer === '서울 or 上海' && data.turns[0].question === question, 'mixed-language retry');
  assert(/[가-힣]/.test(byId('question').textContent), 'Korean follow-up');
  click('view');
  assert(byId('fields').querySelector('p').textContent === locked, 'locked analysis preserved');
  changeLanguage('en');
  assert(!byId('review').hidden && calls.length === 4, 'review retained without request');
  click('resume');
  assert(byId('choice-0').lang === 'ko' && byId('compose').hidden, 'localized choices');
  if (direct) {
    const answer = byId('choice-0').textContent;
    byId('choice-0').focus();
    assert(document.activeElement.id === 'choice-0', 'keyboard focus');
    fail = true;
    await waitForResponse('choice-0');
    assert(calls.at(-1).turns.length === 2 && calls.at(-1).turns[1].answer === answer, 'one click submits');
    fail = false;
    await waitForResponse('retry');
    assert(calls.at(-1).turns.length === 2 && calls.at(-1).turns[1].answer === answer, 'one click retry');
    assert(byId('edit-tradeoffs').closest('article').querySelector('p').textContent === locked, 'lock after retry');
    return true;
  }
  click('other');
  assert(document.activeElement.id === 'entry', 'other focus');
  type('entry', 'I want flexible working hours');
  byId('output').value = 'auto';
  await waitForResponse('send');
  assert(calls.at(-1).turns.at(-1).answer === 'I want flexible working hours', 'other submitted');
  assert(byId('question').textContent.startsWith('What'), 'English follow-up');
  await waitForResponse('skip');
  assert(calls.at(-1).turns[2].action === 'skip', 'skip');
  assert(!byId('scale').hidden && byId('useScale').disabled, 'no default slider answer');
  assert(byId('low').textContent === 'Not at all', 'endpoint');
  type('desire', '5');
  await waitForResponse('useScale');
  assert(calls.at(-1).turns[3].answer === 'As much as possible', 'slider answer');
  assert(calls.at(-1).auto.source === 'none', 'structured answer cannot steer language');
  await waitForResponse('unsure');
  assert(calls.at(-1).turns[4].action === 'unsure', 'unsure');
  legacy = true;
  await waitForResponse('refresh');
  assert(byId('structured').hidden && !byId('compose').hidden, 'old response free input');
  assert(document.documentElement.scrollWidth <= innerWidth, 'board overflow');
  return true;
}

// Serve only known public assets from disk. The browser never contacts either
// public host. Use the real Express guard and a mocked model over loopback.
function pagesFixture(send, local) {
  const site = 'https://yuhanzhu.com';
  const api = 'https://yuhanzhu-webs.onrender.com/api/decision';
  const assets = new Map([['/', 'index.html'], ['/decision/', 'decision/index.html']]);
  for (const item of ['assets/css/styles.css', 'assets/js/scripts.js', ...files.map(f => 'decision/' + f)]) {
    assets.set('/' + item, item);
  }
  const requests = [];
  async function intercept({ requestId, request }) {
    const url = new URL(request.url);
    const file = url.origin === site && assets.get(url.pathname);
    let responseCode = 404, headers = {}, body = '';
    if (file) {
      responseCode = 200;
      headers['Content-Type'] = (file.endsWith('.js') ? 'text/javascript' :
        file.endsWith('.css') ? 'text/css' : 'text/html') + '; charset=utf-8';
      body = fs.readFileSync(path.resolve(target, '..', file)).toString('base64');
    } else if (request.url === api) {
      requests.push(request.method);
      const incoming = new Headers(request.headers);
      const pass = {};
      for (const name of ['origin', 'content-type', 'access-control-request-headers', 'access-control-request-method']) {
        if (incoming.has(name)) pass[name] = incoming.get(name);
      }
      const res = await fetch(local + '/api/decision', {
        method: request.method, headers: pass, body: request.postData, redirect: 'error'
      });
      responseCode = res.status;
      headers = Object.fromEntries([...res.headers].filter(([k]) => k.startsWith('access-control-') || k === 'content-type'));
      body = Buffer.from(await res.arrayBuffer()).toString('base64');
    }
    const responseHeaders = Object.entries(headers).map(([name, value]) => ({ name, value }));
    await send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders, body });
  }
  async function check(width) {
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    async function until(condition) {
      for (let i = 0; i < 100; i++) {
        if (await evaluate(condition)) return;
        await new Promise(resolve => setTimeout(resolve, 40));
      }
      throw Error('Timed out checking ' + condition);
    }
    await send('Emulation.setDeviceMetricsOverride', { width, height: 880, deviceScaleFactor: 1, mobile: width === 390 });
    await send('Page.navigate', { url: site + '/' });
    await until('location.pathname === "/" && document.readyState === "complete"');
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
    const count = requests.length;
    if (width === 390) await evaluate('document.querySelector(".menu-icon").click()');
    const link = width === 390 ? '.nav-menu' : '.explore-links';
    const selector = link + ' a[href="decision/"]';
    assert.ok(await evaluate('document.querySelector(' + JSON.stringify(selector) + ').offsetWidth > 0'));
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    await until('location.pathname === "/decision/" && document.readyState === "complete"');
    assert.equal(requests.length, count, 'no API call on load');
    assert.ok(await evaluate('document.getElementById("privacy").innerText.includes("OpenAI")'));
    await evaluate('document.getElementById("job").click(); document.getElementById("send").click()');
    await until('document.getElementById("question").innerText.includes("?")');
    assert.equal(requests.slice(count).filter(method => method === 'POST').length, 1);
    assert.ok(requests.includes('OPTIONS'));
    console.log('Intercepted Pages navigation and Render CORS passed at ' + width + 'px');
  }
  return { intercept, check };
}

async function main() {
  const servers = [];
  const profile = fs.mkdtempSync(path.join(__dirname, '.decision-check-'));
  const chrome = spawn(process.argv[2] || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-first-run', '--disable-background-networking', '--disable-gpu',
      '--user-data-dir=' + profile, '--remote-debugging-pipe'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = once(chrome, 'exit');
  const timeout = setTimeout(() => chrome.kill(), 45000);
  let pages, sessionId, id = 0, buffer = '';
  const callbacks = new Map();
  chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    while (buffer.includes('\0')) {
      const end = buffer.indexOf('\0');
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) {
        callbacks.get(message.id)(message);
        callbacks.delete(message.id);
      }
      if (message.method === 'Fetch.requestPaused') pages.intercept(message.params).catch(() => chrome.kill());
    }
  });
  function send(method, params = {}) {
    return Promise.race([new Promise((resolve, reject) => {
      callbacks.set(++id, msg => msg.error ? reject(msg.error) : resolve(msg.result));
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    }), exited.then(() => { throw Error('Chrome exited before check completed'); })]);
  }
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    for (const width of [1280, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 880, deviceScaleFactor: 1, mobile: width === 390 });
      for (const direct of [false, true, 'drawing', 'detailed']) {
        const server = createDemo().listen(0, '127.0.0.1');
        servers.push(server);
        await once(server, 'listening');
        const url = 'http://127.0.0.1:' + server.address().port + '/decision/practice';
        await send('Page.navigate', { url });
        do {
          await new Promise(resolve => setTimeout(resolve, 60));
        } while (!(await send('Runtime.evaluate', { expression: 'document.readyState === "complete" && !!document.getElementById("locale")' })).result.value);
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
          expression: '(' + checkPage.toString() + ')(' + JSON.stringify(direct) + ')', awaitPromise: true
        });
        if (!result.value) throw Error(exceptionDetails?.exception?.description || 'UI check failed');
      }
      console.log('Decision UI passed at ' + width + 'px');
    }
    const api = createDemo().listen(0, '127.0.0.1');
    servers.push(api);
    await once(api, 'listening');
    pages = pagesFixture(send, 'http://127.0.0.1:' + api.address().port);
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    for (const width of [1280, 390]) await pages.check(width);
  } finally {
    clearTimeout(timeout);
    chrome.kill();
    for (const server of servers) server.close();
    await exited.catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
