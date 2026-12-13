// L068-walk: walk(x) yields [path, value] for x itself and every value inside it, depth-first pre-order
// (DESIGN.md "Leaves"; OPA v1.23.0 builtinWalk). The path is the array of keys from x down to the value:
// an array index as a number, an object key as itself, a set element as itself. Objects and sets are
// visited in compare() order, as OPA's sorted iteration does. Each yielded path is its own array, never
// shared or mutated afterwards (OPA issue 7656). Any value may be walked; a scalar yields just [[], x].

import { num } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoObject, RegoSet, arrayOf } from '../core/value.js';

function* walk([root]) {
  // Explicit stack, children pushed in reverse so they pop in visit order; deep documents do not
  // overflow the call stack.
  const stack = [[arrayOf(), root]];
  while (stack.length > 0) {
    const [path, value] = stack.pop();
    yield arrayOf([path, value]);
    const children = [];
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) children.push([num(i), value[i]]);
    } else if (value instanceof RegoObject) {
      for (const [k, v] of value.entries()) children.push([k, v]);
    } else if (value instanceof RegoSet) {
      for (const el of value.values()) children.push([el, el]);
    }
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push([arrayOf([...path, children[i][0]]), children[i][1]]);
    }
  }
}

defineBuiltin('walk', { relation: walk });
