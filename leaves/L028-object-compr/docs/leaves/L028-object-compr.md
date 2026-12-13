# L028-object-compr

Object comprehensions `{k: v | body}` and their key conflict.

- Syntax: the `comprehension`/`object` entry is called with the first entry's key and value read and the `|`
  consumed (L014-collections hands it over); it reads the body up to the closing brace. An empty body is a
  parse error, as in OPA.
- Evaluation: the body runs under the env around the comprehension, so captured variables are plain lookup and
  nothing the body binds escapes; the object is yielded once, under the given env. For every way the body
  holds, the key and then the value are evaluated under that way's bindings; a way whose key or value is
  undefined contributes no entry, and a body that never holds gives `{}`.
- Key conflict: two entries with equal keys and equal values are one entry (the first key's spelling stands);
  equal keys with differing values throw `eval_conflict_error` with OPA's message `object keys must be unique`.
  Keys may be any value, as in an object term.

Known limits inherited from landed ancestors: the head's key and value are terms of their own with no operator
in them (L014's leading-element rule), and a `:=`/`some` inside the body does not shadow a same-named variable
already bound outside in a query (the core keeps locals by source name; the locals stage checks a copy).
