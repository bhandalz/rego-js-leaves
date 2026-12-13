// L082-cidr: net.cidr_is_valid, net.cidr_contains, net.cidr_intersects (DESIGN.md "Leaves"). OPA v1.23.0's
// topdown/net.go over Go's net.ParseCIDR / net.ParseIP / (*IPNet).Contains, quirks included:
//
// - ParseCIDR splits at the last '/', parses the address as IPv6 when it holds a ':' and IPv4 otherwise, and
//   the mask as a dotted IPv4 mask when it holds a '.' and a decimal prefix length otherwise (leading zeros
//   allowed, 0..128). The network is the address masked; host bits may be set. A dotted mask need not be
//   contiguous. An address whose To4() is non-nil (dotted quad, or ::ffff:a.b.c.d in any spelling) is a
//   4-byte network: a decimal mask above 32 or a dotted mask beside a non-mapped IPv6 address is refused.
// - ParseIP is dotted quad (no leading zeros, each part 0..255) or IPv6 groups with at most one '::' and an
//   optional trailing dotted quad; no zone. Contains converts its argument with To4() first, so an IPv4
//   network contains ::ffff:10.1.2.3 and ::/0 does not, and the two families never contain each other.
// - cidr_contains' second operand is a subnet when it holds a '/' (both masks' Size() must agree in bits and
//   the first prefix be no longer, then Contains of the subnet's network address) and a bare IP otherwise.
//   cidr_intersects is Contains either way round over the two network addresses.
// - Failures are eval_builtin_error in Go's words: `invalid CIDR address: <text>` for a refused CIDR operand,
//   `invalid IP address: <text>` for a refused bare-IP second operand of cidr_contains.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

/** Go's dtoi: leading decimal digits, or null. */
function dtoi(s) {
  let n = 0;
  let i = 0;
  while (i < s.length && s[i] >= '0' && s[i] <= '9') {
    n = n * 10 + (s.charCodeAt(i) - 48);
    if (n > 0xffffff) return null;
    i++;
  }
  return i === 0 ? null : { n, i };
}

/** Go's parseIPv4: four decimal parts, no leading zeros. Four bytes, or null. */
function parseIPv4(s) {
  const p = new Uint8Array(4);
  let rest = s;
  for (let i = 0; i < 4; i++) {
    if (rest.length === 0) return null;
    if (i > 0) {
      if (rest[0] !== '.') return null;
      rest = rest.slice(1);
    }
    const d = dtoi(rest);
    if (d === null || d.n > 0xff) return null;
    if (d.i > 1 && rest[0] === '0') return null;
    rest = rest.slice(d.i);
    p[i] = d.n;
  }
  return rest.length === 0 ? p : null;
}

const HEX = /^[0-9a-fA-F]{1,4}$/;

/** Go's parseIPv6: hex groups, at most one '::', optional trailing dotted quad, no zone. 16 bytes, or null. */
function parseIPv6(s) {
  if (!s.includes(':')) return null;
  let tail = null; // trailing dotted quad, as two groups
  let body = s;
  if (s.includes('.')) {
    const i = s.lastIndexOf(':');
    tail = parseIPv4(s.slice(i + 1));
    if (tail === null) return null;
    body = s.slice(0, i + 1); // keep the ':'; stripped below unless it is half of '::'
    if (!body.endsWith('::')) body = body.slice(0, -1);
    if (body.length === 0) return null;
  }
  const halves = body.split('::');
  if (halves.length > 2) return null;
  const groupsOf = (part) => {
    if (part === '') return [];
    const gs = part.split(':');
    return gs.every((g) => HEX.test(g)) ? gs.map((g) => parseInt(g, 16)) : null;
  };
  const head = groupsOf(halves[0]);
  const rest = halves.length === 2 ? groupsOf(halves[1]) : [];
  if (head === null || rest === null) return null;
  const tailGroups = tail === null ? [] : [(tail[0] << 8) | tail[1], (tail[2] << 8) | tail[3]];
  const known = head.length + rest.length + tailGroups.length;
  let groups;
  if (halves.length === 2) {
    if (known >= 8) return null; // '::' stands for at least one group of zeros
    groups = [...head, ...new Array(8 - known).fill(0), ...rest, ...tailGroups];
  } else {
    if (known !== 8) return null;
    groups = [...head, ...tailGroups];
  }
  const p = new Uint8Array(16);
  groups.forEach((g, i) => {
    p[2 * i] = g >> 8;
    p[2 * i + 1] = g & 0xff;
  });
  return p;
}

/** Go's IP.To4: the 4 bytes of a dotted quad or ::ffff:a.b.c.d, else null. */
function to4(bytes) {
  if (bytes.length === 4) return bytes;
  for (let i = 0; i < 10; i++) if (bytes[i] !== 0) return null;
  return bytes[10] === 0xff && bytes[11] === 0xff ? bytes.slice(12) : null;
}

