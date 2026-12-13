// L063-json-remove: json.remove. Its row is in DESIGN.md "Leaves".
//
// OPA's builtinJSONRemove (topdown/json.go): operand 1 is the object, operand 2 a set or array of paths.
// A path is a string "a/b/c" (split on "/") or an array of segments of any value; the paths merge into one
// tree, and a path that ends removes its whole subtree (so {"a", "a/b"} removes "a"). Removal walks the
// value beside the tree: an object drops the keys the tree names (matched by value equality) and recurses
// into the rest, an array drops the named indices (a numeric string or a number segment) and compacts, a
// set drops or recurses into the elements the tree names (the element is its own key). A path into a
// missing key, a scalar, or past an array's end removes nothing. The input is never mutated (values are
// immutable; untouched subtrees are shared). Operand refusals are OPA's words: operand 1 must be object,
// operand 2 one of {set, array} containing string paths or array of path segments.

import { operandError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { num } from '../core/number.js';
import {
  EMPTY_OBJECT, arrayOf, isArray, isObject, isSet, keyOf, objectOf, setOf, typeName,
} from '../core/value.js';

const NAME = 'json.remove';

// A path-tree node: `leaf` when some path ends here (remove the whole subtree), else children by segment.
function node() {
  return { leaf: false, children: new Map() };
}

function insert(root, segments) {
  let cur = root;
  for (const seg of segments) {
    const id = keyOf(seg);
    if (!cur.children.has(id)) cur.children.set(id, node());
    cur = cur.children.get(id);
  }
  cur.leaf = true;
}

function parsePaths(paths) {
  operandOf(NAME, 2, paths, 'set', 'array');
  const root = node();
  for (const path of paths) {
    if (typeof path === 'string') insert(root, path.split('/'));
    else if (isArray(path)) insert(root, path);
    else {
      throw operandError(
        NAME, 2,
        `must be one of {set, array} containing string paths or array of path segments but got ${typeName(path)}`,
      );
    }
  }
  return root;
}

// The child of `tree` naming array index `i`: a number segment or its decimal string spelling; when both
// spellings carry paths, their subtrees merge.
function indexChild(tree, i) {
  const byNumber = tree.children.get(keyOf(num(i)));
  const byString = tree.children.get(keyOf(String(i)));
  if (byNumber === undefined || byString === undefined) return byNumber ?? byString;
  const merged = node();
  merged.leaf = byNumber.leaf || byString.leaf;
  for (const src of [byNumber, byString]) {
    for (const [id, child] of src.children) {
      const prev = merged.children.get(id);
      merged.children.set(id, prev === undefined ? child : mergeNodes(prev, child));
    }
  }
  return merged;
}

function mergeNodes(a, b) {
  const merged = node();
  merged.leaf = a.leaf || b.leaf;
  for (const src of [a, b]) {
    for (const [id, child] of src.children) {
      const prev = merged.children.get(id);
      merged.children.set(id, prev === undefined ? child : mergeNodes(prev, child));
    }
  }
  return merged;
}

// `value` with the tree's paths removed, or undefined when the tree removes the value whole.
function remove(value, tree) {
  if (tree.leaf) return undefined;
  if (tree.children.size === 0) return value;
  if (isObject(value)) {
    const kept = [];
    for (const [k, v] of value) {
      const child = tree.children.get(keyOf(k));
      if (child === undefined) kept.push([k, v]);
      else {
        const next = remove(v, child);
        if (next !== undefined) kept.push([k, next]);
      }
    }
    return objectOf(kept);
  }
  if (isArray(value)) {
    const kept = [];
    value.forEach((v, i) => {
      const child = indexChild(tree, i);
      if (child === undefined) kept.push(v);
      else {
        const next = remove(v, child);
        if (next !== undefined) kept.push(next);
      }
    });
    return arrayOf(kept);
  }
  if (isSet(value)) {
    const kept = [];
    for (const v of value) {
      const child = tree.children.get(keyOf(v));
      if (child === undefined) kept.push(v);
      else {
        const next = remove(v, child);
        if (next !== undefined) kept.push(next);
      }
    }
    return setOf(kept);
  }
  return value;
}

defineBuiltin(NAME, {
  fn: ([object, paths]) => {
    operandOf(NAME, 1, object, 'object');
    const tree = parsePaths(paths);
    // An empty path ([]) removes the whole object; the result stays an object.
    return remove(object, tree) ?? EMPTY_OBJECT;
  },
});
