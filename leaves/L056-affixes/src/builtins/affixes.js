// L056-affixes: startswith, endswith, strings.any_prefix_match, strings.any_suffix_match. Its row is in DESIGN.md
// "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go): builtinStartsWith/builtinEndsWith are Go strings.HasPrefix/HasSuffix over the
// two string operands; an empty affix always matches. builtinAnyPrefixMatch/builtinAnySuffixMatch take, on each
// side, a string or an array/set of strings, and answer whether some string on the left starts (ends) with some
// string on the right. Both operands are read whole before any matching: a non-string element anywhere refuses the
// call even when an earlier pair already matched (OPA reads each operand into a []string first, in
// getStringSliceArg). Operand refusals are eval_type_error in OPA's words: a wrong operand type is
// `operand <pos> must be one of {string, set, array} but got <type>`, a wrong element is
// `operand <pos> must be array of strings but got array containing <type>` (likewise set).

import { operandElementError, operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoSet } from '../core/value.js';

/** One any_*_match operand as a list of strings, refusing anything else in OPA's words. */
function stringsOf(name, pos, value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value) || value instanceof RegoSet) {
    const items = [...value];
    for (const item of items) {
      if (typeof item !== 'string') throw operandElementError(name, pos, value, item, 'string');
    }
    return items;
  }
  throw operandTypeError(name, pos, value, 'string', 'set', 'array');
}

function anyMatch(name, [a, b], matches) {
  const left = stringsOf(name, 1, a);
  const right = stringsOf(name, 2, b);
  return left.some((s) => right.some((affix) => matches(s, affix)));
}

defineBuiltin('startswith', {
  fn: ([s, prefix]) => operandOf('startswith', 1, s, 'string').startsWith(operandOf('startswith', 2, prefix, 'string')),
});
defineBuiltin('endswith', {
  fn: ([s, suffix]) => operandOf('endswith', 1, s, 'string').endsWith(operandOf('endswith', 2, suffix, 'string')),
});
defineBuiltin('strings.any_prefix_match', {
  fn: (args) => anyMatch('strings.any_prefix_match', args, (s, p) => s.startsWith(p)),
});
defineBuiltin('strings.any_suffix_match', {
  fn: (args) => anyMatch('strings.any_suffix_match', args, (s, p) => s.endsWith(p)),
});
