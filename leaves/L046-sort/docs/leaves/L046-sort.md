# L046-sort — `sort`

`sort(x)` for an array or a set `x` answers its elements as an array in OPA's total order of values
(`ast.Compare`: null < boolean < number < string < array < object < set, then within the type), the
order `core/value.js`'s `compare()` already implements for L015-compare. A set iterates in that order,
so its `values()` is the answer; an array is copied before sorting, so the operand is never mutated and
equal elements (e.g. `3.5` and `3.50`) keep their input order.

Any other operand type is refused with `eval_type_error: sort: operand 1 must be one of {array, set}
but got <type>`; a literal of the wrong type is refused earlier by the catalogue type check, as in OPA.
Whether a refusal stops the query or only leaves the call undefined is the evaluator's strictness call,
not this builtin's. An undefined operand leaves the call undefined.
