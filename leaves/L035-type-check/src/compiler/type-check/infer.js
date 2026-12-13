// Inference for L035-type-check: a body's variables take the types their bindings give them, a call
// is checked against its declaration (the catalogue's for a builtin, the inferred one for a
// function), and a unification or equality of types that cannot meet is a match error, as OPA's
// type checker reports each. Only a type known to clash is reported: input, base data and an
// unbound variable are any, and meet everything.

import { catalogueEntry } from '../../core/catalogue.js';
import { CODES } from '../../core/errors.js';
import { typeName } from '../../core/value.js';
import { bindPattern, unify } from './bind.js';
import { inferRef, pathKey } from './refs.js';
import {
  ANY, compat, dynamicArray, elementType, keyType, narrow, objectType, scalar, setOfType,
  staticArray, unionOf,
} from './types.js';

export class Checker {
  constructor(program, ruleTypes, errors) {
    this.tree = program.tree;
    this.ruleTypes = ruleTypes;
    this.errors = errors;
  }

  error(message) {
    this.errors.push({ code: CODES.type, message });
  }

  mismatch(mode) {
    if (mode === 'match') this.error('match error');
    else if (mode !== null) this.error(`${mode}: invalid argument(s)`);
    return false;
  }

  narrowVar(name, type, env) {
    const known = env.get(name);
    if (known === undefined) env.set(name, type);
    else {
      const narrowed = narrow(known, type);
      if (narrowed !== null) env.set(name, narrowed);
    }
  }

  bindPattern(term, type, env, mode) {
    return bindPattern(this, term, type, env, mode);
  }

  // The type of `term` as a pattern: its variables take their known types, any where unknown.
  patternType(term, env) {
    switch (term.kind) {
      case 'Var': return env.get(term.name) ?? ANY;
      case 'Scalar': return scalar(typeName(term.value));
      case 'ArrayTerm': return staticArray(term.items.map((item) => this.patternType(item, env)));
      case 'SetTerm':
        return setOfType(unionOf(term.items.map((item) => this.patternType(item, env))));
      case 'ObjectTerm': return this.objectTermType(term, env, true);
      default: return this.infer(term, env);
    }
  }

  objectTermType(term, env, pattern = false) {
    const fields = [];
    const dynKeys = [];
    const dynValues = [];
    const typeOf = (t) => (pattern ? this.patternType(t, env) : this.infer(t, env));
    for (const [key, value] of term.entries) {
      const valueType = typeOf(value);
      if (key.kind === 'Scalar' && typeof key.value === 'string') {
        const seen = fields.find((f) => f.key === key.value);
        if (seen === undefined) fields.push({ key: key.value, value: valueType });
        else seen.value = unionOf([seen.value, valueType]);
      } else {
        dynKeys.push(typeOf(key));
        dynValues.push(valueType);
      }
    }
    const dynamic = dynKeys.length === 0 ? null
      : { key: unionOf(dynKeys), value: unionOf(dynValues) };
    return objectType(fields, dynamic);
  }

  infer(term, env) {
    switch (term.kind) {
      case 'Scalar': return scalar(typeName(term.value));
      case 'Var': return env.get(term.name) ?? ANY;
      case 'ArrayTerm': return staticArray(term.items.map((item) => this.infer(item, env)));
      case 'SetTerm':
        return setOfType(term.items.length === 0
          ? ANY : unionOf(term.items.map((item) => this.infer(item, env))));
      case 'ObjectTerm': return this.objectTermType(term, env);
      case 'Ref': return inferRef(this, term, env);
      case 'Call': return this.inferCall(term, env);
      case 'ArrayCompr': case 'SetCompr': case 'ObjectCompr': return this.comprType(term, env);
      case 'Template':
        term.parts.forEach((part) => { if (typeof part !== 'string') this.infer(part, env); });
        return scalar('string');
      default: return ANY;
    }
  }

  comprType(term, env) {
    const inner = new Map(env);
    this.checkBody(term.body, inner);
    if (term.kind === 'ObjectCompr') {
      return objectType([], {
        key: this.infer(term.key, inner), value: this.infer(term.value, inner),
      });
    }
    const elem = this.infer(term.term, inner);
    return term.kind === 'ArrayCompr' ? dynamicArray(elem) : setOfType(elem);
  }

