# L052-object-union

`object.union(a, b)` and `object.union_n(list)`: the recursive merge.

- A key present in both operands takes the recursive union of its two values when both are objects;
  every other conflict takes the right operand's value, however deep (arrays, sets and scalars are
  replaced whole, never merged).
- Keys may be any value; key sameness is value equality.
- `object.union_n` folds the merge left to right over an array of objects, so later elements win;
  the empty array unions to `{}`.
- Operand refusals are `eval_type_error` in OPA's words: `object.union: operand <pos> must be object
  but got <type>`, and for a non-object element `object.union_n: operand 1 must be array of objects
  but got array containing <type>`.
