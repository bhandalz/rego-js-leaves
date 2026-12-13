// Ref typing for L035-type-check: a ref walked through a known type, segment by segment. A segment
// that cannot resolve (a missing field of a known object, an index past a known array, a step into
// a scalar) is an undefined ref, as OPA reports it; a variable segment binds to the key type and
// selects the element type. Input and base data are any, and every segment into them resolves.

import { isNumber } from '../../core/value.js';
import { segKey } from '../modules/safety.js';
import {
  ANY, compat, elementType, isAny, keyType, narrow, objectType, scalar, unionOf,
} from './types.js';

/** The rule-types map key of a rule path (an array of segment values). */
export const pathKey = (path) => path.map((seg) => segKey(seg)).join('/');

function arraySegment(checker, type, seg, env) {
  if (seg.kind === 'Scalar') {
    if (!isNumber(seg.value)) return null;
    if (type.static === null) return type.dynamic;
    const index = Number(seg.value.text);
    return Number.isInteger(index) && type.static[index] !== undefined ? type.static[index] : null;
  }
  if (seg.kind === 'Var') {
    const known = env.get(seg.name);
    if (known !== undefined && narrow(known, scalar('number')) === null) return null;
    checker.narrowVar(seg.name, scalar('number'), env);
  } else if (!compat(checker.infer(seg, env), scalar('number'))) return null;
  return elementType(type);
}

function setSegment(checker, type, seg, env) {
  if (seg.kind === 'Var') {
    const known = env.get(seg.name);
    if (known !== undefined && narrow(known, type.of) === null) return null;
    checker.narrowVar(seg.name, type.of, env);
    return type.of;
  }
  return narrow(checker.infer(seg, env), type.of);
}

function objectSegment(checker, type, seg, env) {
  if (seg.kind === 'Scalar' && typeof seg.value === 'string') {
    const field = type.static?.find((f) => f.key === seg.value);
    if (field !== undefined) return field.value;
    return type.dynamic !== null && compat(scalar('string'), type.dynamic.key)
      ? type.dynamic.value : null;
  }
  if (seg.kind === 'Var') {
    const known = env.get(seg.name);
    if (known !== undefined && narrow(known, keyType(type)) === null) return null;
    checker.narrowVar(seg.name, keyType(type), env);
    return elementType(type);
  }
  const segType = checker.infer(seg, env);
  if (seg.kind === 'Scalar') {
    return type.dynamic !== null && compat(segType, type.dynamic.key) ? type.dynamic.value : null;
  }
  return compat(segType, keyType(type)) ? elementType(type) : null;
}

// One segment into a known type: the type it selects, or null where it cannot resolve.
function segmentType(checker, type, seg, env) {
  if (isAny(type)) return ANY;
  if (type.kind === 'any') {
    const results = type.of.map((m) => segmentType(checker, m, seg, new Map(env)));
    const good = results.filter((r) => r !== null);
    if (good.length === 0) return null;
    if (seg.kind === 'Var') checker.narrowVar(seg.name, keyType(type), env);
    return unionOf(good);
  }
  if (type.kind === 'array') return arraySegment(checker, type, seg, env);
  if (type.kind === 'set') return setSegment(checker, type, seg, env);
  if (type.kind === 'object') return objectSegment(checker, type, seg, env);
  return null;
}

function refText(node) {
  if (node.head.kind !== 'Var' || node.head.name !== 'data') return node.text;
  let text = 'data';
  for (const seg of node.path) {
    if (seg.kind === 'Scalar' && typeof seg.value === 'string'
      && /^[A-Za-z_][A-Za-z0-9_]*$/.test(seg.value)) text += `.${seg.value}`;
    else if (seg.kind === 'Scalar') {
      text += `[${isNumber(seg.value) ? seg.value.text : JSON.stringify(seg.value)}]`;
    } else text += `[${seg.text}]`;
  }
  return text;
}

// `type` walked through `segs` of ref `node`: an undefined ref where a segment cannot resolve.
function walkSegments(checker, type, segs, env, node) {
  let current = type;
  for (const seg of segs) {
    const next = segmentType(checker, current, seg, env);
    if (next === null) {
      checker.error(`undefined ref: ${refText(node)}`);
      return ANY;
    }
    current = next;
  }
  return current;
}

// The object type of a rule-tree node with no rules of its own: its children's types by name, and
// a dynamic part for whatever base data or a later rule adds.
function nodeObjectType(checker, node, depth = 0) {
  if (depth > 4) return ANY;
  const fields = [];
  let dynamicKey = scalar('string');
  for (const child of node.children.values()) {
    if (typeof child.key !== 'string') {
      dynamicKey = ANY;
      continue;
    }
    const type = child.rules !== null
      ? checker.ruleTypes.get(pathKey(child.rules.path))?.type ?? ANY
      : nodeObjectType(checker, child, depth + 1);
    fields.push({ key: child.key, value: type });
  }
  return objectType(fields, { key: dynamicKey, value: ANY });
}

// A rule set's type widened by the complete rules under it (p["foo"] beside p[k]): their fields
// stand by name, and the dynamic part takes every key.
function widenedByChildren(checker, node, base) {
  if (node.children.size === 0 || base.kind !== 'object') return base;
  const fields = [...(base.static ?? [])];
  for (const field of nodeObjectType(checker, node).static ?? []) {
    if (!fields.some((f) => f.key === field.key)) fields.push(field);
  }
  return objectType(fields, { key: ANY, value: ANY });
}

function dataRef(checker, node, env) {
  let cur = checker.tree;
  for (let i = 0; i < node.path.length; i++) {
    const seg = node.path[i];
    if (seg.kind !== 'Scalar') {
      const base = cur === checker.tree ? ANY : nodeObjectType(checker, cur);
      return walkSegments(checker, base, node.path.slice(i), env, node);
    }
    const child = cur.children.get(segKey(seg.value));
    if (child === undefined) {
      node.path.slice(i + 1).forEach((s) => { if (s.kind !== 'Var') checker.infer(s, env); });
      return ANY;
    }
    if (child.rules !== null) {
      const base = widenedByChildren(
        checker, child, checker.ruleTypes.get(pathKey(child.rules.path))?.type ?? ANY,
      );
      return walkSegments(checker, base, node.path.slice(i + 1), env, node);
    }
    cur = child;
  }
  return cur === checker.tree
    ? objectType([], { key: ANY, value: ANY }) : nodeObjectType(checker, cur);
}

/** The type of ref `node`, its variable segments bound in `env`. */
export function inferRef(checker, node, env) {
  const { head, path } = node;
  if (head.kind === 'Var' && head.name === 'data') return dataRef(checker, node, env);
  if (head.kind === 'Var' && head.name === 'input') {
    path.forEach((seg) => { if (seg.kind !== 'Var') checker.infer(seg, env); });
    return ANY;
  }
  let base = head.kind === 'Var' ? env.get(head.name) ?? ANY : checker.infer(head, env);
  // A named field read from an unknown variable gives it that field's object type, as OPA infers
  // a function's argument from the fields its body reads.
  const first = path[0];
  if (head.kind === 'Var' && isAny(base) && first?.kind === 'Scalar'
    && typeof first.value === 'string') {
    base = objectType([{ key: first.value, value: ANY }], { key: ANY, value: ANY });
    checker.narrowVar(head.name, base, env);
  }
  return walkSegments(checker, base, path, env, node);
}
