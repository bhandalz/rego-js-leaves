// The type algebra of L035-type-check (DESIGN.md "The catalogue"): the type objects of core/types.js,
// read as OPA's types package reads them. `compat(a, b)` is whether the two types can be one value's
// type, as OPA's type unification decides it: a union meets a type one of its members meets, a static
// array or object meets only the same shape (an empty one meets any dynamic array or object of a
// fitting element type), and two dynamic collections meet when their element, key and value types do.

import { typeText } from '../../core/types.js';

/** The type of every value. */
export const ANY = Object.freeze({ kind: 'any', of: [] });

/** A scalar type: 'null', 'boolean', 'number' or 'string'. */
export const scalar = (kind) => ({ kind });

/** An array of exactly the element types `items`. */
export const staticArray = (items) => ({ kind: 'array', static: items, dynamic: null });

/** An array of `elem` values, of any length. */
export const dynamicArray = (elem) => ({ kind: 'array', static: null, dynamic: elem });

/** A set of `elem` values. */
export const setOfType = (elem) => ({ kind: 'set', of: elem });

/**
 * An object type: `fields` is [{key, value}] for the keys known by name (or null), `dynamic` is
 * {key, value} for every other key (or null).
 */
export const objectType = (fields, dynamic) => ({ kind: 'object', static: fields, dynamic });

/** Whether `t` is every value. */
export const isAny = (t) => t.kind === 'any' && t.of.length === 0;

/** The union of `types`: any when a member is, the member itself when one stands, else any<...>. */
export function unionOf(types) {
  const members = [];
  for (const t of types) {
    if (isAny(t)) return ANY;
    const flat = t.kind === 'any' ? t.of : [t];
    for (const m of flat) {
      if (!members.some((seen) => typeText(seen) === typeText(m))) members.push(m);
    }
  }
  if (members.length === 0) return ANY;
  return members.length === 1 ? members[0] : { kind: 'any', of: members };
}

function arrayCompat(a, b, exact) {
  if (a.static !== null && b.static !== null) {
    return a.static.length === b.static.length
      && a.static.every((item, i) => compat(item, b.static[i], exact));
  }
  if (a.static !== null) return a.static.every((item) => compat(item, b.dynamic, exact));
  if (b.static !== null) return b.static.every((item) => compat(item, a.dynamic, exact));
  return compat(a.dynamic, b.dynamic, exact);
}

function fieldOf(t, key) {
  return t.static?.find((f) => f.key === key)?.value;
}

// Every field of `a` is met by `b`: by the same field, or by b's dynamic part. A field b has no
// place for meets only where the two object types merge (unification, a declaration argument:
// object{"op": string, "path": any} meets {"op": "add"}); an equality is exact, and there a
// field the other side cannot hold never meets.
function fieldsCompat(a, b, exact) {
  for (const f of a.static ?? []) {
    const other = fieldOf(b, f.key);
    if (other !== undefined) {
      if (!compat(f.value, other, exact)) return false;
    } else if (b.dynamic !== null) {
      if (!compat(scalar('string'), b.dynamic.key) || !compat(f.value, b.dynamic.value, exact)) {
        return false;
      }
    } else if (exact) return false;
  }
  return true;
}

function objectCompat(a, b, exact) {
  if (!fieldsCompat(a, b, exact) || !fieldsCompat(b, a, exact)) return false;
  if (a.dynamic !== null && b.dynamic !== null) {
    return compat(a.dynamic.key, b.dynamic.key, exact)
      && compat(a.dynamic.value, b.dynamic.value, exact);
  }
  return true;
}

/**
 * Whether a value can have both types `a` and `b`, as OPA's type unification decides; `exact`
 * for an equality, where object shapes must match field for field.
 */
export function compat(a, b, exact = false) {
  if (isAny(a) || isAny(b)) return true;
  if (a.kind === 'any') return a.of.some((m) => compat(m, b, exact));
  if (b.kind === 'any') return b.of.some((m) => compat(a, m, exact));
  if (a.kind !== b.kind) return false;
  if (a.kind === 'array') return arrayCompat(a, b, exact);
  if (a.kind === 'set') return compat(a.of, b.of, exact);
  if (a.kind === 'object') return objectCompat(a, b, exact);
  return true;
}

/**
 * `a` narrowed by meeting `b`, or null when they cannot meet: a union keeps its meeting members,
 * every value becomes `b`, and a known type stands as it is.
 */
export function narrow(a, b) {
  if (!compat(a, b)) return null;
  if (isAny(a)) return b;
  if (a.kind === 'any') return unionOf(a.of.filter((m) => compat(m, b)));
  return a;
}

/** The element type of an array or set type, the value type of an object type, else ANY. */
export function elementType(t) {
  if (isAny(t)) return ANY;
  if (t.kind === 'any') return unionOf(t.of.map(elementType));
  if (t.kind === 'array') return t.static !== null ? unionOf(t.static) : t.dynamic;
  if (t.kind === 'set') return t.of;
  if (t.kind === 'object') {
    const values = (t.static ?? []).map((f) => f.value);
    if (t.dynamic !== null) values.push(t.dynamic.value);
    return unionOf(values);
  }
  return ANY;
}

/** The key type of a collection type: number for an array, the element for a set, else ANY. */
export function keyType(t) {
  if (isAny(t)) return ANY;
  if (t.kind === 'any') return unionOf(t.of.map(keyType));
  if (t.kind === 'array') return scalar('number');
  if (t.kind === 'set') return t.of;
  if (t.kind === 'object') {
    const keys = (t.static ?? []).map(() => scalar('string'));
    if (t.dynamic !== null) keys.push(t.dynamic.key);
    return unionOf(keys);
  }
  return ANY;
}
