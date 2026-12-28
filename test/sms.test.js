'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/sms.js');
const { main } = require('../bin/sms-calc.js');

test('GSM-7 basic table has 127 characters and the extension table 10', () => {
  assert.strictEqual(S.GSM_BASIC.length, 127);
  assert.strictEqual(new Set(S.GSM_BASIC).size, 127);
  assert.strictEqual(S.GSM_EXT, '\f^{}\\[~]|\u20ac');
});

test('GSM-7 limits: 160 single, 153 per part', () => {
  assert.strictEqual(S.segments('a'.repeat(160)).segments, 1);
  assert.strictEqual(S.segments('a'.repeat(161)).segments, 2);
  assert.strictEqual(S.segments('a'.repeat(306)).segments, 2);
  assert.strictEqual(S.segments('a'.repeat(307)).segments, 3);
  assert.strictEqual(S.segments('a'.repeat(459)).segments, 3);
  assert.strictEqual(S.segments('').segments, 0);
});

test('extended characters cost two septets and are not split', () => {
  const r = S.segments('\u20ac'.repeat(80));
  assert.strictEqual(r.units, 160);
  assert.strictEqual(r.segments, 1);
  assert.deepStrictEqual(r.extendedChars, ['\u20ac']);
  const s = S.segments('a'.repeat(152) + '{' + 'a'.repeat(10));
  assert.strictEqual(s.units, 164);
  assert.strictEqual(s.segments, 2);
  assert.strictEqual(s.parts[0].length, 152);
  assert.strictEqual(s.parts[1], '{' + 'a'.repeat(10));
});

test('UCS-2 limits: 70 single, 67 per part, surrogate pairs kept whole', () => {
  assert.strictEqual(S.segments('\u043f'.repeat(70)).segments, 1);
  assert.strictEqual(S.segments('\u043f'.repeat(71)).segments, 2);
  assert.strictEqual(S.segments('\u043f'.repeat(134)).segments, 2);
  assert.strictEqual(S.segments('\u043f'.repeat(135)).segments, 3);
  const e = S.segments('\u{1F600}'.repeat(35));
  assert.strictEqual(e.units, 70);
  assert.strictEqual(e.segments, 1);
  const f = S.segments('a' + '\u{1F600}'.repeat(34));
  assert.strictEqual(f.units, 69);
  const g = S.segments('a'.repeat(66) + '\u{1F600}' + 'bbb');
  assert.strictEqual(g.segments, 2);
  assert.strictEqual(g.parts[0], 'a'.repeat(66));
});

test('one smart quote or en dash switches to UCS-2', () => {
  const r = S.segments('Your code is 1234 \u2013 thanks');
  assert.strictEqual(r.encoding, 'UCS-2');
  assert.deepStrictEqual(r.nonGsmChars, ['\u2013']);
  const fixed = S.toGsm('It\u2019s \u201cready\u201d \u2013 ok\u2026');
  assert.strictEqual(fixed.text, 'It\'s "ready" - ok...');
  assert.strictEqual(S.segments(fixed.text).encoding, 'GSM-7');
});

test('forced gsm7 with non-GSM text throws', () => {
  assert.throws(() => S.segments('\u043f', { encoding: 'gsm7' }), /outside GSM-7/);
  assert.strictEqual(S.segments('abc', { encoding: 'ucs2' }).encoding, 'UCS-2');
});

test('E.164 parsing and country detection', () => {
  const us = S.parsePhone('+1 (212) 555-0123');
  assert.strictEqual(us.e164, '+12125550123');
  assert.strictEqual(us.region, 'US');
  assert.strictEqual(S.parsePhone('+1 416 555 0199').region, 'CA');
  assert.strictEqual(S.parsePhone('+1 876 555 0100').region, 'JM');
  assert.strictEqual(S.parsePhone('+44 20 7946 0018').country, 'United Kingdom');
  assert.strictEqual(S.parsePhone('0034 612 345 678').e164, '+34612345678');
  assert.strictEqual(S.parsePhone('612 345 678', 'ES').e164, '+34612345678');
  assert.strictEqual(S.parsePhone('020 7946 0018', 'GB').e164, '+442079460018');
  assert.strictEqual(S.parsePhone('+52 55 1234 5678').region, 'MX');
  assert.strictEqual(S.parsePhone('tel:+4930123456').callingCode, 49);
});

test('E.164 rejects bad input', () => {
  assert.strictEqual(S.parsePhone('').reason, 'empty');
  assert.strictEqual(S.parsePhone('612345678').valid, false);
  assert.match(S.parsePhone('612345678').reason, /no country code/);
  assert.strictEqual(S.parsePhone('+34 6123').valid, false);
  assert.strictEqual(S.parsePhone('+1 212 555 01234').valid, false);
  assert.strictEqual(S.parsePhone('12+34').reason, 'misplaced +');
  assert.strictEqual(S.parsePhone('+34 abc').reason, 'invalid characters');
  assert.throws(() => S.parsePhone('123', 'QQ'), /unknown region/);
  assert.ok(S.isE164('+34612345678'));
  assert.ok(!S.isE164('+0123'));
  assert.ok(!S.isE164('+1234567890123456'));
});

test('OTP lint: good template passes, long and UCS-2 ones fail or warn', () => {
  const good = S.lintOtp('Acme: your login code is {code}. Do not share it.');
  assert.strictEqual(good.ok, true);
  assert.strictEqual(good.rendered.includes('999999'), true);
  const none = S.lintOtp('Hello there');
  assert.strictEqual(none.ok, false);
  assert.ok(none.issues.some(i => i.id === 'placeholder'));
  const long = S.lintOtp('Acme: your code is {code}. ' + 'x'.repeat(150));
  assert.ok(long.issues.some(i => i.id === 'segments'));
  const uc = S.lintOtp('Acme: tu c\u00f3digo es {code}');
  assert.ok(uc.issues.some(i => i.id === 'ucs2'));
  const link = S.lintOtp('Acme code {code} https://example.com/x');
  assert.ok(link.issues.some(i => i.id === 'link'));
});

test('OTP lint: Android app hash and domain-bound line', () => {
  const a = S.lintOtp('Acme code: {code}\n\nFA+9qCX9VSu', { androidHash: true });
  assert.strictEqual(a.ok, true);
  const b = S.lintOtp('Acme code: {code}', { androidHash: true });
  assert.ok(b.issues.some(i => i.id === 'android-hash'));
  const d = S.lintOtp('Your Acme code is {code}.\n\n@acme.com #{code}', { domain: 'acme.com' });
  assert.strictEqual(d.ok, true);
  const e = S.lintOtp('Your Acme code is {code}.', { domain: 'acme.com' });
  assert.ok(e.issues.some(i => i.id === 'domain-bound'));
});

test('CLI commands', () => {
  const lines = [];
  const out = s => lines.push(s);
  assert.strictEqual(main(['segments', 'hello', 'world'], out), 0);
  assert.match(lines[0], /^GSM-7: 11 characters/);
  lines.length = 0;
  assert.strictEqual(main(['e164', '+34 612 345 678', '+44 20 7946 0018'], out), 0);
  assert.match(lines[0], /\+34612345678\t\+34\tES/);
  lines.length = 0;
  assert.strictEqual(main(['e164', '12345'], out), 1);
  lines.length = 0;
  assert.strictEqual(main(['otp', 'Acme: code {code}. Do not share it.', '--json'], out), 0);
  assert.strictEqual(JSON.parse(lines[0]).ok, true);
  lines.length = 0;
  assert.strictEqual(main(['--help'], out), 0);
  assert.match(lines[0], /sms-calc/);
});
