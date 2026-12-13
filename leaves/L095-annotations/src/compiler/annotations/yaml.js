// A YAML subset for METADATA blocks (L095-annotations): block mappings and sequences, flow collections, plain,
// single- and double-quoted scalars, block scalars, numbers, booleans and null — the shapes an annotation's YAML
// takes. Values are plain JS (objects, arrays, strings, numbers, booleans, null). A malformed document throws
// YamlError with the 1-based line inside the block, in go-yaml's words where they are known.

import { fail, parseDoubleQuoted, parseSingleQuoted, plainScalar, stripComment, YamlError } from './scalar.js';

export { YamlError };


/** The go-yaml tag of a parsed value, for unmarshal error messages. */
export function yamlTag(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'seq';
  if (typeof v === 'object') return 'map';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  return 'str';
}

// Flow collections and scalars on one logical line: parseFlow(text, line) -> value, consuming all of text.
function parseFlow(s, line) {
  let i = 0;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  function value() {
    ws();
    if (i >= s.length) fail(line, 'did not find expected node content');
    const c = s[i];
    if (c === '[') {
      i++;
      const out = [];
      ws();
      if (s[i] === ']') {
        i++;
        return out;
      }
      for (;;) {
        out.push(value());
        ws();
        if (s[i] === ',') {
          i++;
          ws();
          if (s[i] === ']') {
            i++;
            return out;
          }
          continue;
        }
        if (s[i] === ']') {
          i++;
          return out;
        }
        fail(line, "did not find expected ',' or ']'");
      }
    }
    if (c === '{') {
      i++;
      const out = {};
      ws();
      if (s[i] === '}') {
        i++;
        return out;
      }
      for (;;) {
        const k = value();
        ws();
        let v = null;
        if (s[i] === ':') {
          i++;
          v = value();
        }
        out[String(k)] = v;
        ws();
        if (s[i] === ',') {
          i++;
          ws();
          if (s[i] === '}') {
            i++;
            return out;
          }
          continue;
        }
        if (s[i] === '}') {
          i++;
          return out;
        }
        fail(line, "did not find expected ',' or '}'");
      }
    }
    if (c === '"') {
      const r = parseDoubleQuoted(s.slice(i), line);
      i = s.length - r.rest.length;
      return r.value;
    }
    if (c === "'") {
      const r = parseSingleQuoted(s.slice(i), line);
      i = s.length - r.rest.length;
      return r.value;
    }
    // Plain scalar: up to a flow indicator or a ": " / trailing ":".
    let j = i;
    while (j < s.length && !',[]{}'.includes(s[j])) {
      if (s[j] === ':' && (j + 1 >= s.length || /[\s,[\]{}]/.test(s[j + 1]))) break;
      j++;
    }
    const text = s.slice(i, j).trim();
    if (text === '') fail(line, 'did not find expected node content');
    i = j;
    return plainScalar(text);
  }
  const v = value();
  ws();
  if (i < s.length) fail(line, 'did not find expected node content');
  return v;
}

// Split "key: rest" at the mapping colon (outside quotes/flow), or null when the line is no mapping entry.
function splitKey(s) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ':' && depth === 0 && (i + 1 >= s.length || /\s/.test(s[i + 1]))) {
      const keyText = s.slice(0, i).trim();
      if (keyText === '') return null;
      return { keyText, rest: s.slice(i + 1).trim() };
    }
  }
  return null;
}

function keyValue(keyText, line) {
  if (keyText.startsWith('"')) return parseDoubleQuoted(keyText, line).value;
  if (keyText.startsWith("'")) return parseSingleQuoted(keyText, line).value;
  return String(plainScalar(keyText));
}

/**
 * parseYaml(text): the YAML document `text` as plain JS, or null for an empty document. Throws YamlError.
 * Block structure by indentation; a mapping value or sequence item may be a nested block, a flow collection,
 * a block scalar (| or >), or a scalar. Multi-line plain scalars fold with single spaces.
 */
