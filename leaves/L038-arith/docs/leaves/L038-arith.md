# L038-arith

Arithmetic: `plus`, `minus`, `mul`, `div`, `rem` and the exports `add`, `subtract`, `multiply`, `divide`.

Numbers are exact decimals (signed bigint coefficient at a decimal scale), so `+`, `-` and `*` are exact at any
precision and a result's text is its plain decimal with trailing fractional zeros trimmed. Division is exact when
the quotient terminates within 30 fractional digits, otherwise the double OPA prints. Remainder is integer
remainder with the dividend's sign, accepts integral floats, and refuses a non-integral operand ("modulo on
floating-point number") and a zero divisor ("modulo by zero"). `minus` over two sets is set difference; a
mismatched operand is an `eval_type_error` naming the operand position. The five names are retired from the
evaluator's SIMPLE_BUILTINS stopgap so the builtin table answers them.
