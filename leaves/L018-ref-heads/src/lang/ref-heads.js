// L018-ref-heads: General ref heads: `p.q[x].r := v`, `a.b contains x`, variables anywhere in a head
// (DESIGN.md "Rules and documents").
//
// A ref rule set sits at its head's ground prefix. Each definition whose body holds gives one
// entry: the values of the remaining head segments are the path under that prefix, and the
// entry's leaf is the head value (`true` when none is written) or, for `contains`, one element
// of the set at that path. The rule set's value is the object those entries build, merged with
// the documents of the tree nodes under it (overlapping complete, set and object rules).
// Two entries that disagree at a path, a value where another entry puts an object or a set,
// and a rule defining inside another rule's whole object value are OPA's eval_conflict_error
// (`object keys must be unique`); entries that agree, and sets that union, merge quietly.

import { treeNodeAt } from '../compiler/modules.js';
import { Env } from '../core/env.js';
import { CODES, RegoError, regoError } from '../core/errors.js';
import { evalBody, intercept } from '../core/eval.js';
import { defineRule } from '../core/registry.js';
import { headValues } from '../core/rule-values.js';
import { refPathText } from '../core/text.js';
import { equal, isObject, isSet, keyOf, objectOf, setOf } from '../core/value.js';
import { nodeDocument } from '../eval/eval/rules.js';

const CONFLICT = 'object keys must be unique';
const conflict = () => regoError(CODES.evalConflict, CONFLICT);

const activeStacks = new WeakMap();
const wrappedCaches = new WeakSet();

function isBuiltinEvalError(err) {
  return err instanceof RegoError && (err.code === CODES.evalType || err.code === CODES.evalBuiltin);
}

function stackOf(ctx) {
  let stack = activeStacks.get(ctx);
  if (stack === undefined) {
    stack = [];
    activeStacks.set(ctx, stack);
  }
  return stack;
}

// The document under construction: an object node (its entries by canonical key; `atomic`
// when it is one complete rule's whole object value, so nothing may be defined inside it
// beyond what it already holds), a leaf value, or a set being unioned.
const objectNode = (atomic = false) => ({ type: 'object', entries: new Map(), atomic });
const leafNode = (value) => ({ type: 'leaf', value });
const setNode = (values) => ({ type: 'set', values: [...values] });

// A value as a node: an object value becomes an atomic object node, a set value a set node,
// anything else a leaf. `whole` says the value is one rule's whole document; a value read
// out of a merged document keeps its shape but is no longer atomic at this level.
function nodeOfValue(value, whole) {
  if (isSet(value)) return setNode(value.values());
  if (isObject(value)) {
    const node = objectNode(whole);
    for (const [k, v] of value.entries()) node.entries.set(keyOf(k), [k, nodeOfValue(v, whole)]);
    return node;
  }
  return leafNode(value);
}

function mergeNodes(a, b) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (a.type === 'set' && b.type === 'set') {
    a.values.push(...b.values);
    return a;
  }
  if (a.type === 'object' && b.type === 'object') {
    for (const [id, [k, child]] of b.entries) {
      const known = a.entries.get(id);
      if (known === undefined) {
        if (a.atomic) throw conflict();
        a.entries.set(id, [k, child]);
      } else {
        known[1] = mergeNodes(known[1], child);
      }
    }
    a.atomic = a.atomic || b.atomic;
    return a;
  }
  if (a.type === 'leaf' && b.type === 'leaf') {
    if (!equal(a.value, b.value)) throw conflict();
    return a;
  }
  // A whole object or set value meeting the structure built at the same path: it merges
  // only where it already agrees (an atomic object refuses new keys, above).
  if (a.type === 'leaf' && (isObject(a.value) || isSet(a.value))) {
    return mergeNodes(nodeOfValue(a.value, true), b);
  }
  if (b.type === 'leaf' && (isObject(b.value) || isSet(b.value))) {
    return mergeNodes(a, nodeOfValue(b.value, true));
  }
  throw conflict();
}

