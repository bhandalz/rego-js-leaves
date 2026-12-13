# L016-imports

Registers the `imports` compile stage (`resolveImports`), the first stage of the pipeline.

- `import data.…` and `import input.…`, with or without `as`, name the last path segment (or the alias) in
  that module only. Every use of the name in the module's rules — value, key, head path segments, body,
  `else` chain, `with` modifiers, call heads — is rewritten to the imported ref before the modules stage
  runs, so an imported function is callable by its imported name and an imported `input` path is simply
  undefined when the input has no such path.
- The imported name shadows a rule of the same name in the module's package (the import wins, as in OPA);
  a local declared by `:=` or `some`, a `some … in` / `every` variable, a comprehension local, or a
  function argument of that name shadows the import. A rule head's own name is never an import's.
- The no-op imports `rego.v1`, `rego.v2`, `future.keywords`, and `future.keywords.<keyword>` for
  `and contains every if in not or` are accepted and introduce no name (the parser has already recorded
  the `and`/`or` enablement in the module's `logic`).
- Compile errors, in OPA's words: a second import of a name already imported (including a repeated no-op
  import) is `import must not shadow <the first import>`; a name of `data` or `input` — by alias, by last
  segment, or by importing the bare root — is `import must not shadow data` / `input`; any other path
  under `future` or `rego` is `unexpected import path, must be one of: {…}, got: <path>`; a non-ground
  segment in a `data`/`input` path is `unexpected import path, got: <path>`. A ground non-string tail
  without an alias (e.g. `import data.a[1]`) imports no name and is left alone.
