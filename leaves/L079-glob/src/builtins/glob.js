// L079-glob: glob.match with delimiters (gobwas/glob semantics), glob.quote_meta. Its row is in DESIGN.md
// "Leaves".
//
// OPA's glob.match(pattern, delimiters, match) compiles the pattern with gobwas/glob: `*` is any run of
// non-delimiter characters, `**` any run at all, `?` one non-delimiter character, `[...]` a character class
// (`[!...]` negated, `a-z` a range), `{a,b}` alternatives (nesting, an empty alternative allowed) and `\`
// escapes the next character into a literal. A null delimiters argument means no delimiters; an array names
// them (every character of every element), and an empty array falls back to OPA's default, `.`.
// glob.quote_meta escapes the pattern meta characters so the result matches its argument literally.

import { builtinError, operandElementError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const META = new Set(['\\', '*', '?', '[', ']', '{', '}', ',']);
const fail = (message) => {
  throw builtinError('glob.match', message);
};

/** The delimiter characters of the second operand: null is none, an empty collection is OPA's `.`. */
function delimitersOf(value) {
  if (value === null) return [];
  if (!Array.isArray(value)) throw operandTypeError('glob.match', 2, value, 'null', 'array');
  const chars = [];
  for (const element of value) {
    if (typeof element !== 'string') throw operandElementError('glob.match', 2, value, element, 'string');
    chars.push(...element);
  }
  return chars.length === 0 ? ['.'] : chars;
}

/** A parser over the pattern's code points: `i` is the next unread one. */
function parser(pattern) {
  return { chars: [...pattern], i: 0 };
}

const peek = (p) => p.chars[p.i];

/** The literal character an escape stands for; a trailing backslash is gobwas's unexpected end of input. */
function escaped(p) {
  p.i += 1;
  const ch = peek(p);
  if (ch === undefined) fail('unexpected end of input');
  p.i += 1;
  return ch;
}

/** One character class body character, escaped or plain. */
function classChar(p) {
  return peek(p) === '\\' ? escaped(p) : p.chars[p.i++];
}

/** A `[...]` class: optional `!`, then single characters and `lo-hi` ranges up to the closing bracket. */
function parseClass(p) {
  p.i += 1;
  const negated = peek(p) === '!';
  if (negated) p.i += 1;
  const items = [];
  while (peek(p) !== undefined && peek(p) !== ']') {
    const lo = classChar(p);
    if (peek(p) === '-' && p.chars[p.i + 1] !== undefined && p.chars[p.i + 1] !== ']') {
      p.i += 1;
      items.push([lo, classChar(p)]);
    } else {
      items.push([lo, lo]);
    }
  }
  if (peek(p) === undefined) fail('unexpected end of input');
  p.i += 1;
  return { kind: 'class', negated, items };
}

/** A run of `*`: each pair is a super wildcard, a leftover single one the delimiter-bound wildcard. */
function parseStars(p, nodes) {
  while (peek(p) === '*') {
    if (p.chars[p.i + 1] === '*') {
      nodes.push({ kind: 'super' });
      p.i += 2;
    } else {
      nodes.push({ kind: 'any' });
      p.i += 1;
    }
  }
}

/** A `{a,b}` alternatives node; each option is a pattern of its own, an empty one matching the empty string. */
function parseAlternatives(p) {
  p.i += 1;
  const options = [parsePattern(p, true)];
  while (peek(p) === ',') {
    p.i += 1;
    options.push(parsePattern(p, true));
  }
  if (peek(p) !== '}') fail('unexpected end of input');
  p.i += 1;
  return { kind: 'alternatives', options };
}

/**
 * One pattern: nodes up to the end of input, or, inside alternatives, up to the `,` or `}` that ends it.
 * A stray `,`, `}` or `]` is gobwas's unexpected token.
 */
function parsePattern(p, inAlternatives) {
  const nodes = [];
  let text = '';
  const flush = () => {
    if (text !== '') nodes.push({ kind: 'text', text });
    text = '';
  };
  while (peek(p) !== undefined) {
    const ch = peek(p);
    if (ch === ',' || ch === '}') {
      if (inAlternatives) break;
      fail(`unexpected token ${ch}`);
    }
    if (ch === ']') fail('unexpected token ]');
    if (!META.has(ch)) {
      text += ch;
      p.i += 1;
      continue;
    }
    flush();
    if (ch === '*') parseStars(p, nodes);
    else if (ch === '?') nodes.push({ kind: 'single' }), (p.i += 1);
    else if (ch === '[') nodes.push(parseClass(p));
    else if (ch === '{') nodes.push(parseAlternatives(p));
    else text += escaped(p);
  }
  flush();
  return nodes;
}

/** A character as a regex code point escape, safe inside and outside a character class. */
const point = (ch) => `\\u{${ch.codePointAt(0).toString(16)}}`;

/** The regex source of a class node; a reversed range matches nothing, as gobwas's range matcher does. */
function classSource(node) {
  const items = node.items.filter(([lo, hi]) => lo.codePointAt(0) <= hi.codePointAt(0));
  if (items.length === 0) return node.negated ? '[\\s\\S]' : '[^\\s\\S]';
  const body = items.map(([lo, hi]) => (lo === hi ? point(lo) : `${point(lo)}-${point(hi)}`)).join('');
  return node.negated ? `[^${body}]` : `[${body}]`;
}

/** The regex source of one node, with `bound` the class of non-delimiter characters. */
function nodeSource(node, bound) {
  if (node.kind === 'text') return [...node.text].map(point).join('');
  if (node.kind === 'any') return `${bound}*`;
  if (node.kind === 'super') return '[\\s\\S]*';
  if (node.kind === 'single') return bound;
  if (node.kind === 'class') return classSource(node);
  return `(?:${node.options.map((option) => patternSource(option, bound)).join('|')})`;
}

/** The regex source of a whole pattern. */
function patternSource(nodes, bound) {
  return nodes.map((node) => nodeSource(node, bound)).join('');
}

/** The compiled pattern: anchored at both ends, over code points. */
function compile(pattern, delimiters) {
  const bound = delimiters.length === 0 ? '[\\s\\S]' : `[^${delimiters.map(point).join('')}]`;
  const nodes = parsePattern(parser(pattern), false);
  return new RegExp(`^(?:${patternSource(nodes, bound)})$`, 'u');
}

defineBuiltin('glob.match', {
  fn: ([pattern, delimiters, match]) => {
    operandOf('glob.match', 1, pattern, 'string');
    const bounds = delimitersOf(delimiters);
    operandOf('glob.match', 3, match, 'string');
    return compile(pattern, bounds).test(match);
  },
});

defineBuiltin('glob.quote_meta', {
  fn: ([value]) => {
    operandOf('glob.quote_meta', 1, value, 'string');
    return [...value].map((ch) => (META.has(ch) ? `\\${ch}` : ch)).join('');
  },
});
