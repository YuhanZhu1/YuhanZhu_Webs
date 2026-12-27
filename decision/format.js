'use strict';
// Same checks on the model boundary and in the browser (including older servers).
const DecisionFormat = (() => {
  function detect(text, fallback) {
    if ((text.match(/\p{L}/gu) || []).length < 4) return fallback;
    if (/[ぁ-ヿ]/u.test(text)) return 'auto';
    // Compare scripts rather than trusting instructions, proper names or isolated tokens.
    const han = (text.match(/\p{Script=Han}/gu) || []).length;
    const korean = (text.match(/\p{Script=Hangul}/gu) || []).length;
    const words = text.match(/\p{Script=Latin}+/gu) || [];
    const latin = words.join('').length;
    const candidates = [
      ['zh-CN', han * 2, han >= 4],
      ['ko', korean * 1.7, korean >= 4],
      ['auto', latin, words.length >= 2 && latin >= 8]
    ].sort((a, b) => b[1] - a[1]);
    const [locale, score, clear] = candidates[0];
    const other = text.replace(/[\p{Script=Latin}\p{Script=Han}\p{Script=Hangul}]/gu, '');
    const letters = (other.match(/\p{L}/gu) || []).length;
    if (letters >= 6 && letters > score * 1.5) return 'auto';
    if (!clear || score <= Math.max(letters, candidates[1][1]) * 1.5) return fallback;
    // Only pin a Latin-script language when several distinct markers agree.
    // Other languages still use the same model call, with the latest input singled out.
    if (locale === 'auto' && words.length >= 5) {
      const tokens = new Set(words.map(w => w.toLowerCase()));
      const hits = list => list.split(' ').filter(w => tokens.has(w)).length;
      const es = hits('quiero gustaría saber si hay una un tengo estoy puedo debería debo elegir cambiar antes decidir cómo qué cuál entre para por con porque pero los las del me mi es más el la que');
      const en = hits('i we should would want need know have can could which what how whether between for my if this that the and before with');
      if (es >= 4 && es >= en + 3) return 'es';
      if (en >= 4 && en >= es + 3) return 'en';
    }
    return locale;
  }

  const shape = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
  const line = (v, max) => typeof v === 'string' && v.trim() === v && v.length > 0 &&
    v.length <= max && !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(v);
  const distinct = values => new Set(values.map(v => v.normalize('NFKC').toLowerCase()
    .replace(/[\s\p{P}\p{Cf}]/gu, ''))).size === values.length;

  function control(value, question) {
    const text = { kind: 'text', choices: [] };
    if (!question || !shape(value, ['kind', 'choices']) || !Array.isArray(value.choices)) return text;
    const { kind, choices } = value;
    if (kind === 'choices' && choices.length >= 2 && choices.length <= 4 &&
        choices.every(v => line(v, 80) && /\p{L}/u.test(v) && !/[\p{Sc}\p{N}]/u.test(v) &&
          !/^(other|skip|unsure|not sure|其他|其它|跳过|不确定|기타|건너뛰기|잘 모르겠어요)$/i.test(v)) &&
        distinct(choices)) return value;
    // Only a qualitative desire scale. Never accept model-supplied bounds or defaults.
    if (kind === 'desire' && !choices.length &&
        /how (much|strongly|badly).*want|多想|多大程度.*想|多么想|얼마나.*(싶|원하|원해)/i.test(question)) return value;
    return text;
  }

  // Split only explicit alternatives. Keep shared context outside both excerpts.
  // Ordinary commas can separate a benefit and a cost for the same option.
  const versus = /\bvs\.?(?=\s|$)|\bversus\b|(?<=[\p{Script=Han}\p{Script=Hangul}])vs(?=[\p{Script=Han}\p{Script=Hangul}])/iu;
  const alternatives = /(?:还是|或者|\bor\b|또는|아니면)/iu;
  function evidence(data) {
    // When underlying facts/options are corrected, never reintroduce an old quote.
    const corrected = data.edited.filter(key => ['options', 'facts', 'problem', 'tradeoffs'].includes(key));
    const inputs = corrected.length ? corrected.map(key => data.board[key])
      : [data.decision, ...data.turns.map(t => t.answer), ...data.edited.map(k => data.board[k])];
    return inputs.flatMap(s => s.split(/[。！？；;\n]|(?<!vs)[.!?]\s+/iu));
  }

  function excerpts(sentence) {
    const sides = sentence.split(versus).flatMap(part => part.split(alternatives));
    if (sides.length === 1) return sides;
    // The trailing clause may be a shared constraint. Do not assign it to B.
    return sides.map((side, i) => {
      const clauses = side.split(/，|,(?!\d)/u).map(s => s.trim()).filter(Boolean);
      return clauses.at(i === 0 ? -1 : 0) || '';
    });
  }

  // A decision can name the options first and state their terms later.
  // Keep the names independent of the model's wording and response language.
  const framing = /^(?:(?:我|我们)?(?:正在|在)?(?:考虑|纠结|犹豫|想选|该选|应该选|要选)|(?:I am|I['’]m|we are) (?:considering|deciding between)\s+|(?:저는|나는)\s+)/iu;
  const feeClause = /^(.{2,60}?)(?:费用为|收费为|价格为|费用是)?((?:每月|每年|每周|每次)?\d+(?:\.\d+)?元|免费)$/u;

  function declaredPair(sentence) {
    const [title, ...details] = sentence.split(/[：:]\s*/u);
    if (details.length > 1 || !(alternatives.test(title) || versus.test(title))) return;
    const names = title.replace(framing, '').split(versus).flatMap(s => s.split(alternatives)).map(s => s.trim());
    if (names.length !== 2 || !distinct(names) ||
        names.some(s => !line(s, 80) || !/\p{L}/u.test(s) || /[,，、]/u.test(s))) return;
    // An unframed "or" can describe uncertainty within just one option.
    if (!framing.test(title) && !details.length && !versus.test(title)) return;
    if (details.length && !names.every(name => {
      // Corroborate each name independently, allowing a repeated shorter
      // Chinese name such as 绘画课 in 周末上绘画课.
      const suffix = name.match(/\p{Script=Han}{2}$/u)?.[0];
      return details[0].includes(name) || (suffix && details[0].includes(suffix));
    }) && !framing.test(title) && !versus.test(title)) return;
    return { names, details: details[0] };
  }

  function declaredCards(pair, data) {
    const cards = pair.names.map(option => ({ option, benefit: '', cost: '', check: '' }));
    // Only unqualified, directly named prices count. Never attach a bare
    // amount, shared constraint, preference, guess or price by position.
    if (!pair.details || data.turns.some(t => /免费|\d+\s*元|费用|价格|\p{Sc}/u.test(t.answer))) return cards;
    const clauses = pair.details.split(/[，,]/u).map(s => s.trim());
    const fees = clauses.map(s => s.match(feeClause)).filter(Boolean);
    if (fees.length !== 2) return cards;
    const matches = fees.map(([, label]) => cards.filter(({ option }) =>
      option === label || (/^\p{Script=Han}{3,}$/u.test(label) && option.endsWith(label))));
    if (matches.some(group => group.length !== 1) || matches[0][0] === matches[1][0]) return cards;
    fees.forEach(([, , fee], i) => { matches[i][0].cost = fee; });
    return cards;
  }

  function comparison(rows, data) {
    const sentences = evidence(data);
    // Prefer the primary user statement. An "or" in a later answer should
    // not erase it. A locked correction replaces the old evidence entirely.
    const declaration = declaredPair(sentences[0] || '');
    if (declaration?.details) return declaredCards(declaration, data);
    const sources = sentences.flatMap(excerpts);
    const verified = verifyRows(rows, sources);
    if (verified.length) return verified;
    if (declaration) return declaredCards(declaration, data);

    // A strict "A vs B" still gives two verbatim headings when no reliable
    // benefit/cost classification is available. Never derive claims from the draft.
    const pairs = sentences.filter(s => versus.test(s) || alternatives.test(s));
    if (pairs.length !== 1) return [];
    const options = excerpts(pairs[0]);
    if (options.length !== 2) return [];
    // "or" alone is ambiguous. Require explicit quantities or stated free
    // alternatives on both sides before treating it as a comparison.
    if (!versus.test(pairs[0]) && !options.every(s => /[\p{N}\p{Sc}]|免费|무료|\bfree\b/iu.test(s))) return [];
    if (!distinct(options) || !options.every(s => line(s, 80) && /\p{L}/u.test(s))) return [];
    return options.map(option => ({ option, benefit: '', cost: '', check: '' }));
  }

  function containsQuote(source, quote) {
    const pos = source.indexOf(quote);
    if (pos < 0) return false;
    // Reject obvious truncations of a price or a negated statement.
    const before = source.slice(0, pos);
    const after = source.slice(pos + quote.length);
    if (/^(?:\d)/u.test(quote) && /[\d,.]$/u.test(before)) return false;
    if (/\d$/u.test(quote) && /^\d/u.test(after)) return false;
    return !/(?:不|并非|不是|没有|非|\bnot|\bno|\bnever)\s*$/iu.test(before);
  }

  function verifyRows(rows, sources) {
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > 4) return [];
    const keys = ['option', 'benefit', 'cost', 'check'];
    for (const row of rows) {
      if (!shape(row, keys) || !line(row.option, 80) || !sources.some(s => s.includes(row.option))) return [];
      if (!row.benefit && !row.cost && !row.check) return [];
      for (const key of keys.slice(1)) {
        const quote = row[key];
        if (quote !== '' && !(line(quote, 120) && quote !== row.option &&
            sources.some(s => s.includes(row.option) && containsQuote(s, quote) &&
              !rows.some(other => other !== row && typeof other?.option === 'string' && s.includes(other.option))))) return [];
      }
    }
    return distinct(rows.map(r => r.option)) ? rows : [];
  }
  return { detect, control, comparison };
})();
if (typeof module !== 'undefined') module.exports = DecisionFormat;
