// L072-uri: uri.parse, uri.is_valid (Go's net/url). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, ...extra });
const value = (query, extra) => JSON.parse(run(query, extra))[0].bindings.x;
const parse = (url) => value(`x := uri.parse(${JSON.stringify(url)})`);
const valid = (url) => value(`x := uri.is_valid(${JSON.stringify(url)})`);

function builtinError(query, message, extra = {}) {
  assert.throws(() => run(query, { strict: true, ...extra }),
    (err) => err.code === 'eval_builtin_error' && err.message === message);
}

test('full and partial URLs: empty components are omitted', () => {
  assert.deepEqual(parse('https://example.com:8080/api?q=1#top'), {
    scheme: 'https', hostname: 'example.com', port: '8080', path: '/api',
    raw_path: '/api', raw_query: 'q=1', fragment: 'top',
  });
  assert.deepEqual(parse('https://example.com/path'),
    { scheme: 'https', hostname: 'example.com', path: '/path', raw_path: '/path' });
  assert.deepEqual(parse('https://example.com?q=1#frag'),
    { scheme: 'https', hostname: 'example.com', raw_query: 'q=1', fragment: 'frag' });
  assert.deepEqual(parse(''), {});
  assert.deepEqual(parse('mailto:user@example.com'), { scheme: 'mailto' });
  assert.deepEqual(parse('HTTP://EXAMPLE.COM/Path'),
    { scheme: 'http', hostname: 'EXAMPLE.COM', path: '/Path', raw_path: '/Path' });
  assert.deepEqual(parse('//example.com/path'),
    { hostname: 'example.com', path: '/path', raw_path: '/path' });
  assert.deepEqual(parse('relative/path'), { path: 'relative/path', raw_path: 'relative/path' });
  assert.deepEqual(parse('file:///etc/hosts'), { scheme: 'file', path: '/etc/hosts', raw_path: '/etc/hosts' });
  assert.deepEqual(parse('https://user:pass@example.com/'),
    { scheme: 'https', hostname: 'example.com', path: '/', raw_path: '/' });
});

test('raw_path: Go RawPath, or the path when the escapes were the default form', () => {
  assert.equal(parse('https://example.com/path%2Fwith%2Fslashes').raw_path, '/path%2Fwith%2Fslashes');
  assert.equal(parse('https://example.com/path%2Fwith%2Fslashes').path, '/path/with/slashes');
  for (const esc of ['%21', '%27', '%2A', '%28', '%29']) {
    const u = parse(`https://example.com/a${esc}b`);
    assert.equal(u.raw_path, u.path, esc);
  }
  assert.deepEqual(parse('https://example.com/a%20b'),
    { scheme: 'https', hostname: 'example.com', path: '/a b', raw_path: '/a b' });
  assert.equal(parse('https://example.com/%C3%A9').path, '/é');
  assert.equal(parse('https://example.com/%C3%A9').raw_path, '/é');
  assert.equal(parse('https://example.com/%ff').path, '/\uFFFD');
});

test('hosts: IPv6, zones, ports, permissive reg-names', () => {
  assert.deepEqual(parse('http://[::1]:8080/path'),
    { scheme: 'http', hostname: '::1', port: '8080', path: '/path', raw_path: '/path' });
  assert.equal(parse('http://[fe80::1%25eth0]/').hostname, 'fe80::1%eth0');
  assert.deepEqual(parse('http://foo]bar/'),
    { scheme: 'http', hostname: 'foo]bar', path: '/', raw_path: '/' });
  assert.deepEqual(parse('http://example.com:/'),
    { scheme: 'http', hostname: 'example.com', path: '/', raw_path: '/' });
  assert.equal(parse('http://%C3%A9xample.com/').hostname, 'éxample.com');
});

test('fragment and query are split before the rest is read', () => {
  assert.deepEqual(parse('https://example.com/p?a=b#c?d'),
    { scheme: 'https', hostname: 'example.com', path: '/p', raw_path: '/p', raw_query: 'a=b', fragment: 'c?d' });
  assert.equal(parse('https://example.com/p#a%20b').fragment, 'a b');
  assert.equal(parse('https://example.com/p#').fragment, undefined);
  assert.equal(parse('https://example.com/p?').raw_query, undefined);
  assert.deepEqual(parse('mailto:user@example.com?subject=x'), { scheme: 'mailto', raw_query: 'subject=x' });
});

test('uri.is_valid', () => {
  assert.equal(valid('https://example.com/path?q=1'), true);
  assert.equal(valid(''), false);
  assert.equal(valid('http://[invalid'), false);
  assert.equal(valid('http://exa%6dple.com/'), false);
  assert.equal(valid('http://a<b@example.com/'), false);
  assert.equal(valid('http://user name@example.com/'), false);
  assert.equal(valid('http://example.com:٣٤/'), false);
  assert.equal(valid('http://foo]bar/'), true);
  assert.equal(valid(':foo'), false);
  assert.equal(valid('1:2'), false);
});

test('parse failures carry Go\'s message', () => {
  builtinError('x := uri.parse("http://exa%6dple.com/")',
    'uri.parse: parse "http://exa%6dple.com/": invalid URL escape "%6d"');
  builtinError('x := uri.parse("http://a<b@example.com/")',
    'uri.parse: parse "http://a<b@example.com/": net/url: invalid userinfo');
  builtinError('x := uri.parse("http://example.com:٣٤/")',
    'uri.parse: parse "http://example.com:٣٤/": invalid port ":٣٤" after host');
  builtinError('x := uri.parse("http://[invalid")',
    'uri.parse: parse "http://[invalid": missing \']\' in host');
  builtinError('x := uri.parse(":foo")', 'uri.parse: parse ":foo": missing protocol scheme');
  builtinError('x := uri.parse("1:2")',
    'uri.parse: parse "1:2": first path segment in URL cannot contain colon "1:2"');
  builtinError('x := uri.parse("https://example.com/%zz")',
    'uri.parse: parse "https://example.com/%zz": invalid URL escape "%zz"');
  builtinError('x := uri.parse("https://example.com/#%2")',
    'uri.parse: parse "https://example.com/#%2": invalid URL escape "%2"');
  // Non-strict: a refused parse is undefined, not an error.
  assert.equal(run('x := uri.parse("http://[invalid")'), '[]');
});

test('operand type refusal, in OPA\'s words', () => {
  assert.throws(() => run('x := uri.parse(input)', { strict: true, input: '42' }),
    (err) => err.code === 'eval_type_error' &&
      err.message === 'uri.parse: operand 1 must be string but got number');
  assert.throws(() => run('x := uri.is_valid(input)', { strict: true, input: '[]' }),
    (err) => err.code === 'eval_type_error' &&
      err.message === 'uri.is_valid: operand 1 must be string but got array');
});
