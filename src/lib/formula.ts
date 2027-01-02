// The scan path's formula language: a small parser, so a formula can come from someone
// else's patch and still only do arithmetic (PLAN 2 and 14a, roadmap 1.23). The language is
// written down in docs/formula-grammar.md, which the native core follows too: change both
// together, with scripts/fixtures/formula-cases.json.
//
// Every formula means what it means in JavaScript, to the last bit. There are no loops, no
// assignments and nothing to reach but five numbers and the functions below, so a formula
// always finishes, in time that goes with its length.

export type Formula = (t: number, i: number, n: number, w: number, h: number) => number;

/** What is wrong with a formula, in words for the person who typed it, with no full stop. */
export class FormulaError extends Error {}

export const MAX_LENGTH = 2000; // characters; also the longest a saved patch holds
export const MAX_DEPTH = 100;

/** `Math.` functions, with the fewest and most numbers each takes. */
export const FORMULA_FUNCTIONS = {
  sin: [1, 1], cos: [1, 1], tan: [1, 1], asin: [1, 1], acos: [1, 1], atan: [1, 1], atan2: [2, 2],
  sinh: [1, 1], cosh: [1, 1], tanh: [1, 1], asinh: [1, 1], acosh: [1, 1], atanh: [1, 1],
  exp: [1, 1], expm1: [1, 1], log: [1, 1], log1p: [1, 1], log2: [1, 1], log10: [1, 1],
  sqrt: [1, 1], cbrt: [1, 1], pow: [2, 2], hypot: [1, Infinity],
  abs: [1, 1], sign: [1, 1], floor: [1, 1], ceil: [1, 1], round: [1, 1], trunc: [1, 1],
  min: [1, Infinity], max: [1, Infinity], random: [0, 0],
} as const satisfies Partial<Record<keyof Math, readonly [number, number]>>;

/** `Math.` constants. */
export const FORMULA_CONSTANTS = {
  PI: Math.PI, E: Math.E, SQRT2: Math.SQRT2, SQRT1_2: Math.SQRT1_2,
  LN2: Math.LN2, LN10: Math.LN10, LOG2E: Math.LOG2E, LOG10E: Math.LOG10E,
} as const;

const VARIABLES: Record<string, Formula> = {
  t: t => t, i: (_t, i) => i, n: (_t, _i, n) => n, w: (_t, _i, _n, w) => w, h: (_t, _i, _n, _w, h) => h,
};
// `in` and plain lookups would also find `constructor` and the rest of Object.prototype.
const has = <T extends object>(table: T, name: string): name is Extract<keyof T, string> =>
  Object.prototype.hasOwnProperty.call(table, name);

/** A piece of a formula. `truth` marks one that says yes (1) or no (0), such as `i < 3`. */
interface Part { run: Formula; truth: boolean }
type Join = (a: Formula, b: Formula) => Formula;

const number = (run: Formula): Part => ({ run, truth: false });

/** Operators between two parts, loosest first; those in a row are worked left to right. */
const LEVELS: Record<string, Join>[] = [
  { '||': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) || b(t, i, n, w, h) },
  { '&&': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) && b(t, i, n, w, h) },
  {
    '==': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) === b(t, i, n, w, h)),
    '!=': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) !== b(t, i, n, w, h)),
  },
  {
    '<': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) < b(t, i, n, w, h)),
    '>': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) > b(t, i, n, w, h)),
    '<=': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) <= b(t, i, n, w, h)),
    '>=': (a, b) => (t, i, n, w, h) => +(a(t, i, n, w, h) >= b(t, i, n, w, h)),
  },
  {
    '+': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) + b(t, i, n, w, h),
    '-': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) - b(t, i, n, w, h),
  },
  {
    '*': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) * b(t, i, n, w, h),
    '/': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) / b(t, i, n, w, h),
    '%': (a, b) => (t, i, n, w, h) => a(t, i, n, w, h) % b(t, i, n, w, h),
  },
];
LEVELS[2]['==='] = LEVELS[2]['=='];
LEVELS[2]['!=='] = LEVELS[2]['!='];

