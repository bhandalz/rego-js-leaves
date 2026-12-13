# L068-walk

`walk(x)` as a relation: yields `[path, value]` for `x` itself and every value inside it,
depth-first pre-order (OPA v1.23.0 `builtinWalk`).

- The path is the array of keys from the root: an array index as a number, an object key as
  itself (any value), a set element as itself.
- Objects and sets are visited in `compare()` order, matching OPA's sorted iteration; arrays
  in index order.
- Each yielded path is a fresh array, never shared or mutated after yielding (OPA issue 7656).
- Any value may be walked; a scalar or empty collection yields just `[[], x]`. `walk` never
  errors on its operand. The two-argument form `walk(x, [path, value])` and the one-argument
  form under `:=`/`=` both iterate through the core's output-argument matching, so partially
  ground paths filter as in OPA.
- Implemented iteratively with an explicit stack, so deeply nested documents (probed at
  5000 levels) do not overflow the call stack.

Examples: ex3, ex4, ex5, ex7, ex9, ex12, ex14 pass in scope. ex1/ex2 need logic operators,
ex6/ex8/ex10 array comprehensions, ex11 `contains`, ex13 object comprehensions — all
unlanded leaves, unchanged by this leaf.