function insertEntry(node, segments, leaf) {
  if (segments.length === 0) {
    // An empty object node here is only the placeholder the path built; the leaf stands.
    if (node.type === 'object' && node.entries.size === 0 && !node.atomic) return leaf;
    return mergeNodes(node, leaf);
  }
  const [seg, ...rest] = segments;
  const id = keyOf(seg);
  let entry = node.entries.get(id);
  if (entry === undefined) {
    if (node.atomic) throw conflict();
    entry = [seg, objectNode()];
    node.entries.set(id, entry);
  } else if (entry[1].type !== 'object' && rest.length > 0) {
    entry[1] = mergeNodes(entry[1], objectNode());
  }
  entry[1] = insertEntry(entry[1], rest, leaf);
  return node;
}

function materialize(node) {
  if (node.type === 'leaf') return node.value;
  if (node.type === 'set') return setOf(node.values);
  return objectOf([...node.entries.values()].map(([k, child]) => [k, materialize(child)]));
}

// The head segments after the ground prefix the rule set sits at.
function dynamicSegments(rule) {
  const path = rule.ref.path;
  let i = 0;
  while (i < path.length && path[i].kind === 'Scalar') i += 1;
  return path.slice(i);
}

function collectRule(rule, ctx, root) {
  const segments = dynamicSegments(rule);
  const contains = rule.key !== null && rule.value === null;
  const terms = [...segments, ...(contains ? [rule.key] : rule.value !== null ? [rule.value] : [])];
  try {
    for (const env of evalBody(rule.body, Env.of(ctx))) {
      for (const values of headValues(terms, env)) {
        const path = values.slice(0, segments.length);
        const leaf = contains
          ? setNode([values[segments.length]])
          : leafNode(rule.value === null ? true : values[segments.length]);
        insertEntry(root, path, leaf);
      }
    }
  } catch (err) {
    if (isBuiltinEvalError(err)) {
      ctx.builtinErrors.push(err);
      if (ctx.strict) throw err;
    } else {
      throw err;
    }
  }
}

// The documents of the tree nodes under the rule set, merged in: a complete rule's document
// is atomic, a set rule's unions, an object/ref/extent document merges key by key.
function mergeChildren(rs, ctx, root) {
  const node = treeNodeAt(ctx.program.tree, rs.path);
  if (node === undefined) return;
  for (const child of node.children.values()) {
    const doc = nodeDocument(child, ctx);
    if (doc === undefined) continue;
    const kind = child.rules?.kind;
    const childNode = kind === 'complete'
      ? nodeOfValue(doc, true)
      : kind === 'set'
        ? setNode(isSet(doc) ? doc.values() : [doc])
        : nodeOfValue(doc, false);
    insertEntry(root, [child.key], childNode);
  }
}

function evalRefHeads(rs, ctx) {
  const stack = stackOf(ctx);
  const at = stack.indexOf(rs);
  if (at !== -1) {
    const cycle = [...stack.slice(at), rs].map((s) => refPathText(s.path)).join(' -> ');
    throw regoError(CODES.recursion, `rule ${refPathText(rs.path)} is recursive: ${cycle}`);
  }
  stack.push(rs);
  try {
    const root = objectNode();
    for (const rule of rs.rules) collectRule(rule, ctx, root);
    mergeChildren(rs, ctx, root);
    return materialize(root);
  } finally {
    stack.pop();
  }
}

// The evaluation core caches complete and set rule sets itself; a ref rule set is computed
// here, the first time the cache is asked for it (the partial-object leaf's pattern).
class RefRuleCache {
  #ctx;
  #inner;

  constructor(ctx, inner) {
    this.#ctx = ctx;
    this.#inner = inner;
  }

  has(rs) {
    if (this.#inner.has(rs)) return true;
    if (rs !== null && typeof rs === 'object' && rs.kind === 'ref') {
      this.#inner.set(rs, evalRefHeads(rs, this.#ctx));
      return true;
    }
    return false;
  }

  get(rs) {
    return this.#inner.get(rs);
  }

  set(rs, val) {
    this.#inner.set(rs, val);
    return this;
  }

  delete(rs) {
    return this.#inner.delete(rs);
  }

  clear() {
    this.#inner.clear();
  }

  get size() {
    return this.#inner.size;
  }
}

function ensureRefCache(ctx) {
  if (!wrappedCaches.has(ctx.cache)) {
    const wrapped = new RefRuleCache(ctx, ctx.cache);
    wrappedCaches.add(wrapped);
    ctx.cache = wrapped;
  }
}

defineRule('ref', { value: evalRefHeads });

intercept('node', 'Ref', (ref, env, next) => {
  ensureRefCache(env.ctx);
  return next();
});