export function parseYaml(text) {
  const raw = text.split('\n');
  const lines = [];
  raw.forEach((r, idx) => {
    const noCr = r.replace(/\r$/, '');
    if (/^\s*$/.test(noCr) || /^\s*#/.test(noCr)) return;
    const indent = noCr.match(/^ */)[0].length;
    if (noCr[indent] === '\t') fail(idx + 1, 'found character that cannot start any token');
    lines.push({ indent, text: noCr.slice(indent), line: idx + 1, raw: noCr });
  });
  if (lines.length === 0) return null;
  if (lines[0].text === '---') lines.shift();
  if (lines.length === 0) return null;
  let pos = 0;

  function blockScalar(header, parentIndent, line) {
    const m = header.match(/^([|>])([+-]?)([1-9]?)\s*(#.*)?$/);
    if (!m) fail(line, 'did not find expected comment or line break');
    const folded = m[1] === '>';
    const chomp = m[2];
    const parts = [];
    let blockIndent = m[3] ? parentIndent + Number(m[3]) : null;
    while (pos < lines.length) {
      const l = lines[pos];
      if (blockIndent === null) {
        if (l.indent <= parentIndent) break;
        blockIndent = l.indent;
      }
      if (l.indent < blockIndent) break;
      parts.push(l.raw.slice(blockIndent));
      pos++;
    }
    let body = folded
      ? parts.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ')
      : parts.join('\n');
    if (parts.length > 0) body += '\n';
    if (chomp === '-') body = body.replace(/\n+$/, '');
    else if (chomp !== '+') body = body.replace(/\n+$/, '\n');
    return body;
  }

  // An inline value after "key:" or "- ": flow, quoted, block scalar, or plain (folding deeper lines).
  function inlineValue(text, indent, line) {
    const s = stripComment(text).trim();
    if (s === '') return null;
    if (s[0] === '|' || s[0] === '>') return blockScalar(s, indent, line);
    if (s[0] === '[' || s[0] === '{') return parseFlow(s, line);
    if (s[0] === '"') {
      const r = parseDoubleQuoted(s, line);
      if (r.rest.trim() !== '') fail(line, 'did not find expected comment or line break');
      return r.value;
    }
    if (s[0] === "'") {
      const r = parseSingleQuoted(s, line);
      if (r.rest.trim() !== '') fail(line, 'did not find expected comment or line break');
      return r.value;
    }
    if (s[0] === '&' || s[0] === '*' || s[0] === '!') fail(line, 'did not find expected node content');
    let plain = s;
    while (pos < lines.length && lines[pos].indent > indent && splitKey(lines[pos].text) === null &&
           !lines[pos].text.startsWith('- ')) {
      plain += ' ' + stripComment(lines[pos].text).trim();
      pos++;
    }
    return plainScalar(plain);
  }

  function parseBlock(minIndent) {
    if (pos >= lines.length || lines[pos].indent < minIndent) return null;
    const first = lines[pos];
    const indent = first.indent;
    if (first.text === '-' || first.text.startsWith('- ')) {
      const out = [];
      while (pos < lines.length && lines[pos].indent === indent &&
             (lines[pos].text === '-' || lines[pos].text.startsWith('- '))) {
        const l = lines[pos];
        const itemText = l.text === '-' ? '' : l.text.slice(2);
        const itemIndent = indent + 2;
        pos++;
        if (itemText.trim() === '') {
          out.push(parseBlock(indent + 1));
        } else if (splitKey(itemText) !== null && !itemText.startsWith('{') && !itemText.startsWith('[')) {
          // A mapping whose first entry shares the dash line; rewrite it as a block line.
          lines.splice(pos, 0, { indent: itemIndent, text: itemText, line: l.line, raw: ' '.repeat(itemIndent) + itemText });
          out.push(parseBlock(itemIndent));
        } else {
          out.push(inlineValue(itemText, indent, l.line));
        }
      }
      return out;
    }
    if (splitKey(first.text) !== null) {
      const out = {};
      while (pos < lines.length && lines[pos].indent === indent && splitKey(lines[pos].text) !== null) {
        const l = lines[pos];
        const { keyText, rest } = splitKey(l.text);
        const key = keyValue(keyText, l.line);
        pos++;
        if (rest !== '') out[key] = inlineValue(rest, indent, l.line);
        else if (pos < lines.length && lines[pos].indent > indent) out[key] = parseBlock(indent + 1);
        else if (pos < lines.length && lines[pos].indent === indent &&
                 (lines[pos].text === '-' || lines[pos].text.startsWith('- '))) {
          out[key] = parseBlock(indent); // a sequence may sit at its key's indent
        } else out[key] = null;
      }
      return out;
    }
    // A lone scalar document.
    pos++;
    return inlineValue(first.text, indent, first.line);
  }

  const value = parseBlock(lines[0].indent);
  if (pos < lines.length) fail(lines[pos].line, 'did not find expected <document start>');
  return value;
}
