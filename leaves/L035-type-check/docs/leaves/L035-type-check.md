# L035-type-check

The type checker: the `functions` stage reports a call of an undefined function, and the `types`
stage checks every rule body and the query against the catalogue's builtin declarations and the
types the rules and functions themselves infer, in OPA's words (`rego_type_error`).

- A rule's type is the union of its definitions' value types; a partial set's is a set of its
  elements, a partial object's an object of its key and value types, a function's result the union
  of its definitions and its arguments the types its bodies constrain them to. Inference runs to a
  fixed point, so a use site is checked against the finished types.
- A body's variables take the types their bindings give them: an assignment, a unification, a
  call's output argument, a ref's variable segment, and the declaration of a builtin a variable is
  passed to.
- A call argument that cannot meet its declaration is `<name>: invalid argument(s)`; an equality
  or a unification of types that cannot meet is a `match error` (a unification whose composite
  shapes merely differ is undefined, as OPA decides); a ref into a known type that cannot resolve
  is an `undefined ref`.
- Input, base data and an unbound variable are `any`: only a type known to clash is reported.
