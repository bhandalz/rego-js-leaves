// L073-re2: The RE2 engine, Go's regexp syntax and leftmost-first matching, regex.match,
// regex.is_valid. Its row is in DESIGN.md "Leaves".
//
// OPA compiles patterns with Go's regexp (RE2 syntax, leftmost-first like Perl). re2/translate.js
// parses that syntax and emits an equivalent JS RegExp; the differences it bridges are listed there.
// compileRegex is the shared export the regex leaves below this one (find, split, replace, template,
// globs) build on: it returns {pattern, groupNames, exec(text, from)} where exec finds the leftmost
// match at or after code-unit offset `from` and reports it as
//   {index, end, text, groups: [{index, end, text} | null, ...], names: {name: group | null}}
// (groups in capture order, null for a group that did not participate), or null for no match.
// A pattern Go refuses throws a RegoError (eval_builtin_error) whose message is Go's parse message.
//
// Builtin behaviour (OPA topdown/builtins.go):
// - regex.match(pattern, value): both operands must be strings (eval_type_error otherwise); an
//   invalid pattern is an eval_builtin_error `regex.match: error parsing regexp: ...`, which the
//   evaluator leaves undefined unless strict.
// - regex.is_valid(pattern): false for a non-string operand or an invalid pattern, true otherwise;
//   it never throws.

import { CODES, regoError } from '../core/errors.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { RegexParseError, translateRegex } from './re2/translate.js';

/** The compiled RE2 program of `pattern`, or a RegoError of Go's parse message. */
export function compileRegex(pattern) {
  let translated;
  try {
    translated = translateRegex(pattern);
  } catch (e) {
    if (e instanceof RegexParseError) throw regoError(CODES.evalBuiltin, e.message);
    throw e;
  }
  let re;
  try {
    re = new RegExp(translated.source, 'dgu');
  } catch (e) {
    // A pattern the translator accepted but JS refuses: report it as a Go parse failure rather
    // than leaking a JS SyntaxError (which would read as an internal error in a case).
    throw regoError(CODES.evalBuiltin, `error parsing regexp: ${e.message}: \`${pattern}\``);
  }
  const { groupNames } = translated;
  return {
    pattern,
    groupNames,
    exec(text, from = 0) {
      re.lastIndex = Math.max(0, from);
      const m = re.exec(text);
      if (!m) return null;
      const groups = [];
      const names = {};
      for (let i = 1; i < m.length; i++) {
        const span = m.indices[i];
        const g = span ? { index: span[0], end: span[1], text: m[i] } : null;
        groups.push(g);
        if (groupNames[i - 1]) names[groupNames[i - 1]] = g;
      }
      return { index: m.index, end: m.index + m[0].length, text: m[0], groups, names };
    },
  };
}

defineBuiltin('regex.match', {
  fn: ([pattern, value]) => {
    operandOf('regex.match', 1, pattern, 'string');
    operandOf('regex.match', 2, value, 'string');
    let compiled;
    try {
      compiled = compileRegex(pattern);
    } catch (e) {
      throw builtinError('regex.match', e.message);
    }
    return compiled.exec(value) !== null;
  },
});

defineBuiltin('regex.is_valid', {
  fn: ([pattern]) => {
    if (typeof pattern !== 'string') return false;
    try {
      compileRegex(pattern);
      return true;
    } catch {
      return false;
    }
  },
});
