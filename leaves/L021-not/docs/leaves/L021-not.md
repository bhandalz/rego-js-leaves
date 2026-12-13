# L021-not — Negation: `not expr`, undefined as true

Registers syntax literal `not` and node `Not`, and intercepts literal evaluation for negated literals.

- `not expr` holds exactly when the inner literal has no way to hold under the bindings around it: the
  expression is `false`, undefined, or (non-strict) a builtin error set aside. This covers negated calls and
  unifications (`not x = 1`, `not count(xs) = 2`), which the core stopgap refused outright.
- Nothing binds out of a negation; variables bound around it are seen inside. Errors OPA reports (strict builtin
  errors, conflicts) propagate through the negation.
- The explicit body `not { … }` negates a conjunction; its `:=`/`some` locals are its own scope, checked like a
  body (undefined functions and double assignment inside are compile errors). The body rides in the core's
  body-carrying literal shape so resolution and checks descend into it. A set or object term (`not {1, 2}`,
  `not {"a": 1}`) still negates as a term: it is no body, so that reading falls back to the expression.
- `with` modifiers apply inside the negation (`not input.b = 1 with input as …`).

Known limits, both outside this leaf: safety reordering (`not a = f(1); a = f(2)` is still `var a is unsafe`
until L031-safety/L016-imports land) and `not (a or b)` grouping (L037-logic-ops). Public examples: 12/14 pass;
ex12/ex13 need those unlanded leaves and are unchanged from the stub.
