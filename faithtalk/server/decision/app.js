'use strict';
const $ = id => document.getElementById(id);
const fields = ['problem', 'options', 'priorities', 'bottomLines', 'facts', 'assumptions',
  'unknowns', 'tradeoffs', 'conditions', 'nextStep'];
const entry = $('entry');
const selector = $('locale');
const endpoint = DecisionEndpoint.resolve(location.origin);
const demo = DecisionEndpoint.loopback(location.origin) && location.pathname === '/decision/practice';
let decision = '', board = null, turns = [], question = '', reviewing = false;
let pending, failedAction, editKey, errorKey, boardLocale;
const output = $('output');
let control = { kind: 'text', choices: [] }, comparison = [], custom = false;
const edited = new Set();
const t = key => messages[key][languages.indexOf(selector.value)];

function localize() {
  document.documentElement.lang = selector.value;
  document.title = t('brand') + ' · ' + t('title') + t('emphasis');
  for (const id of ['brand', 'language', 'outputLabel', 'auto', 'other', 'compareTitle', 'useScale', 'degree', 'switchNote', 'memory', 'reset', 'demo', 'title', 'emphasis',
    'introText', 'exampleTitle', 'job', 'move', 'laptop', 'weekend', 'jump', 'unsure', 'skip', 'view',
    'analysis', 'reviewTitle', 'reviewText', 'resume', 'heading', 'retry', 'cancel', 'save']) {
    $(id).textContent = t(id);
  }
  $('demo').hidden = !demo;
  $('privacy').textContent = t(demo ? 'practicePrivacy' : 'privacy');
  $('boardText').textContent = t(demo ? 'practiceBoard' : 'boardText');
  $('editNote').textContent = t(demo ? 'practiceEdit' : 'editNote');
  $('hint').textContent = t(demo ? 'practiceHint' : 'hint');
  $('label').textContent = t(board ? 'answer' : 'label');
  entry.placeholder = t(board ? 'short' : 'placeholder');
  entry.setCustomValidity(entry.value.trim() ? '' : t('required'));
  if (errorKey) $('error').textContent = t(errorKey);
  if (board) {
    $('progress').textContent = t('progress').replace('{n}', turns.length + 1);
    $('question').lang = boardLocale;
    renderBoard();
    renderControl();
  }
  busy(false);
}
selector.onchange = localize;

function count() {
  $('count').textContent = entry.value.length + ' / ' + entry.maxLength;
  entry.setCustomValidity(entry.value.trim() ? '' : t('required'));
  $('failure').hidden = true;
}
entry.oninput = count;
for (const button of $('examples').querySelectorAll('button')) {
  button.onclick = () => {
    entry.value = button.textContent;
    count();
    entry.focus();
  };
}

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function updateScale() {
  const level = Number($('desire').value);
  const labels = t('levels');
  $('low').textContent = labels[1];
  $('high').textContent = labels[5];
  $('chosen').textContent = labels[level];
  $('desire').setAttribute('aria-valuetext', labels[level]);
  $('useScale').disabled = !level || Boolean(pending);
}

function renderControl() {
  const free = control.kind === 'text';
  $('structured').hidden = free;
  $('compose').hidden = !free && !custom;
  entry.disabled = $('compose').hidden;
  $('other').setAttribute('aria-expanded', String(custom));
  $('quick').replaceChildren();
  $('scale').hidden = control.kind !== 'desire';
  if (control.kind === 'choices') {
    $('quick').append(node('small', t('quickHint')));
    control.choices.forEach((label, i) => {
      const button = node('button', label);
      button.type = 'button';
      button.lang = boardLocale;
      button.id = 'choice-' + i;
      button.onclick = () => quickAnswer(label);
      $('quick').append(button);
    });
  }
  updateScale();
}
function quickAnswer(label) {
  if (entry.value.trim() && !confirm(t('discard'))) return;
  request('answer', label);
}
$('other').onclick = () => {
  custom = true;
  $('compose').hidden = false;
  entry.disabled = false;
  $('other').setAttribute('aria-expanded', 'true');
  entry.focus();
};
$('desire').oninput = () => { updateScale(); $('failure').hidden = true; };
$('useScale').onclick = () => {
  const level = Number($('desire').value);
  if (level) quickAnswer(t('levels')[level]);
};

function renderComparison() {
  $('overview').hidden = !comparison.length;
  $('cards').replaceChildren();
  for (const row of comparison) {
    const card = document.createElement('section');
    const list = document.createElement('dl');
    for (const key of ['benefit', 'cost', 'check']) {
      list.append(node('dt', t(key)), node('dd', row[key] || t('unconfirmed')));
    }
    card.append(node('h4', row.option), list);
    $('cards').append(card);
  }
}

function renderBoard() {
  renderComparison();
  const keys = reviewing
    ? ['tradeoffs', 'conditions', 'nextStep', 'unknowns', ...fields.slice(0, 6)]
    : fields.slice();
  $('fields').replaceChildren();
  for (const key of keys) {
    const article = document.createElement('article');
    article.dataset.field = key;
    const line = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = t(key);
    line.append(title);
    const edit = document.createElement('button');
    if (edited.has(key)) {
      const unlock = document.createElement('button');
      unlock.textContent = t('unlock');
      unlock.setAttribute('aria-label', t('unlockLabel').replace('{field}', t(key)));
      unlock.onclick = () => {
        edited.delete(key);
        unlock.remove();
        edit.focus();
      };
      line.append(unlock);
    }
    edit.textContent = t('edit');
    edit.id = 'edit-' + key;
    edit.setAttribute('aria-label', t('editLabel').replace('{field}', t(key)));
    edit.onclick = () => {
      editKey = key;
      $('editLabel').textContent = t(key);
      $('change').value = board[key];
      $('change').setCustomValidity('');
      $('editor').showModal();
    };
    line.append(edit);
    const lines = board[key].split(/\r?\n/).filter(s => s.trim());
    const value = lines.length > 1 ? document.createElement('ul') : node('p', board[key].trim() || t('empty'));
    if (lines.length > 1) for (const item of lines) value.append(node('li', item));
    if (board[key].trim() && !edited.has(key)) value.lang = boardLocale;
    if (!board[key].trim()) value.className = 'empty';
    article.append(line, value);
    $('fields').append(article);
  }
}

