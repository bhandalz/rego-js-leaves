// L062-json-filter: json.filter. Its row is in DESIGN.md "Leaves".
//
// json.filter(x, paths) keeps only the parts of object x named by paths: a set or array of
// "a/b/c" strings (split on "/") or of key arrays (["a", "b", "c"], segments any value). The
// paths merge into one tree; a path that ends keeps its whole subtree (so {"a", "a/b"} keeps
// all of a), a path that continues into a missing key, a scalar, or past an array's end keeps
// nothing there. Arrays keep the selected indices in order, compacted. This is OPA's
// jsonfilter (topdown): the first operand must be an object, the second a set or array of
// string/array paths.

import { RegoNumber, toBigInt } from '../core/number.js';
import { operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray, isObject, isSet, keyOf, objectOf } from '../core/value.js';

const NAME = 'json.filter';

// One tree node: `leaf` when some path ends here, `kids` a Map from keyOf(segment) to
// [segment, node] for the paths that continue.
const node = () => ({ leaf: false, kids: new Map() });

function addPath(root, segments) {
  let cur = root;
  for (const seg of segments) {
    const id = keyOf(seg);
    if (!cur.kids.has(id)) cur.kids.set(id, [seg, node()]);
    cur = cur.kids.get(id)[1];
  }
  cur.leaf = true;
}

function parsePaths(paths) {
  const root = node();
  for (const path of paths) {
    if (typeof path === 'string') {
      addPath(root, path.split('/'));
    } else if (isArray(path)) {
      addPath(root, path);
    } else {
      throw operandElementError(NAME, 2, paths, path, 'string', 'array');
    }
  }
  return root;
}

// The array index a segment names, or -1: a non-negative integer number, or its decimal
// spelling as a string ("0", "1", ...; no sign, no leading zeros but "0" itself).
function indexOf(seg) {
  if (seg instanceof RegoNumber) {
    const n = toBigInt(seg);
    return n !== null && n >= 0n && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : -1;
  }
  if (typeof seg === 'string' && /^(0|[1-9]\d*)$/.test(seg)) return Number(seg);
  return -1;
}

const OMIT = Symbol('omit');

// The part of `value` the tree keeps, or OMIT when nothing of it is kept.
function filter(value, tree) {
  if (tree.leaf) return value;
  if (isObject(value)) {
    const pairs = [];
    for (const [seg, kid] of tree.kids.values()) {
      if (!value.has(seg)) continue;
      const kept = filter(value.get(seg), kid);
      if (kept !== OMIT) pairs.push([seg, kept]);
    }
    return objectOf(pairs);
  }
  if (isArray(value)) {
    const picks = [];
    for (const [seg, kid] of tree.kids.values()) {
      const i = indexOf(seg);
      if (i >= 0 && i < value.length) picks.push([i, kid]);
    }
    picks.sort((a, b) => a[0] - b[0]);
    const items = [];
    for (const [i, kid] of picks) {
      const kept = filter(value[i], kid);
      if (kept !== OMIT) items.push(kept);
    }
    return arrayOf(items);
  }
  return OMIT;
}

function jsonFilter([x, paths]) {
  operandOf(NAME, 1, x, 'object');
  operandOf(NAME, 2, paths, 'array', 'set');
  const tree = parsePaths(isSet(paths) ? paths.values() : paths);
  const kept = filter(x, tree);
  return kept === OMIT ? objectOf() : kept;
}

defineBuiltin(NAME, { fn: jsonFilter });
