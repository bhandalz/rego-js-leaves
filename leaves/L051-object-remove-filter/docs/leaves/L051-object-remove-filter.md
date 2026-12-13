# L051-object-remove-filter

`object.remove(object, keys)` and `object.filter(object, keys)`, OPA v1.23.0 semantics
(topdown/builtins.go: builtinObjectRemove, builtinObjectFilter).

- Flat and top-level only: neither builtin recurses into nested objects.
- The `keys` operand names the keys: a set's or an array's elements, or an object's keys.
  An object's values are ignored however deeply nested — `object.remove({"a": {"b": {"c": 2}}, "x": 123},
  {"a": {"b": {"foo": "bar"}}})` is `{"x": 123}`, the whole `"a"` gone.
- Keys may be any value (arrays, sets, null, booleans, numbers), matched by value equality.
- `object.remove` drops named keys that are present; absent keys are no error.
  `object.filter` keeps only named keys that are present. Both are idempotent and return a
  fresh object sharing the surviving values; the input is never mutated.
- Operand errors are `eval_type_error` in OPA's words: `object.remove: operand 1 must be
  object but got <type>` and `object.remove: operand 2 must be one of {object, set, array}
  but got <type>` (same for `object.filter`). Strict mode decides whether they stop the
  query or leave the call undefined.