$('cancel').onclick = () => $('editor').close();
$('change').oninput = () => $('change').setCustomValidity('');
$('editForm').onsubmit = event => {
  event.preventDefault();
  const value = $('change').value.trim();
  if (editKey === 'problem' && !value) {
    $('change').setCustomValidity(t('keepProblem'));
    return $('change').reportValidity();
  }
  board[editKey] = value;
  edited.add(editKey);
  // Clear stale quotes after evidence changes, but keep independent option
  // cards visible when the user only updates a preference or next step.
  if (['options', 'facts', 'problem', 'tradeoffs'].includes(editKey)) comparison = [];
  $('editor').close();
  renderBoard();
  $('edit-' + editKey).focus();
};

function display(review) {
  reviewing = review;
  $('failure').hidden = true;
  $('layout').className = 'active';
  $('intro').hidden = $('examples').hidden = $('memory').hidden = true;
  $('asking').hidden = $('actions').hidden = $('board').hidden = $('reset').hidden = false;
  $('form').hidden = review;
  $('review').hidden = !review;
  $('resume').hidden = !question;
  $('question').textContent = question;
  entry.maxLength = 800;
  count();
  localize();
  $(review ? 'reviewTitle' : 'question').focus();
  window.scrollTo(0, 0);
}

function busy(on) {
  $('layout').querySelectorAll('button,textarea').forEach(el => el.disabled = on);
  $('layout').setAttribute('aria-busy', String(on));
  selector.disabled = output.disabled = on;
  entry.disabled = on || $('compose').hidden;
  $('desire').disabled = on;
  updateScale();
  if (on) $('send').textContent = t('working');
  else $('send').textContent = t(!board ? 'build' : turns.length === 5 ? 'finish' : 'next');
  $('refresh').textContent = t(on ? 'updating' : 'refresh');
  $('status').textContent = on ? t(board ? 'updateStatus' : 'buildStatus') : '';
  $('reset').hidden = !on && !board;
}

async function request(action, quick) {
  if (pending) return;
  const next = turns.slice();
  if (['answer', 'skip', 'unsure'].includes(action)) {
    next.push({ question, action, answer: action === 'answer' ? (quick ?? entry.value.trim()) : '' });
  }
  const locale = output.value;
  const data = { decision: decision || entry.value.trim(), turns: next, board,
    edited: [...edited], complete: next.length === 6 };
  data.locale = locale;
  if (locale === 'auto') data.auto = {
    fallback: boardLocale || selector.value,
    source: !board ? 'decision' : action === 'answer' && quick === undefined ? 'answer' : 'none'
  };
  $('failure').hidden = true;
  const controller = pending = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  busy(true);
  try {
    if (!endpoint) throw 403;
    const response = await fetch(endpoint, {
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data), signal: controller.signal
    });
    if (response.status === 429 && Number(response.headers.get('Retry-After')) > 60) throw 'dailyLimit';
    if (!response.ok) throw response.status;
    const result = await response.json();
    if (!result?.board || !fields.every(k => typeof result.board[k] === 'string') ||
        typeof result.question !== 'string') throw Error();
    decision = data.decision;
    turns = next;
    boardLocale = result.language || (locale === 'auto' ? data.auto.fallback : locale);
    control = DecisionFormat.control(result.control, result.question);
    comparison = DecisionFormat.comparison(result.comparison, data);
    custom = false;
    $('desire').value = '0';
    for (const key of edited) result.board[key] = board[key];
    board = result.board;
    question = result.question;
    entry.value = '';
    display(reviewing || data.complete);
  } catch (code) {
    failedAction = { action, quick };
    $('failure').hidden = false;
    errorKey = code === 403 ? 'originError' : code === 'dailyLimit' ? 'dailyLimit'
      : code === 429 ? 'limit' : controller.signal.aborted || code === 504 ? 'timeout'
      : code === 400 || code === 413 ? 'invalid' : code === 502 ? 'service' : 'failed';
    $('error').textContent = t(errorKey);
  } finally {
    clearTimeout(timer);
    pending = null;
    busy(false);
    if (!$('failure').hidden) $('retry').focus();
  }
}
$('form').onsubmit = event => {
  event.preventDefault();
  count();
  if (entry.reportValidity()) request(board ? 'answer' : 'start');
};
$('skip').onclick = () => request('skip');
$('unsure').onclick = () => request('unsure');
$('retry').onclick = () => request(failedAction.action, failedAction.quick);
$('refresh').onclick = () => {
  if (!entry.value.trim() || confirm(t('discard'))) request('refresh');
};
$('view').onclick = () => display(true);
$('resume').onclick = () => display(false);
$('reset').onclick = () => {
  if (confirm(t('clear'))) {
    pending?.abort();
    location.reload();
  }
};
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

localize();