const SPACE = /[ \t\r\n\u00a0]*/y;
const NUMBER = /(?:(?:0|[1-9]\d*)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/y;
const NAME = /[A-Za-z_$][\w$]*/y;
const SIGN = /\*\*|[=!]==?|[<>]=|&&|\|\||[-+*/%<>!?:(),;.]/y;
// Signs JavaScript has and formulas don't, read whole so the message can name them.
const FOREIGN = /\+\+|--|<<|>>>?|=>|\?\?|[-+*/%]=|\/[/*]|&(?!&)|\|(?!\|)|=(?!=)|[\^~]/y;

interface Token { kind: 'number' | 'name' | 'sign' | 'end'; text: string }

const quote = (s: string) => `“${s.length > 24 ? `${s.slice(0, 24)}…` : s}”`;

function tokens(text: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  const take = (r: RegExp) => {
    r.lastIndex = at;
    const m = r.exec(text)?.[0] ?? '';
    at += m.length;
    return m;
  };
  for (;;) {
    take(SPACE);
    if (at >= text.length) break;
    const start = at;
    let s: string;
    if ((s = take(NUMBER))) {
      if (/[\w$.]/.test(text[at] ?? '')) {
        const rest = s + /^[\w$.]*/.exec(text.slice(at))![0]; // from its end: “1e+0a” has a sign in it
        throw new FormulaError(/^[\d.]+[A-Za-z]$/.test(rest)
          ? `${quote(rest)} needs a sign: ${s} * ${rest.slice(s.length)}`
          : `${quote(rest)} isn't a number`);
      }
      out.push({ kind: 'number', text: s });
    } else if ((s = take(NAME))) out.push({ kind: 'name', text: s });
    else if ((s = take(FOREIGN))) {
      throw new FormulaError(s === '^' ? 'For a power, write ** in place of “^”'
        : s === '=' ? 'To compare, write == in place of “=”'
        : `${quote(s)} isn't used in formulas`);
    } else if ((s = take(SIGN))) out.push({ kind: 'sign', text: s });
    else throw new FormulaError(`${quote(String.fromCodePoint(text.codePointAt(at)!))} isn't used in formulas`);
  }
  out.push({ kind: 'end', text: '' });
  return out;
}

