// L049-sets: `&`, `|`, intersection, union. Its row is in DESIGN.md "Leaves".
//
// OPA's set builtins (topdown/builtins.go: builtinSetIntersection, builtinSetUnion and the infix
// `and`/`or`): `a & b` is the elements of both sets, `a | b` the elements of either; intersection(s)
// folds `&` over a set of sets (the empty set of sets intersects to the empty set), union(s) folds
// `|` likewise. Every operand is declared a set (intersection/union: a set of sets), so a wrong type
// is an eval_type_error in OPA's words via core/operands.js; the operations themselves never fail.

import { operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isSet, setOf } from '../core/value.js';

function intersect(a, b) {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  return setOf([...small].filter((v) => big.has(v)));
}

function unite(a, b) {
  return setOf([...a, ...b]);
}

function setOperand(name, pos, value) {
  return operandOf(name, pos, value, 'set');
}

function setOfSets(name, value) {
  operandOf(name, 1, value, 'set');
  for (const element of value) {
    if (!isSet(element)) throw operandElementError(name, 1, value, element, 'set');
  }
  return value;
}

defineBuiltin('and', {
  fn: ([a, b]) => intersect(setOperand('and', 1, a), setOperand('and', 2, b)),
});
defineBuiltin('or', {
  fn: ([a, b]) => unite(setOperand('or', 1, a), setOperand('or', 2, b)),
});
defineBuiltin('intersection', {
  fn: ([s]) => {
    const sets = [...setOfSets('intersection', s)];
    if (sets.length === 0) return setOf();
    return sets.reduce(intersect);
  },
});
defineBuiltin('union', {
  fn: ([s]) => [...setOfSets('union', s)].reduce(unite, setOf()),
});
