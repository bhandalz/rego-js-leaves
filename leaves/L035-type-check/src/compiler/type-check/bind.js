// Pattern binding for L035-type-check: the variables of a pattern take the parts of the type it is
// bound to, and a part that cannot meet its type is reported as the caller asks ('match' for a
// unification, a call's name for its output argument, silence where OPA reports nothing).

import { typeName } from '../../core/value.js';
import { ANY, compat, elementType, isAny, narrow, scalar, unionOf } from './types.js';

const isPattern = (t) => ['Var', 'ArrayTerm', 'ObjectTerm', 'SetTerm'].includes(t.kind);

/** Whether `term` binds variables as a pattern. */
export { isPattern };

function bindAny(checker, term, env) {
  if (term.kind === 'ArrayTerm' || term.kind === 'SetTerm') {
    term.items.forEach((item) => bindPattern(checker, item, ANY, env, null));
  }
  if (term.kind === 'ObjectTerm') {
    term.entries.forEach(([, value]) => bindPattern(checker, value, ANY, env, null));
  }
  return true;
}

function bindUnion(checker, term, type, env, mode) {
  const members = type.of.filter((m) => compat(checker.patternType(term, env), m));
  if (members.length === 0) {
    // A unification whose shapes cannot meet is undefined, not a match error (OPA checks the
    // equality operator strictly, unification only where a known type clashes).
    return mode === 'match' ? bindAny(checker, term, env) : checker.mismatch(mode);
  }
  if (term.kind === 'ArrayTerm') {
    return term.items.every((item, i) => bindPattern(checker, item, unionOf(members.map((m) => (
      m.kind === 'array' ? (m.static !== null ? m.static[i] ?? ANY : m.dynamic) : ANY
    ))), env, mode));
  }
  if (term.kind === 'ObjectTerm') {
    return term.entries.every(([key, value]) => {
      if (key.kind !== 'Scalar' || typeof key.value !== 'string') {
        return bindPattern(checker, value, ANY, env, null);
      }
      const values = members.map((m) => (m.kind === 'object'
        ? m.static?.find((f) => f.key === key.value)?.value ?? m.dynamic?.value ?? null : null));
      if (values.every((v) => v === null)) {
        return mode === 'match' ? bindPattern(checker, value, ANY, env, null) : checker.mismatch(mode);
      }
      return bindPattern(checker, value, unionOf(values.filter((v) => v !== null)), env, mode);
    });
  }
  return bindAny(checker, term, env);
}

function bindArray(checker, term, type, env, mode) {
  if (type.kind !== 'array') {
    return mode === 'match' ? bindAny(checker, term, env) : checker.mismatch(mode);
  }
  if (mode !== 'match' && type.static !== null && type.static.length !== term.items.length) {
    return checker.mismatch(mode);
  }
  return term.items.every((item, i) => bindPattern(
    checker, item, type.static !== null ? type.static[i] ?? ANY : type.dynamic, env, mode,
  ));
}

function bindObject(checker, term, type, env, mode) {
  if (type.kind !== 'object') {
    return mode === 'match' ? bindAny(checker, term, env) : checker.mismatch(mode);
  }
  return term.entries.every(([key, value]) => {
    if (key.kind === 'Scalar' && typeof key.value === 'string') {
      const field = type.static?.find((f) => f.key === key.value);
      const valueType = field?.value ?? type.dynamic?.value;
      if (valueType === undefined) {
        return mode === 'match' ? bindPattern(checker, value, ANY, env, null) : checker.mismatch(mode);
      }
      return bindPattern(checker, value, valueType, env, mode);
    }
    checker.infer(key, env);
    return bindPattern(checker, value, elementType(type), env, mode);
  });
}

/**
 * Binds pattern `term`'s variables to the parts of `type` in `env`; false where a part cannot
 * meet its type, reported by `mode`.
 */
export function bindPattern(checker, term, type, env, mode) {
  if (term.kind === 'Var') {
    const known = env.get(term.name);
    if (known !== undefined && narrow(known, type) === null) return checker.mismatch(mode);
    checker.narrowVar(term.name, type, env);
    return true;
  }
  if (term.kind === 'Scalar') {
    if (compat(scalar(typeName(term.value)), type)) return true;
    // In a unification only a scalar meeting a different scalar kind clashes; a composite shape
    // that cannot meet is undefined.
    const clash = mode !== 'match' || ['null', 'boolean', 'number', 'string'].includes(type.kind)
      || (type.kind === 'any' && type.of.every((m) => m.kind !== typeName(term.value)));
    return clash ? checker.mismatch(mode) : true;
  }
  if (isAny(type)) return bindAny(checker, term, env);
  if (type.kind === 'any') return bindUnion(checker, term, type, env, mode);
  if (term.kind === 'ArrayTerm') return bindArray(checker, term, type, env, mode);
  if (term.kind === 'SetTerm') {
    if (type.kind !== 'set') {
      return mode === 'match' ? bindAny(checker, term, env) : checker.mismatch(mode);
    }
    return term.items.every((item) => bindPattern(checker, item, type.of, env, mode));
  }
  if (term.kind === 'ObjectTerm') return bindObject(checker, term, type, env, mode);
  if (compat(checker.infer(term, env), type)) return true;
  return mode === 'match' ? true : checker.mismatch(mode);
}

/** A unification of `a` and `b`: patterns bind, types that cannot meet are a match error. */
export function unify(checker, a, b, env) {
  if (isPattern(a) && !isPattern(b)) {
    return bindPattern(checker, a, checker.infer(b, env), env, 'match');
  }
  if (isPattern(b) && !isPattern(a)) {
    return bindPattern(checker, b, checker.infer(a, env), env, 'match');
  }
  if (isPattern(a) && isPattern(b)) {
    const ok = bindPattern(checker, b, checker.patternType(a, env), env, 'match');
    return bindPattern(checker, a, checker.patternType(b, env), env, 'match') && ok;
  }
  if (!compat(checker.infer(a, env), checker.infer(b, env))) return checker.mismatch('match');
  return true;
}
