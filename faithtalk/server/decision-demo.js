// Local, scripted interaction fixture. Never constructs an OpenAI client.
const { createApp } = require('./server');
const { detect } = require('./decision/format');
const scripts = {
  es: {
    questions: [
      '¿Cuáles son las dos opciones que más te interesan?',
      '¿Qué es lo más importante para ti?',
      '¿Qué te llevaría a descartar una opción?',
      '¿Cuánto deseas cambiar tu situación actual?',
      '¿Qué dato te ayudaría más a decidir?',
      '¿Qué tan fácil sería revertir la decisión?'
    ],
    choices: ['Tiempo disponible', 'Flexibilidad económica', 'Oportunidades de aprender'],
    tradeoffs: 'Actuar ahora podría ahorrar tiempo. Esperar podría darte más información.',
    priority: 'Compara a qué renunciarías para proteger esta prioridad: ',
    conditions: 'Esperar podría ayudar si llega nueva información antes del plazo.',
    limit: 'Comprueba si cada opción respeta este límite: ',
    step: 'Anota una duda y quién podría resolverla.',
    reverse: 'Comprueba cómo revertir la decisión antes de comprometerte. Tu nota: '
  },
  en: {
    questions: [
      'Which two options are you weighing most seriously?',
      'What matters most to you in this choice?',
      'What would rule an option out?',
      'How much do you want to change your current situation?',
      'Which missing detail would be most helpful to check?',
      'How easy would it be to reverse the choice?'
    ],
    choices: ['Time available', 'Financial flexibility', 'Room to grow'],
    tradeoffs: 'Acting now may save time. Waiting could let you learn more before committing.',
    priority: 'Compare what you would give up to protect this priority: ',
    conditions: 'Waiting could be useful if new information is available before a deadline.',
    limit: 'Check each option against this limit: ',
    step: 'Write down one unanswered question and who could help verify it.',
    reverse: 'Test how to undo the choice before committing. Your note: '
  },
  'zh-CN': {
    questions: [
      '你最认真考虑的是哪两个方案？',
      '做这个决定时，你最看重什么？',
      '什么情况会让你排除一个方案？',
      '你有多想改变现状？',
      '核实哪条未知信息最有帮助？',
      '如果改变主意，回到原来的状态有多容易？'
    ],
    choices: ['可支配的时间', '财务灵活性', '成长空间'],
    tradeoffs: '现在行动可能节省时间。等一等或许能在做决定前了解更多信息。',
    priority: '为了优先考虑这一点，比较一下各方案需要放弃什么。你看重的是：',
    conditions: '如果截止日期前能获得新信息，等待可能有帮助。',
    limit: '逐一检查各个方案能否满足这个条件：',
    step: '写下一个尚未解决的问题，以及可以帮你核实的人。',
    reverse: '做决定前，先试试如何撤销这个选择。你的备注：'
  },
  ko: {
    questions: [
      '가장 진지하게 고려하는 두 가지 선택지는 무엇인가요?',
      '이번 결정에서 가장 중요한 것은 무엇인가요?',
      '어떤 조건이라면 선택지에서 제외하겠어요?',
      '지금 상황을 얼마나 바꾸고 싶으세요?',
      '아직 모르는 정보 중 무엇을 확인하면 가장 도움이 될까요?',
      '선택을 되돌리기는 얼마나 쉬울까요?'
    ],
    choices: ['여유 시간', '경제적 여유', '성장 가능성'],
    tradeoffs: '지금 행동하면 시간을 아낄 수 있습니다. 기다리면 결정하기 전에 더 알아볼 수 있습니다.',
    priority: '다음 우선순위를 지키기 위해 각 선택지에서 무엇을 포기해야 할지 비교해 보세요. ',
    conditions: '기한 전에 새 정보를 얻을 수 있다면 기다리는 것이 도움이 될 수 있습니다.',
    limit: '각 선택지가 다음 조건을 충족하는지 확인하세요. ',
    step: '아직 답을 모르는 질문 한 가지와 확인을 도와줄 사람을 적어 보세요.',
    reverse: '결정하기 전에 선택을 되돌릴 방법을 시험해 보세요. 내 메모: '
  }
};
// Exact excerpts from the laptop example, shown only when provided in the decision.
const examples = {
  en: [
    ['Repair', 'costs less', 'takes a week'],
    ['Replacement', 'available today', 'costs more']
  ],
  'zh-CN': [
    ['维修笔记本', '更便宜', '要等一周'],
    ['换新', '今天就能用', '花费更高']
  ],
  ko: [
    ['노트북 수리', '저렴', '일주일 걸립니다'],
    ['새 제품', '오늘 받을 수 있', '더 비쌉니다']
  ]
};
function mockReply({ decision, turns, complete, locale = 'en', auto }) {
  if (locale === 'auto') {
    const input = auto.source === 'decision' ? decision : auto.source === 'answer' ? turns.at(-1).answer : '';
    locale = detect(input, auto.fallback);
    if (locale === 'auto' || !scripts[locale]) locale = 'en';
  }
  const example = Object.values(examples).find(rows => rows.flat().every(part => decision.includes(part)));
  const comparison = example ? example.map(([option, benefit, cost]) => ({ option, benefit, cost, check: '' })) : [];
  const s = scripts[locale];
  const answer = i => turns[i]?.answer || '';
  const board = {
    problem: decision.slice(0, 500), options: answer(0), priorities: answer(1), bottomLines: answer(2),
    facts: answer(3), assumptions: '', unknowns: [
      ...turns.map((t, i) => t.action === 'answer' ? '' : s.questions[i]), answer(4)
    ].filter(Boolean).join('\n'),
    tradeoffs: answer(1) ? s.priority + answer(1) : s.tradeoffs,
    conditions: answer(2) ? s.limit + answer(2) : s.conditions,
    nextStep: answer(5) ? s.reverse + answer(5) : s.step
  };
  for (const key in board) board[key] = board[key].slice(0, 600);
  const kind = complete ? 'text' : turns.length === 1 ? 'choices' : turns.length === 3 ? 'desire' : 'text';
  return { language: locale, question: complete ? '' : s.questions[turns.length], board,
    control: { kind, choices: kind === 'choices' ? s.choices : [] }, comparison };
}
function createDemo() {
  const app = createApp({ chat: { completions: { async create(options) {
    const data = JSON.parse(options.messages[1].content);
    await new Promise(resolve => setTimeout(resolve, 350));
    return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(mockReply(data)) } }] };
  } } } });
  app.get('/decision/practice', (req, res) => res.sendFile(__dirname + '/decision/index.html'));
  return app;
}
if (require.main === module) {
  createDemo().listen(3187, '127.0.0.1', () => console.log('Practice at http://127.0.0.1:3187/decision/practice'));
}
module.exports = { mockReply, createDemo };
