# L050-object-get-keys

`object.get(object, key, default)` and `object.keys(object)`, OPA v1.23.0 semantics
(`topdown/builtins.go`: `builtinObjectGet`, `builtinObjectKeys`).

- A non-array key is looked up whole, by value equality (`1` finds `1.0`'s entry; composite keys work).
  Missing key answers the default.
- An array key is a path walked from the object: object steps look the step up as a key, array steps
  take a whole-number index in range. Any step that cannot be taken — missing key, out-of-range,
  negative or fractional index, a scalar or set in the way — answers the default; it never errors.
  An empty path answers the object itself. To fetch an array-keyed entry, wrap the key: `[[1, 2]]`.
- `object.keys` answers the set of the object's keys (any values), iterated in `compare()` order.
- Operand 1 of both must be an object: `eval_type_error: object.get: operand 1 must be object but
  got <type>` (likewise `object.keys`), via `core/operands.js`; literal wrong types are refused at
  compile time by the catalogue. Strictness is the evaluator's business.

Verification: `test/L050-object-get-keys.js` (with L011/L012/L013: 32/32 pass); all 24 public
L050 examples match expect; full examples run (2,172 cases) changes exactly the 24 L050 records
vs the stub baseline (651 → 673 results), zero regressions.
