# L053-object-subset — object.subset

`object.subset(super, sub)` answers whether `sub` is a subset of `super`, following OPA v1.23.0's
`builtinObjectSubset` dispatch on the operand pair:

- **Both objects** — recursive: every key of `sub` must stand in `super` (keys by value, composite keys included),
  and the value under it must be equal or itself a subset. The recursion descends only when both values are
  objects, both sets, or both arrays; a nested array against a nested set (or any other mismatched pair) is
  compared for equality only.
- **Both sets** — every element of `sub` is contained in `super` by value. No recursion: a nested set matches
  only an equal nested set.
- **Both arrays** — `sub` appears in `super` as one contiguous run of equal elements (so `[2, 4]` is not a subset
  of `[1, 2, 3, 4]`, while `[2, 3]` is). No recursion into elements. The empty array is a subset of every array,
  including the empty array.
- **Array super, set sub** — OPA counts the elements of `super`, in order, that stand in `sub`, and answers true
  once the count reaches `sub`'s size. Duplicates in `super` count each time (`object.subset([1, 1], {1, 2})` is
  true), and an empty `super` never reaches the count (`object.subset([], set())` is false, while
  `object.subset([1], set())` is true).

Every other pairing — set super with array sub, object against set/array, a scalar reached through `input` — is
refused with `eval_type_error: object.subset: both arguments object.subset must be of the same type or array and
set` (undefined instead when builtin errors are not strict). A literally scalar operand is refused earlier by the
catalogue's compile-time type check.
