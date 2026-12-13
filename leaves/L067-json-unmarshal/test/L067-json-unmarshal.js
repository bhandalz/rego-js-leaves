// L067-json-unmarshal: json.unmarshal and json.is_valid with Go's messages (DESIGN.md "Leaves"). Expected
// outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { unmarshal } from '../src/builtins/json-unmarshal.js';
import { validateJSON } from '../src/builtins/json-unmarshal/go-json.js';

const run = (query, strict = false) => rego({ query, strict });
const value = (query) => JSON.parse(run(query))[0].bindings.x;

test('values round-trip exactly', () => {
  assert.deepEqual(value('x := json.unmarshal("{\\"a\\":[1,2.50,1e3,null,true]}")'), { a: [1, 2.5, 1000, null, true] });
  assert.equal(value('x := json.unmarshal("123456789012345678901234567890") == 123456789012345678901234567890'), true);
  assert.equal(value('x := json.unmarshal("{\\"a\\":1,\\"a\\":2}").a'), 2); // repeated key: last stands
  assert.equal(value('x := json.unmarshal("  \\"hi\\"  ")'), 'hi');
  assert.equal(value('x := json.unmarshal("null") == null'), true);
});

test('lone surrogates read as U+FFFD', () => {
  assert.equal(value('x := json.unmarshal("\\"\\\\ud800\\"")'), '\uFFFD');
  assert.equal(value('x := json.unmarshal("\\"a\\\\ud800b\\"")'), 'a\uFFFDb');
  assert.equal(value('x := json.unmarshal("\\"\\\\ud83d\\\\ude00\\"")'), '\u{1F600}');
  assert.deepEqual(value('x := json.unmarshal("{\\"\\\\ud800\\":1}")'), { '\uFFFD': 1 });
});

test('exponent range', () => {
  assert.equal(value('x := json.unmarshal("{\\"a\\":1e400}").a > 1'), true);
  assert.equal(run('x := json.unmarshal("{\\"a\\":1e40000}")'), '[]');
  assert.equal(run('x := json.unmarshal("{\\"a\\":1e2147483648}")'), '[]');
  assert.equal(run('x := json.unmarshal("[1e-40000]")'), '[]');
});

test('json.is_valid never errors', () => {
  assert.equal(value('x := json.is_valid("")'), false);
  assert.equal(value('x := json.is_valid("  ")'), false);
  assert.equal(value('x := json.is_valid("{\\"json\\":\\"ok\\"}")'), true);
  assert.equal(value('x := json.is_valid("plainstring")'), false);
  assert.equal(JSON.parse(rego({ query: 'x := json.is_valid(input)', input: '1' }))[0].bindings.x, false);
  assert.equal(JSON.parse(rego({ query: 'x := json.is_valid(input)', input: 'null' }))[0].bindings.x, false);
  assert.equal(value('x := json.is_valid("[1e40000]")'), true); // valid JSON, whatever unmarshal allows
});

test("Go's messages for a bad text", () => {
  const cases = [
    ['', 'unexpected end of JSON input'],
    ['  ', 'unexpected end of JSON input'],
    ['{', 'unexpected end of JSON input'],
    ['[1,', 'unexpected end of JSON input'],
    ['tru', 'unexpected end of JSON input'],
    ['x', "invalid character 'x' looking for beginning of value"],
    ['[1,]', "invalid character ']' looking for beginning of value"],
    ['{]', "invalid character ']' looking for beginning of object key string"],
    ['{"a" 1}', "invalid character '1' after object key"],
    ['{"a":1 "b":2}', 'invalid character \'"\' after object key:value pair'],
    ['[1 2]', "invalid character '2' after array element"],
    ['1 2', "invalid character '2' after top-level value"],
    ['01', "invalid character '1' after top-level value"],
    ['trux', "invalid character 'x' in literal true (expecting 'e')"],
    ['nulL', "invalid character 'L' in literal null (expecting 'l')"],
    ['-', 'unexpected end of JSON input'],
    ['-x', "invalid character 'x' in numeric literal"],
    ['1.', 'unexpected end of JSON input'],
    ['1.x', "invalid character 'x' after decimal point in numeric literal"],
    ['1e', 'unexpected end of JSON input'],
    ['1e+', 'unexpected end of JSON input'],
    ['1ex', "invalid character 'x' in exponent of numeric literal"],
    ['"a\\q"', "invalid character 'q' in string escape code"],
    ['"a\\u12xz"', "invalid character 'x' in \\u hexadecimal character escape"],
    ['"a\tb"', "invalid character '\\t' in string literal"],
    ['+1', "invalid character '+' looking for beginning of value"],
    ['.5', "invalid character '.' looking for beginning of value"],
  ];
  for (const [text, message] of cases) assert.equal(validateJSON(text), message, text);
  for (const ok of ['{}', '[]', '{"a":[1,{"b":null}]}', '"\\u0041\\/"', '-0.5e+10', ' true ']) {
    assert.equal(validateJSON(ok), null, ok);
  }
});

test('builtin errors: strict throws, non-strict undefined', () => {
  assert.equal(run('x := json.unmarshal("{")'), '[]');
  assert.throws(() => run('x := json.unmarshal("{")', true), (err) => {
    assert.deepEqual([err.code, err.message], ['eval_builtin_error', 'json.unmarshal: unexpected end of JSON input']);
    return true;
  });
  assert.throws(() => rego({ query: 'x := json.unmarshal(input)', input: '1', strict: true }), (err) => {
    assert.deepEqual([err.code, err.message], [
      'eval_type_error',
      'json.unmarshal: operand 1 must be string but got number',
    ]);
    return true;
  });
  assert.throws(() => unmarshal('io.jwt.decode', '{'), /io\.jwt\.decode: unexpected end/);
});