/** Go's IPMask.Size: {ones, bits}, both 0 when the mask is not ones-then-zeros. */
function maskSize(mask) {
  let ones = 0;
  for (let i = 0; i < mask.length; i++) {
    let v = mask[i];
    if (v === 0xff) {
      ones += 8;
      continue;
    }
    while (v & 0x80) {
      ones++;
      v = (v << 1) & 0xff;
    }
    if (v !== 0) return { ones: 0, bits: 0 };
    for (let j = i + 1; j < mask.length; j++) if (mask[j] !== 0) return { ones: 0, bits: 0 };
    break;
  }
  return { ones, bits: mask.length * 8 };
}

/**
 * Go's net.ParseCIDR: {addr, ip, mask, ones, bits} or null. `addr` is the address as written (4 bytes for a
 * dotted quad, 16 for IPv6); `ip`/`mask` are the network address and mask, 4 bytes when addr's To4() is
 * non-nil and 16 otherwise; ones/bits are mask.Size() (0,0 for a non-contiguous dotted mask).
 */
function parseCIDRGo(text) {
  const i = text.lastIndexOf('/');
  if (i < 0) return null;
  const addrText = text.slice(0, i);
  const maskText = text.slice(i + 1);
  const addr = addrText.includes(':') ? parseIPv6(addrText) : parseIPv4(addrText);
  if (addr === null) return null;
  let mask;
  if (maskText.includes('.')) {
    mask = parseIPv4(maskText);
    if (mask === null) return null;
  } else {
    const d = dtoi(maskText);
    if (d === null || d.i !== maskText.length || d.n > 128) return null;
    mask = new Uint8Array(16);
    for (let b = 0; b < d.n; b++) mask[b >> 3] |= 0x80 >> (b & 7);
  }
  const v4 = to4(addr);
  if (v4 !== null) {
    if (mask.length === 16) {
      for (let b = 4; b < 16; b++) if (mask[b] !== 0) return null; // prefix longer than 32
      mask = mask.slice(0, 4);
    }
  } else if (mask.length === 4) {
    return null; // dotted mask beside a non-mapped IPv6 address
  }
  const base = v4 ?? addr;
  const ip = base.map((b, b2) => b & mask[b2]);
  return { addr, ip, mask, ...maskSize(mask) };
}

/** Go's (*IPNet).Contains over a parseCIDRGo network and a parsed address's bytes. */
function contains(net, bytes) {
  const ip = to4(bytes) ?? bytes;
  if (ip.length !== net.ip.length) return false;
  for (let i = 0; i < ip.length; i++) if ((net.ip[i] & net.mask[i]) !== (ip[i] & net.mask[i])) return false;
  return true;
}

/** parseCIDR(text): the {ip, bits} prefix of the CIDR `text`, or null. See parseCIDRGo for the full shape. */
export function parseCIDR(text) {
  return typeof text === 'string' ? parseCIDRGo(text) : null;
}

/**
 * parseIP(text): the address of the IP `text`, or null. {bytes, to4}: bytes as written (4 for a dotted quad,
 * 16 for IPv6), to4 Go's To4() of it (the 4 bytes, or null).
 */
export function parseIP(text) {
  if (typeof text !== 'string') return null;
  const bytes = text.includes(':') ? parseIPv6(text) : parseIPv4(text);
  return bytes === null ? null : { bytes, to4: to4(bytes) };
}

function cidrOperand(name, pos, value) {
  operandOf(name, pos, value, 'string');
  const net = parseCIDRGo(value);
  if (net === null) throw builtinError(name, `invalid CIDR address: ${value}`);
  return net;
}

defineBuiltin('net.cidr_is_valid', {
  fn: ([cidr]) => {
    operandOf('net.cidr_is_valid', 1, cidr, 'string');
    return parseCIDRGo(cidr) !== null;
  },
});

defineBuiltin('net.cidr_contains', {
  fn: ([cidr, subnetOrIP]) => {
    const net = cidrOperand('net.cidr_contains', 1, cidr);
    operandOf('net.cidr_contains', 2, subnetOrIP, 'string');
    if (subnetOrIP.includes('/')) {
      const subnet = cidrOperand('net.cidr_contains', 2, subnetOrIP);
      if (net.bits !== subnet.bits || net.ones > subnet.ones) return false;
      return contains(net, subnet.ip);
    }
    const ip = parseIP(subnetOrIP);
    if (ip === null) throw builtinError('net.cidr_contains', `invalid IP address: ${subnetOrIP}`);
    return contains(net, ip.bytes);
  },
});

defineBuiltin('net.cidr_intersects', {
  fn: ([cidr1, cidr2]) => {
    const a = cidrOperand('net.cidr_intersects', 1, cidr1);
    const b = cidrOperand('net.cidr_intersects', 2, cidr2);
    return contains(a, b.ip) || contains(b, a.ip);
  },
});
