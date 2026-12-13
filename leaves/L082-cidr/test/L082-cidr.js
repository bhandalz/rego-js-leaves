// L082-cidr: net.cidr_is_valid, net.cidr_contains, net.cidr_intersects (DESIGN.md "Leaves"). Expected
// outcomes are OPA v1.23.0's, i.e. Go's net.ParseCIDR / ParseIP / (*IPNet).Contains.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { parseCIDR, parseIP } from '../src/builtins/cidr.js';

const run = (query, extra = {}) => JSON.parse(rego({ query, ...extra }));
const value = (query, extra) => run(`x := ${query}`, extra)[0].bindings.x;

test('cidr_is_valid', () => {
  for (const ok of ['192.168.1.0/24', '10.1.2.3/8', '0.0.0.0/0', '1.2.3.4/32', '::/0', '::1/128',
    '2002::1234:abcd:ffff:c0a8:101/64', '::ffff:1.2.3.0/24', '1.2.3.0/255.255.255.0',
    '1.2.3.0/255.255.0.255', '1.2.3.0/024', '1:2:3:4:5:6:7::/64', '::ffff:102:304/24']) {
    assert.equal(value(`net.cidr_is_valid(${JSON.stringify(ok)})`), true, ok);
  }
  for (const bad of ['', 'there goes a string', '192.168.1.2', '::1', '1.2.3.0/33', '::/129', '1.2.3.0/-1',
    '1.2.3.0/+24', '1.2.3.0/', '/24', '1.2.3.0/24 ', '01.2.3.0/24', '1.2.3.256/24', '1.2.3/24',
    '1.2.3.4.5/24', '::ffff:1.2.3.0/120', '2001:db8::/255.255.255.0', 'fe80::1%eth0/64', '1::2::3/64',
    '12345::/64', '1:2:3:4:5:6:7:8:9/64', 'gggg::/64', '1.2.3.0/255.255.255', '1.2.3.0/24/25']) {
    assert.equal(value(`net.cidr_is_valid(${JSON.stringify(bad)})`), false, bad);
  }
});

test('cidr_contains: subnet and bare IP', () => {
  assert.equal(value('net.cidr_contains("10.0.0.0/8", "10.1.0.0/24")'), true);
  assert.equal(value('net.cidr_contains("172.17.0.0/24", "172.17.0.0/16")'), false);
  assert.equal(value('net.cidr_contains("10.0.0.0/8", "10.1.2.3")'), true);
  assert.equal(value('net.cidr_contains("10.1.2.3/24", "10.1.2.200")'), true); // host bits masked
  assert.equal(value('net.cidr_contains("2001:db8::/32", "2001:db8:1::/48")'), true);
  assert.equal(value('net.cidr_contains("::/0", "1.2.3.4")'), false); // families never contain each other
  assert.equal(value('net.cidr_contains("0.0.0.0/0", "::1")'), false);
  assert.equal(value('net.cidr_contains("10.0.0.0/8", "::ffff:10.1.2.3")'), true); // Contains To4()s its argument
  assert.equal(value('net.cidr_contains("::/0", "::ffff:10.1.2.3")'), false);
  assert.equal(value('net.cidr_contains("::ffff:10.0.0.0/8", "10.1.2.3")'), true); // mapped CIDR is a v4 network
  assert.equal(value('net.cidr_contains("1.2.3.0/255.255.255.0", "1.2.3.9")'), true);
  assert.equal(value('net.cidr_contains("1.2.3.0/255.255.0.255", "1.2.9.0")'), true); // non-contiguous mask
  assert.equal(value('net.cidr_contains("1.2.3.0/255.255.0.255", "1.2.9.3")'), false);
  assert.equal(value('net.cidr_contains("1.2.3.0/255.255.0.255", "1.2.3.0/24")'), false); // Size bits 0 != 32
});

test('cidr_intersects', () => {
  assert.equal(value('net.cidr_intersects("192.168.1.0/25", "192.168.1.64/25")'), true);
  assert.equal(value('net.cidr_intersects("192.168.1.0/24", "192.168.2.0/24")'), false);
  assert.equal(value('net.cidr_intersects("10.1.2.3/24", "10.1.0.0/16")'), true);
  assert.equal(value('net.cidr_intersects("0.0.0.0/0", "::/0")'), false);
  assert.equal(value('net.cidr_intersects("fd00::/8", "fd00:1::/32")'), true);
});

test('errors, strict and not', () => {
  const strict = (query) => assert.throws(() => rego({ query, strict: true }), (err) => {
    assert.equal(err.code, 'eval_builtin_error');
    return true;
  });
  strict('x := net.cidr_contains("not-a-cidr", "192.168.1.67")');
  strict('x := net.cidr_contains("192.168.1.0/28", "not-a-cidr")');
  strict('x := net.cidr_intersects("10.1.2.0/24", "10.1.2.3")');
  assert.throws(() => rego({ query: 'x := net.cidr_contains("10.1.2.3", "10.1.2.3")', strict: true }),
    /invalid CIDR address: 10\.1\.2\.3/);
  assert.throws(() => rego({ query: 'x := net.cidr_contains("10.0.0.0/8", "bogus")', strict: true }),
    /invalid IP address: bogus/);
  assert.deepEqual(run('x := net.cidr_contains("bogus", "10.0.0.0/8")'), []); // non-strict: undefined
  assert.throws(() => rego({ query: 'x := net.cidr_is_valid(input)', input: '42', strict: true }),
    /net\.cidr_is_valid: operand 1 must be string but got number/);
  assert.throws(() => rego({ query: 'x := net.cidr_contains("10.0.0.0/8", input)', input: '[]', strict: true }),
    /net\.cidr_contains: operand 2 must be string but got array/);
});

test('exports parseCIDR / parseIP', () => {
  const net = parseCIDR('10.1.2.3/24');
  assert.deepEqual([...net.ip], [10, 1, 2, 0]);
  assert.deepEqual([...net.addr], [10, 1, 2, 3]);
  assert.deepEqual([net.ones, net.bits], [24, 32]);
  const v6 = parseCIDR('2001:db8::1/32');
  assert.equal(v6.ip.length, 16);
  assert.deepEqual([v6.ones, v6.bits], [32, 128]);
  assert.equal(parseCIDR('10.0.0.0/33'), null);
  assert.equal(parseCIDR(42), null);
  assert.deepEqual([...parseIP('1.2.3.4').bytes], [1, 2, 3, 4]);
  assert.deepEqual([...parseIP('::ffff:1.2.3.4').to4], [1, 2, 3, 4]);
  assert.equal(parseIP('::1').to4, null);
  assert.equal(parseIP('1.2.3.04'), null);
  assert.equal(parseIP('fe80::1%eth0'), null);
});
