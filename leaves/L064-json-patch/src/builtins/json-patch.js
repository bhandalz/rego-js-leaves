// L064-json-patch: json.patch (RFC 6902 over Rego values, sets included), json.pointer_escape.
// OPA's json.patch applies add/remove/replace/move/copy/test operations in order; any failure is a
// builtin error (undefined unless strict). A path is a JSON Pointer string (the leading slash is
// optional in OPA: "foo/b" addresses the same as "/foo/b") or an array of keys. Sets are addressed
// by element value: adding to a set requires the value to equal the final path segment.

import { defineBuiltin } from '../core/registry.js';
import { builtinError, operandElementError, operandOf } from '../core/operands.js';
import {
  arrayOf, equal, isArray, isNumber, isObject, isSet, isString, objectOf, setOf,
} from '../core/value.js';

const NAME = 'json.patch';
const fail = (msg) => { throw builtinError(NAME, msg); };

function parsePath(path) {
  if (isArray(path)) return [...path];
  if (!isString(path)) fail('path must be a string or array');
  if (path === '') return [];
  const parts = path.split('/');
  if (parts[0] === '') parts.shift();
  return parts.map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function arrayIndex(seg, len, allowEnd) {
  let idx;
  if (isString(seg)) {
    if (seg === '-' && allowEnd) return len;
    if (!/^(0|[1-9][0-9]*)$/.test(seg)) fail(`invalid array index: ${seg}`);
    idx = Number(seg);
  } else if (isNumber(seg)) {
    idx = Number(seg.text);
    if (!Number.isInteger(idx) || idx < 0) fail('invalid array index');
  } else {
    fail('invalid array index');
  }
  if (idx > len || (idx === len && !allowEnd)) fail('array index out of bounds');
  return idx;
}

function getValue(node, segs) {
  if (segs.length === 0) return node;
  const [seg, ...rest] = segs;
  if (isObject(node)) {
    if (!node.has(seg)) fail('path does not exist');
    return getValue(node.get(seg), rest);
  }
  if (isArray(node)) return getValue(node[arrayIndex(seg, node.length, false)], rest);
  if (isSet(node)) {
    const el = [...node].find((e) => equal(e, seg));
    if (el === undefined) fail('path does not exist');
    return getValue(el, rest);
  }
  return fail('path does not exist');
}

// add(node, segs, value): RFC 6902 add; a set's final segment must equal the value added.
function addValue(node, segs, value) {
  if (segs.length === 0) return value;
  const [seg, ...rest] = segs;
  if (isObject(node)) {
    if (rest.length > 0 && !node.has(seg)) fail('path does not exist');
    const child = rest.length === 0 ? value : addValue(node.get(seg), rest, value);
    return objectOf([...node.entries()].filter(([k]) => !equal(k, seg)).concat([[seg, child]]));
  }
  if (isArray(node)) {
    if (rest.length === 0) {
      const idx = arrayIndex(seg, node.length, true);
      return arrayOf([...node.slice(0, idx), value, ...node.slice(idx)]);
    }
    const idx = arrayIndex(seg, node.length, false);
    return arrayOf(node.map((el, i) => (i === idx ? addValue(el, rest, value) : el)));
  }
  if (isSet(node)) {
    if (rest.length === 0) {
      if (!equal(seg, value)) fail('value does not match set element path');
      return setOf([...node, value]);
    }
    const el = [...node].find((e) => equal(e, seg));
    if (el === undefined) fail('path does not exist');
    const updated = addValue(el, rest, value);
    return setOf([...node].filter((e) => !equal(e, el)).concat([updated]));
  }
  return fail('path does not exist');
}

function removeValue(node, segs) {
  if (segs.length === 0) fail('cannot remove the whole document');
  const [seg, ...rest] = segs;
  if (isObject(node)) {
    if (!node.has(seg)) fail('path does not exist');
    if (rest.length === 0) return objectOf([...node.entries()].filter(([k]) => !equal(k, seg)));
    return objectOf([...node.entries()].map(([k, v]) => [k, equal(k, seg) ? removeValue(v, rest) : v]));
  }
  if (isArray(node)) {
    const idx = arrayIndex(seg, node.length, false);
    if (rest.length === 0) return arrayOf(node.filter((_, i) => i !== idx));
    return arrayOf(node.map((el, i) => (i === idx ? removeValue(el, rest) : el)));
  }
  if (isSet(node)) {
    const el = [...node].find((e) => equal(e, seg));
    if (el === undefined) fail('path does not exist');
    if (rest.length === 0) return setOf([...node].filter((e) => !equal(e, el)));
    const updated = removeValue(el, rest);
    return setOf([...node].filter((e) => !equal(e, el)).concat([updated]));
  }
  return fail('path does not exist');
}

function replaceValue(node, segs, value) {
  if (segs.length === 0) return value;
  const [seg, ...rest] = segs;
  if (isObject(node)) {
    if (!node.has(seg)) fail('path does not exist');
    return objectOf([...node.entries()].map(
      ([k, v]) => [k, equal(k, seg) ? (rest.length === 0 ? value : replaceValue(v, rest, value)) : v],
    ));
  }
  if (isArray(node)) {
    const idx = arrayIndex(seg, node.length, false);
    return arrayOf(node.map(
      (el, i) => (i === idx ? (rest.length === 0 ? value : replaceValue(el, rest, value)) : el),
    ));
  }
  if (isSet(node)) {
    const el = [...node].find((e) => equal(e, seg));
    if (el === undefined) fail('path does not exist');
    const updated = rest.length === 0 ? value : replaceValue(el, rest, value);
    return setOf([...node].filter((e) => !equal(e, el)).concat([updated]));
  }
  return fail('path does not exist');
}

const OPS = new Set(['add', 'remove', 'replace', 'move', 'copy', 'test']);

function applyOp(doc, op) {
  const kind = op.get('op');
  if (!isString(kind) || !OPS.has(kind)) fail(`unrecognized op: ${isString(kind) ? kind : ''}`);
  if (!op.has('path')) fail("missing 'path' parameter");
  const segs = parsePath(op.get('path'));
  const needValue = () => {
    if (!op.has('value')) fail("missing 'value' parameter");
    return op.get('value');
  };
  const needFrom = () => {
    if (!op.has('from')) fail("missing 'from' parameter");
    return parsePath(op.get('from'));
  };
  switch (kind) {
    case 'add': return addValue(doc, segs, needValue());
    case 'remove': return removeValue(doc, segs);
    case 'replace': return replaceValue(doc, segs, needValue());
    case 'test': {
      if (!equal(getValue(doc, segs), needValue())) fail('test operation does not apply');
      return doc;
    }
    case 'copy': return addValue(doc, segs, getValue(doc, needFrom()));
    case 'move': {
      const from = needFrom();
      const value = getValue(doc, from);
      const intoOwnChild = segs.length > from.length
        && from.every((s, i) => equal(s, segs[i]));
      if (intoOwnChild) fail('cannot move a value into its own child');
      if (from.length === segs.length && from.every((s, i) => equal(s, segs[i]))) return doc;
      return addValue(removeValue(doc, from), segs, value);
    }
    default: return fail(`unrecognized op: ${kind}`);
  }
}

defineBuiltin('json.patch', {
  fn: ([doc, patch]) => {
    operandOf(NAME, 2, patch, 'array');
    let result = doc;
    for (const op of patch) {
      if (!isObject(op)) throw operandElementError(NAME, 2, patch, op, 'object');
      result = applyOp(result, op);
    }
    return result;
  },
});

defineBuiltin('json.pointer_escape', {
  fn: ([s]) => {
    operandOf('json.pointer_escape', 1, s, 'string');
    return s.replaceAll('~', '~0').replaceAll('/', '~1');
  },
});