/** Text to a function, or a FormulaError saying what to put right. */
export function parseFormula(text: string): Formula {
  if (text.length > MAX_LENGTH) throw new FormulaError(`The formula is too long (${MAX_LENGTH} characters at most)`);
  const list = tokens(text);
  let at = 0, depth = 0;
  if (list[0].kind === 'end') throw new FormulaError('The formula is empty');

  const next = () => list[at];
  const is = (sign: string) => next().kind === 'sign' && next().text === sign;
  const skip = (sign: string) => is(sign) && !!++at;
  const lost = (): never => {
    const { kind, text: s } = next();
    if (kind === 'end') throw new FormulaError('The formula stops before it is finished');
    throw new FormulaError(at ? `${quote(s)} can't come after ${quote(list[at - 1].text)}` : `A formula can't start with ${quote(s)}`);
  };
  const need = (sign: string) => {
    if (skip(sign)) return;
    if (next().kind === 'end') throw new FormulaError(`A ${quote(sign)} is missing at the end`);
    lost();
  };
  /** Reads something inside something else, which can only go so deep. */
  const inside = <T>(read: () => T): T => {
    if (++depth > MAX_DEPTH) throw new FormulaError(`The formula is nested too deep (${MAX_DEPTH} levels at most)`);
    const part = read();
    depth--;
    return part;
  };

  const choice = (): Part => {
    const test = level(0);
    if (!skip('?')) return test;
    const yes = inside(choice);
    need(':');
    const no = inside(choice);
    const [c, a, b] = [test.run, yes.run, no.run];
    return {
      run: (t, i, n, w, h) => (c(t, i, n, w, h) ? a(t, i, n, w, h) : b(t, i, n, w, h)),
      truth: yes.truth || no.truth,
    };
  };

  const level = (k: number): Part => {
    if (k === LEVELS.length) return signed();
    let left = level(k + 1);
    while (next().kind === 'sign' && has(LEVELS[k], next().text)) {
      const join = LEVELS[k][list[at++].text], right = level(k + 1);
      left = { run: join(left.run, right.run), truth: k < 2 ? left.truth || right.truth : k < 4 };
    }
    return left;
  };

  const signed = (): Part => {
    const sign = next().text, signs = () => is('-') || is('+') || is('!');
    if (!signs()) return power();
    at++;
    const { run } = inside(() => (signs() ? signed() : single()));
    if (is('**')) throw new FormulaError(`Before **, put the ${quote(sign)} and its number in brackets`);
    if (sign === '-') return number((t, i, n, w, h) => -run(t, i, n, w, h));
    if (sign === '+') return number(run);
    return { run: (t, i, n, w, h) => +!run(t, i, n, w, h), truth: true };
  };

  const power = (): Part => {
    const base = single();
    if (!skip('**')) return base;
    const a = base.run, b = inside(signed).run;
    return number((t, i, n, w, h) => a(t, i, n, w, h) ** b(t, i, n, w, h));
  };

  const single = (): Part => {
    const { kind, text: s } = next();
    if (skip('(')) {
      const part = inside(choice);
      need(')');
      return part;
    }
    if (kind === 'number') {
      at++;
      const v = Number(s);
      return number(() => v);
    }
    if (kind !== 'name') return lost();
    at++;
    if (has(VARIABLES, s)) return number(VARIABLES[s]);
    if (s === 'Math') return fromMath();
    if (has(FORMULA_FUNCTIONS, s) || has(FORMULA_CONSTANTS, s)) throw new FormulaError(`Write Math.${s} in place of ${quote(s)}`);
    throw new FormulaError(`${quote(s)} isn't a name formulas know. They have t, i, n, w, h and Math`);
  };

  const fromMath = (): Part => {
    if (!skip('.') || next().kind !== 'name') throw new FormulaError('After “Math” comes a dot and a name, as in Math.sin(t)');
    const name = list[at++].text;
    if (has(FORMULA_CONSTANTS, name)) {
      const v = FORMULA_CONSTANTS[name];
      return number(() => v);
    }
    if (!has(FORMULA_FUNCTIONS, name)) throw new FormulaError(`Formulas have no ${quote(`Math.${name}`)}`);
    if (!skip('(')) throw new FormulaError(`Math.${name} needs brackets after it, as in Math.${name}(${name === 'random' ? '' : 't'})`);
    const args: Formula[] = [];
    if (!is(')')) do args.push(inside(choice).run); while (skip(','));
    need(')');
    const [min, max] = FORMULA_FUNCTIONS[name];
    if (args.length < min || args.length > max) {
      const count = min === 0 ? 'no numbers' : `${min} number${min > 1 ? 's' : ''}`;
      throw new FormulaError(`Math.${name} takes ${max > min ? 'at least ' : ''}${count}, not ${args.length}`);
    }
    // Looked up when it runs, as JavaScript would.
    const call = Math as unknown as Record<string, (...v: number[]) => number>;
    const [a, b] = args;
    if (args.length === 0) return number(() => call[name]());
    if (args.length === 1) return number((t, i, n, w, h) => call[name](a(t, i, n, w, h)));
    if (args.length === 2) return number((t, i, n, w, h) => call[name](a(t, i, n, w, h), b(t, i, n, w, h)));
    return number((t, i, n, w, h) => call[name](...args.map(f => f(t, i, n, w, h))));
  };

  const whole = choice();
  skip(';');
  if (next().kind !== 'end') lost();
  if (whole.truth) throw new FormulaError('This gives yes or no, not a position. Try it as a choice: i < 3 ? w/2 : w');
  return whole.run;
}
