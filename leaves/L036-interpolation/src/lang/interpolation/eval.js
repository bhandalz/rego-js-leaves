// Evaluating a Template (DESIGN.md "Evaluation"): its parts left to right, each expression's values under
// what the parts before it bound, a string part as itself and any other value in its Rego text
// (core/text.js). An expression with no value is the text `<undefined>` and binds nothing, so a template
// string itself is never undefined. Matching one against a known string (a function argument pattern)
// reads the literal parts off the string and binds a bare variable part to the text between them.

import { evaluate } from '../../core/eval.js';
import { textOf } from '../../core/text.js';
import { equal, isArray, isObject, objectOf } from '../../core/value.js';

export const UNDEFINED_TEXT = '<undefined>';

/** A value as a template string writes it: a string as itself, anything else in its Rego text. */
export const partText = (value) => (typeof value === 'string' ? value : textOf(value));

function setAtPath(doc, path, value) {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  const pairs = isObject(doc) ? doc.entries().filter(([k]) => !equal(k, head)) : [];
  pairs.push([head, setAtPath(isObject(doc) ? doc.get(head) : undefined, rest, value)]);
  return objectOf(pairs);
}

// The [value, env] pairs of one expression part, a `with` modifier's document swapped in for it alone.
function* partValues(part, env) {
  if (!part.with) {
    yield* evaluate(part, env);
    return;
  }
  const apply = function* (index, ctx, e) {
    if (index === part.with.length) {
      for (const [v, e2] of evaluate(part, e.withContext(ctx))) yield [v, e2.withContext(env.ctx)];
      return;
    }
    const { target, value } = part.with[index];
    for (const [v, e2] of evaluate(value, e)) {
      const path = target.path.map((s) => (s.kind === 'Scalar' ? s.value : undefined));
      if (path.includes(undefined)) continue;
      let next = null;
      if (target.head.name === 'input') next = ctx.derive({ input: setAtPath(ctx.input, path, v) });
      else if (target.head.name === 'data') next = ctx.derive({ data: setAtPath(ctx.data, path, v) });
      if (next !== null) yield* apply(index + 1, next, e2);
    }
  };
  yield* apply(0, env.ctx, env);
}

function* evalParts(parts, index, env, acc) {
  if (index === parts.length) {
    yield [acc, env];
    return;
  }
  const part = parts[index];
  if (typeof part === 'string') {
    yield* evalParts(parts, index + 1, env, acc + part);
    return;
  }
  let any = false;
  for (const [value, e] of partValues(part, env)) {
    any = true;
    yield* evalParts(parts, index + 1, e, acc + partText(value));
  }
  if (!any) yield* evalParts(parts, index + 1, env, acc + UNDEFINED_TEXT);
}

/** evaluate(Template node, env): the string it writes, once per way its expressions take values. */
export function evalTemplate(node, env) {
  return evalParts(node.parts, 0, env, '');
}

/** internal.template_string(parts): the parts joined as a template string writes them. */
export function templateString(args) {
  const parts = args[0];
  if (!isArray(parts)) return undefined;
  return parts.map(partText).join('');
}

// The envs under which parts[index..] write the rest of `text`: a literal part is read off the front, an
// expression part takes each of its values' text (or <undefined>), and a bare unbound variable part binds
// to a stretch of the text, shortest first, that lets the rest match.
function* matchParts(parts, index, text, env) {
  if (index === parts.length) {
    if (text === '') yield env;
    return;
  }
  const part = parts[index];
  if (typeof part === 'string') {
    if (text.startsWith(part)) yield* matchParts(parts, index + 1, text.slice(part.length), env);
    return;
  }
  let any = false;
  for (const [value, e] of partValues(part, env)) {
    any = true;
    const written = partText(value);
    if (text.startsWith(written)) yield* matchParts(parts, index + 1, text.slice(written.length), e);
  }
  if (any) return;
  if (text.startsWith(UNDEFINED_TEXT)) {
    yield* matchParts(parts, index + 1, text.slice(UNDEFINED_TEXT.length), env);
  }
  if (part.kind === 'Var' && env.lookup(part.name) === undefined) {
    for (let end = 0; end <= text.length; end++) {
      yield* matchParts(parts, index + 1, text.slice(end), env.bind(part.name, text.slice(0, end)));
    }
  }
}

/** match(Template node, value, env): the envs under which the template writes the string `value`. */
export function matchTemplate(node, value, env) {
  if (typeof value !== 'string') return [];
  return matchParts(node.parts, 0, value, env);
}
