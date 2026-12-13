// L055-concat-split: concat, split, strings.split_n (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const input = '{"s":"a.b.c.d","n":1.5,"xs":["a",1],"delim":2}';
const run = (query) => rego({ query, input });
const bindings = (query) => JSON.parse(run(query)).map((row) => row.bindings ?? {});
const value = (query) => bindings(`x := ${query}`)[0]?.x;

function strictError(query, code, message) {
  assert.throws(() => rego({ query, input, strict: true }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('concat joins arrays and sets', () => {
  assert.equal(value('concat("/", ["", "foo", "bar"])'), '/foo/bar');
  assert.equal(value('concat(",", {"3", "1", "2"})'), '1,2,3'); // set walked in compare() order
  assert.equal(value('concat(",", [])'), '');
  assert.equal(value('concat("", ["a", "", "b"])'), 'ab');
  assert.equal(value('concat("--", ["only"])'), 'only');
  assert.deepEqual(bindings('concat(",", ["a", "b"], "a,b")'), [{}]); // output argument checked
  assert.deepEqual(bindings('concat(",", ["a", "b"], "deadbeef")'), []);
});

test('split is Go strings.Split', () => {
  assert.deepEqual(value('split("foo.bar", ".")'), ['foo', 'bar']);
  assert.deepEqual(value('split("foo", ".")'), ['foo']);
  assert.deepEqual(value('split("", ".")'), ['']);
  assert.deepEqual(value('split("test", "")'), ['t', 'e', 's', 't']);
  assert.deepEqual(value('split("", "")'), []);
  assert.deepEqual(value('split("a..b.", ".")'), ['a', '', 'b', '']);
  assert.deepEqual(value('split("aaaa", "aa")'), ['', '', '']); // non-overlapping
  assert.deepEqual(value('split("aaa", "aa")'), ['', 'a']);
  assert.deepEqual(value('split("héllo", "")'), ['h', 'é', 'l', 'l', 'o']);
  assert.deepEqual(value('split("a😀b", "")'), ['a', '😀', 'b']); // astral rune stays whole
  assert.deepEqual(bindings('split(input.s, ".", ["a", x, "c", "d"])'), [{ x: 'b' }]);
});

test('strings.split_n keeps first/last pieces', () => {
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", 2)'), ['a', 'b']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", 1)'), ['a']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", 4)'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", 10)'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", 0)'), []);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", -2)'), ['c', 'd']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", -1)'), ['d']);
  assert.deepEqual(value('strings.split_n("a.b.c.d", ".", -10)'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(value('strings.split_n("abc", ".", 2)'), ['abc']);
  assert.deepEqual(value('strings.split_n("", ".", 2)'), ['']);
  assert.deepEqual(value('strings.split_n("abc", "", 2)'), ['a', 'b']);
  assert.deepEqual(value('strings.split_n("abc", "", -2)'), ['b', 'c']);
  assert.deepEqual(value('strings.split_n("a.b", ".", 2.0)'), ['a', 'b']); // integer-valued float is an integer
  assert.deepEqual(value('strings.split_n("a.b", ".", 1e30)'), ['a', 'b']);
  assert.deepEqual(value('strings.split_n("a.b", ".", -1e30)'), ['a', 'b']);
});

test('operand refusals in OPA words, undefined when not strict', () => {
  strictError('x := strings.split_n("a.b.c", ".", 1.5)', 'eval_type_error',
    'strings.split_n: operand 3 must be integer number but got floating-point number');
  strictError('x := strings.split_n(input.s, ".", input.n)', 'eval_type_error',
    'strings.split_n: operand 3 must be integer number but got floating-point number');
  strictError('x := strings.split_n(input.s, input.n, 2)', 'eval_type_error',
    'strings.split_n: operand 2 must be string but got number');
  strictError('x := strings.split_n(input.s, ".", input.s)', 'eval_type_error',
    'strings.split_n: operand 3 must be integer number but got string');
  strictError('x := concat(input.delim, ["a"])', 'eval_type_error',
    'concat: operand 1 must be string but got number');
  strictError('x := concat(",", input.s)', 'eval_type_error',
    'concat: operand 2 must be one of {array, set} but got string');
  strictError('x := concat(",", input.xs)', 'eval_type_error',
    'concat: operand 2 must be array of strings but got array containing number');
  strictError('x := concat(",", {1, "a"})', 'eval_type_error',
    'concat: operand 2 must be set of strings but got set containing number');
  strictError('x := split(input.delim, ".")', 'eval_type_error',
    'split: operand 1 must be string but got number');
  assert.deepEqual(bindings('x := concat(",", input.xs)'), []); // non-strict: undefined
  assert.deepEqual(bindings('x := split(input.zzz, ".")'), []); // undefined operand stays undefined
});