  // Arguments checked against `decls` (a type or null per argument), variables narrowed to them,
  // one invalid-argument error for the call where one cannot meet its declaration.
  checkArgs(node, decls, name, env) {
    const types = [];
    let bad = false;
    decls.forEach((decl, i) => {
      const arg = node.args[i];
      if (arg === undefined) return;
      const type = this.infer(arg, env);
      types.push(type);
      if (decl !== null && decl !== undefined) {
        if (!compat(type, decl)) bad = true;
        else if (arg.kind === 'Var') this.narrowVar(arg.name, decl, env);
      }
    });
    if (bad) this.error(`${name}: invalid argument(s)`);
    return types;
  }

  // The output argument, where the call has one more argument than its arity: bound to the
  // result, an invalid argument where it cannot hold it.
  outputArg(node, arity, result, name, env) {
    if (node.args.length > arity) this.bindPattern(node.args[arity], result, env, name);
    return result;
  }

  builtinCall(node, env, name) {
    if (name === 'eq' || name === 'assign' || name === 'equal') {
      if (node.args.length < 2) {
        node.args.forEach((arg) => this.infer(arg, env));
        return scalar('boolean');
      }
      if (name === 'eq') unify(this, node.args[0], node.args[1], env);
      else if (name === 'assign') {
        this.bindPattern(node.args[0], this.infer(node.args[1], env), env, 'match');
      } else {
        const [a, b] = node.args.slice(0, 2).map((arg) => this.infer(arg, env));
        if (!compat(a, b, true)) this.mismatch('match');
        return this.outputArg(node, 2, scalar('boolean'), name, env);
      }
      return scalar('boolean');
    }
    const entry = catalogueEntry(name);
    if (entry === undefined) {
      node.args.forEach((arg) => this.infer(arg, env));
      return ANY;
    }
    this.checkArgs(node, entry.decl.args, name, env);
    // The declaration's result type stands as written: OPA does not refine it from the
    // arguments (sort([1]) is array[any], object.remove's result object[any: any]).
    return this.outputArg(node, entry.arity, entry.decl.result, name, env);
  }

  // A call of a user function: OPA checks no argument against the function's inferred
  // parameter types -- an argument no definition matches is undefined, not a type error --
  // and the output argument unifies with the result likewise. Only the result type, inferred
  // from the definitions, is known at the call.
  functionCall(node, env, path) {
    const info = this.ruleTypes.get(pathKey(path));
    const arity = info?.params?.length ?? node.args.length;
    node.args.slice(0, arity).forEach((arg) => this.infer(arg, env));
    const result = info?.type ?? ANY;
    if (node.args.length > arity) this.bindPattern(node.args[arity], result, env, null);
    return result;
  }

  inferCall(node, env) {
    const { target } = node;
    if (target?.kind === 'builtin') return this.builtinCall(node, env, target.name);
    if (target?.kind === 'function') return this.functionCall(node, env, target.path);
    node.args.forEach((arg) => this.infer(arg, env));
    return ANY;
  }

  checkBody(body, env) {
    for (const lit of body) {
      for (const mod of lit.with ?? []) this.infer(mod.value, env);
      this.checkLiteral(lit, lit.negated ? new Map(env) : env);
    }
  }

  checkLiteral(lit, env) {
    switch (lit.kind) {
      case 'Expr': this.infer(lit.term, env); break;
      case 'Some':
        lit.vars.forEach((v) => { if (!env.has(v.name)) env.set(v.name, ANY); });
        break;
      case 'SomeIn': {
        const domain = this.infer(lit.domain, env);
        if (lit.key) this.bindPattern(lit.key, keyType(domain), env, null);
        this.bindPattern(lit.value, elementType(domain), env, null);
        break;
      }
      case 'Every': {
        const domain = this.infer(lit.domain, env);
        const inner = new Map(env);
        if (lit.key) this.bindPattern(lit.key, keyType(domain), inner, null);
        this.bindPattern(lit.value, elementType(domain), inner, null);
        this.checkBody(lit.body, inner);
        break;
      }
      case 'And':
        this.checkBody(lit.left, env);
        this.checkBody(lit.right, env);
        break;
      case 'Or':
        this.checkBody(lit.left, new Map(env));
        this.checkBody(lit.right, new Map(env));
        break;
      default: break;
    }
  }
}
