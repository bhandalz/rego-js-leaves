# L057-trim

`trim`, `trim_left`, `trim_right`, `trim_prefix`, `trim_suffix`, `trim_space` — Go's `strings.Trim*`
verbatim, as OPA calls them.

- `trim(s, cutset)` / `trim_left` / `trim_right`: the cutset is a set of runes; leading/trailing runes
  appearing anywhere in it are removed repeatedly. Empty cutset removes nothing.
- `trim_prefix(s, p)` / `trim_suffix(s, p)`: removes the whole second string once when it is a
  prefix/suffix, otherwise returns `s` unchanged. Empty prefix/suffix changes nothing.
- `trim_space(s)`: removes leading/trailing runes where Go's `unicode.IsSpace` holds — `\t \n \v \f \r`,
  space, U+0085, U+00A0, the Zs spaces, U+2028, U+2029. Deliberately not JavaScript `\s`: U+0085 is in,
  U+FEFF is out.

Trimming walks code points, so astral runes in the string or cutset trim whole. Wrong operand types are
refused at run time in OPA's words (`trim: operand 1 must be string but got number`, `eval_type_error`);
strictness is the evaluator's business.

Verification: `test/L057-trim.js` plus L011/L012/L013 suites 33/33; all 2,172 public examples 651 → 670
results, exactly 19 records changed (all L057), zero regressions; the 18 in-scope L057 examples match
expect (the rest need unlanded L017/L019/L021/L038/L055).
