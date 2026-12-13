# L049-sets

`&` (`and`), `|` (`or`), `intersection`, `union` in `src/builtins/sets.js`.

- `a & b`: elements of both sets; `a | b`: elements of either. Element identity is by value
  (`core/value.js` `keyOf`), so composite elements (arrays, objects, nested sets) match by value and
  `1` matches `1.0`.
- `intersection(s)` folds `&` over a set of sets; `intersection(set())` is the empty set.
  `union(s)` folds `|`; `union(set())` is the empty set.
- Operand types follow the catalogue declarations (`set[any]`, `set[set[any]]`): a wrong type is an
  `eval_type_error` in OPA's words (`<name>: operand <pos> must be set but got <type>`, and
  `must be set of sets but got set containing <type>` for a non-set element), undefined in non-strict
  mode and thrown in strict mode, as with every builtin. The operations themselves never fail.

Verified: `node --test test/L049-sets.js` plus L011/L012/L013 suites green; all 12
`examples/L049-sets.json` cases produce their expected results; full examples run gains 18 results
(12 L049 + 6 downstream count/sort cases) with zero regressions against the stub head.
