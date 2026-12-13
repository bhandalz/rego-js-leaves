# L095-annotations

METADATA comment blocks: the `annotations` compile stage (`parseAnnotations(program)` in
`src/compiler/annotations.js`, registered with `defineStage('annotations', …)`).

- A block is consecutive comment lines whose first line is exactly `METADATA` after the `#`; the following
  lines, `#` and one space stripped, are YAML (`src/compiler/annotations/yaml.js` + `scalar.js`: block
  mappings/sequences, flow collections, plain/single/double-quoted scalars, block scalars, numbers,
  booleans, null).
- Fields validated against OPA's annotation shape: `scope`, `title`, `description`, `authors` (strings
  `Name <email>` or `{name, email}`), `organizations`, `related_resources` (string or
  `{ref, description}`), `schemas` (exactly one of `input`/`data` each), `entrypoint` (boolean), `custom`
  (object). Unknown fields and wrong types are `rego_compile_error`s in go-yaml unmarshal words; malformed
  YAML is `failed to parse annotation: yaml: line N: …`.
- Placement: a block directly above a rule attaches to that rule (default scope `rule`); a block before the
  first rule otherwise attaches to the package (default scope `package`); blocks chained by single blank
  lines attach where the last one does. Orphan blocks, scope/placement mismatches (`rule`/`document` not on
  a rule, `package`/`subpackages` not on a package), invalid scopes, and `entrypoint: true` outside
  rule/document scope are compile errors, all collected in module order.
- Attached annotations land on `rule.annotations` / `module.annotations` and in `program.annotations` as
  `{annotations, path, scope}` for the metadata builtins (L096). Valid annotations do not change evaluation.

Known limits: YAML anchors/aliases/tags are refused; schema contents are not themselves validated.
