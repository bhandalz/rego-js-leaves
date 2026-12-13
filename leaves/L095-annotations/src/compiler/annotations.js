// L095-annotations: METADATA comment blocks (DESIGN.md "Compile stages"): each block's YAML read, validated
// against OPA's annotation fields, and attached to its rule or package with its scope. The stage throws one
// rego_compile_error holding every annotation error it found, in module order.

import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { parseYaml, yamlTag, YamlError } from './annotations/yaml.js';

const SCOPES = ['rule', 'document', 'package', 'subpackages'];
const FIELDS = ['scope', 'title', 'description', 'authors', 'organizations', 'related_resources', 'schemas', 'entrypoint', 'custom'];

// The METADATA blocks of a module's comments: groups of consecutive comment lines whose first line, after the
// '#' and trimming, is exactly "METADATA". Each block: {yaml, startLine, endLine}.
function metadataBlocks(comments) {
  const blocks = [];
  let i = 0;
  while (i < comments.length) {
    const first = comments[i];
    if (first.text.replace(/^#/, '').trim() !== 'METADATA') {
      i++;
      continue;
    }
    const yamlLines = [];
    let endLine = first.line;
    let j = i + 1;
    while (j < comments.length && comments[j].line === endLine + 1) {
      yamlLines.push(comments[j].text.replace(/^# ?/, ''));
      endLine = comments[j].line;
      j++;
    }
    blocks.push({ yaml: yamlLines.join('\n'), startLine: first.line, endLine });
    i = j;
  }
  return blocks;
}

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function unmarshal(errors, value, into) {
  errors.push({
    code: CODES.compile,
    message: `failed to parse annotation: yaml: unmarshal errors: cannot unmarshal !!${yamlTag(value)} into ${into}`,
  });
}

function stringField(errors, ann, doc, field) {
  if (!(field in doc)) return;
  if (typeof doc[field] !== 'string') unmarshal(errors, doc[field], 'string');
  else ann[field] = doc[field];
}

function parseAuthor(errors, item) {
  if (typeof item === 'string') {
    const m = item.match(/^(.*?)\s*<([^<>]+)>\s*$/);
    if (m) return { name: m[1].trim(), email: m[2].trim() };
    return { name: item };
  }
  if (isMap(item)) {
    const author = {};
    for (const k of Object.keys(item)) {
      if (k !== 'name' && k !== 'email') {
        errors.push({ code: CODES.compile, message: `failed to parse annotation: yaml: unmarshal errors: field ${k} not found in type ast.AuthorAnnotation` });
      } else if (typeof item[k] !== 'string') unmarshal(errors, item[k], 'string');
      else author[k] = item[k];
    }
    return author;
  }
  unmarshal(errors, item, 'ast.AuthorAnnotation');
  return null;
}

function parseRelated(errors, item) {
  if (typeof item === 'string') return { ref: item };
  if (isMap(item)) {
    const rel = {};
    for (const k of Object.keys(item)) {
      if (k !== 'ref' && k !== 'description') {
        errors.push({ code: CODES.compile, message: `failed to parse annotation: yaml: unmarshal errors: field ${k} not found in type ast.RelatedResourceAnnotation` });
      } else if (typeof item[k] !== 'string') unmarshal(errors, item[k], 'string');
      else rel[k] = item[k];
    }
    return rel;
  }
  unmarshal(errors, item, 'ast.RelatedResourceAnnotation');
  return null;
}

// One block's YAML as an annotation object (scope not yet defaulted), collecting errors.
function readAnnotation(errors, block) {
  let doc;
  try {
    doc = parseYaml(block.yaml);
  } catch (e) {
    if (e instanceof YamlError) {
      errors.push({ code: CODES.compile, message: `failed to parse annotation: yaml: line ${e.line}: ${e.message}` });
      return null;
    }
    throw e;
  }
  if (doc === null) doc = {};
  if (!isMap(doc)) {
    unmarshal(errors, doc, 'ast.Annotation');
    return null;
  }
  const ann = {};
  for (const k of Object.keys(doc)) {
    if (!FIELDS.includes(k)) {
      errors.push({ code: CODES.compile, message: `failed to parse annotation: yaml: unmarshal errors: field ${k} not found in type ast.Annotation` });
    }
  }
  stringField(errors, ann, doc, 'scope');
  stringField(errors, ann, doc, 'title');
  stringField(errors, ann, doc, 'description');
  if ('entrypoint' in doc) {
    if (typeof doc.entrypoint !== 'boolean') unmarshal(errors, doc.entrypoint, 'bool');
    else ann.entrypoint = doc.entrypoint;
  }
  if ('authors' in doc) {
    if (!Array.isArray(doc.authors)) unmarshal(errors, doc.authors, '[]ast.AuthorAnnotation');
    else ann.authors = doc.authors.map((a) => parseAuthor(errors, a)).filter((a) => a !== null);
  }
  if ('organizations' in doc) {
    if (!Array.isArray(doc.organizations)) unmarshal(errors, doc.organizations, '[]string');
    else {
      ann.organizations = [];
      for (const o of doc.organizations) {
        if (typeof o !== 'string') unmarshal(errors, o, 'string');
        else ann.organizations.push(o);
      }
    }
  }
  if ('related_resources' in doc) {
    if (!Array.isArray(doc.related_resources)) unmarshal(errors, doc.related_resources, '[]ast.RelatedResourceAnnotation');
    else ann.related_resources = doc.related_resources.map((r) => parseRelated(errors, r)).filter((r) => r !== null);
  }
  if ('schemas' in doc) {
    if (!Array.isArray(doc.schemas)) unmarshal(errors, doc.schemas, '[]ast.SchemaAnnotation');
    else {
      ann.schemas = [];
      for (const s of doc.schemas) {
        if (!isMap(s)) {
          unmarshal(errors, s, 'ast.SchemaAnnotation');
          continue;
        }
        const keys = Object.keys(s).filter((k) => k === 'input' || k === 'data');
        for (const k of Object.keys(s)) {
          if (k !== 'input' && k !== 'data') {
            errors.push({ code: CODES.compile, message: `failed to parse annotation: yaml: unmarshal errors: field ${k} not found in type ast.SchemaAnnotation` });
          }
        }
        if (keys.length !== 1) {
          errors.push({ code: CODES.compile, message: 'schema annotation must specify exactly one of input or data' });
          continue;
        }
        ann.schemas.push({ [keys[0]]: s[keys[0]] });
      }
    }
  }
  if ('custom' in doc) {
    if (!isMap(doc.custom)) {
      errors.push({ code: CODES.compile, message: 'custom annotation must be an object' });
    } else ann.custom = doc.custom;
  }
  if (ann.scope !== undefined && !SCOPES.includes(ann.scope)) {
    errors.push({ code: CODES.compile, message: `invalid scope: ${ann.scope}` });
  }
  return ann;
}

function packagePath(mod) {
  return mod.package.path.map((s) => s.value);
}

function rulePath(mod, rule) {
  const path = [...packagePath(mod), rule.ref.head.name];
  for (const seg of rule.ref.path) {
    if (seg.kind !== 'Scalar') break;
    path.push(seg.value);
  }
  return path;
}

/**
 * parseAnnotations(program): the `annotations` stage. Each METADATA block is read and attached: directly above
 * a rule to that rule (default scope rule), before the first rule otherwise to the package (default scope
 * package). Attached annotations land on rule.annotations / module.annotations and in program.annotations as
 * {annotations, path, scope} for the metadata builtins. Scope/placement mismatches and entrypoint on a
 * package-scoped annotation are compile errors.
 */
export function parseAnnotations(program) {
  const errors = [];
  program.annotations = [];
  for (const mod of program.modules) {
    mod.annotations = [];
    for (const rule of mod.rules) rule.annotations = [];
    const blocks = metadataBlocks(mod.comments ?? []);
    // A chain of blocks separated by single blank lines attaches where its last block attaches.
    const chainTarget = (idx) => {
      let last = blocks[idx];
      while (idx + 1 < blocks.length && blocks[idx + 1].startLine <= last.endLine + 2) {
        idx++;
        last = blocks[idx];
      }
      return mod.rules.find((r) => r.line === last.endLine + 1) ?? null;
    };
    blocks.forEach((block, idx) => {
      const ann = readAnnotation(errors, block);
      if (ann === null) return;
      const attachedRule = chainTarget(idx);
      const beforeFirstRule = mod.rules.length === 0 || block.endLine < mod.rules[0].line;
      const placement = attachedRule ? 'rule' : beforeFirstRule ? 'package' : 'none';
      if (ann.scope === undefined) ann.scope = placement === 'package' ? 'package' : 'rule';
      const scope = ann.scope;
      if (placement === 'none') {
        errors.push({
          code: CODES.compile,
          message: scope === 'package' || scope === 'subpackages'
            ? 'annotation not attached to a package'
            : 'annotation not attached to a rule',
        });
        return;
      }
      if ((scope === 'rule' || scope === 'document') && placement !== 'rule') {
        errors.push({ code: CODES.compile, message: `${scope} annotations must be attached to a rule` });
        return;
      }
      if ((scope === 'package' || scope === 'subpackages') && placement !== 'package') {
        errors.push({ code: CODES.compile, message: `${scope} annotations must be attached to a package` });
        return;
      }
      if (ann.entrypoint === true && scope !== 'rule' && scope !== 'document') {
        errors.push({ code: CODES.compile, message: 'entrypoint annotations must be attached to a rule or document' });
        return;
      }
      const path = placement === 'rule' ? rulePath(mod, attachedRule) : packagePath(mod);
      if (placement === 'rule') attachedRule.annotations.push(ann);
      else mod.annotations.push(ann);
      program.annotations.push({ annotations: ann, path, scope });
    });
  }
  if (errors.length > 0) throw compileErrors(errors);
}

defineStage('annotations', parseAnnotations);
