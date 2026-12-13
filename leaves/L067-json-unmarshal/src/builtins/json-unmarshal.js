// L067-json-unmarshal: json.unmarshal, json.is_valid, Go's messages for a bad text. Its row is in DESIGN.md
// "Leaves".
//
// OPA's builtinJSONUnmarshal (v1/topdown/builtins.go) decodes the string with Go's encoding/json (UseNumber, via
// util.UnmarshalJSON) and converts with ast.InterfaceToValue: numbers keep their text exactly (1e400 and a
// 40-digit integer survive), a repeated object key's last value stands, a lone surrogate escape reads as U+FFFD.
// core/json.js's parseJSON is exactly that reading. A bad text is an eval_builtin_error carrying Go's SyntaxError
// message ("json.unmarshal: invalid character 'x' looking for beginning of value"); json-unmarshal/go-json.js
// words those. A number whose exponent is beyond the supported range (1e40000, 1e2147483648) is likewise a
// builtin error, so undefined unless strict; 1e400 is fine. json.is_valid is Go's json.Valid: false for a bad
// text and for a non-string operand alike, never an error.

import { parseJSON } from '../core/json.js';
import { RegoNumber } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoObject, typeName } from '../core/value.js';
import { validateJSON } from './json-unmarshal/go-json.js';

// The largest exponent magnitude (and digit count) a number in the text may carry.
const MAX_EXPONENT = 32768n;

function exponentTooLarge(root) {
  const stack = [root];
  while (stack.length > 0) {
    const value = stack.pop();
    if (value instanceof RegoNumber) {
      const m = /^-?([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(value.text);
      const digits = m[1].length + (m[2] ?? '').length;
      const exp = m[3] === undefined ? 0n : BigInt(m[3]);
      if (BigInt(digits) > MAX_EXPONENT || exp > MAX_EXPONENT || exp < -MAX_EXPONENT) return true;
    } else if (Array.isArray(value)) stack.push(...value);
    else if (value instanceof RegoObject) {
      for (const [k, v] of value.entries()) stack.push(k, v);
    }
  }
  return false;
}

// unmarshal(name, text): the value of the JSON `text`; throws the eval_builtin_error of the builtin `name`.
export function unmarshal(name, text) {
  let bad = null;
  try {
    bad = validateJSON(text);
  } catch (err) {
    if (!(err instanceof RangeError)) throw err;
    bad = 'exceeded max nesting depth';
  }
  if (bad !== null) throw builtinError(name, bad);
  const value = parseJSON(text);
  if (exponentTooLarge(value)) throw builtinError(name, 'exponent too large');
  return value;
}

defineBuiltin('json.unmarshal', {
  fn: ([text]) => unmarshal('json.unmarshal', operandOf('json.unmarshal', 1, text, 'string')),
});

defineBuiltin('json.is_valid', {
  fn: ([text]) => {
    if (typeName(text) !== 'string') return false;
    try {
      return validateJSON(text) === null;
    } catch (err) {
      if (err instanceof RangeError) return false;
      throw err;
    }
  },
});
