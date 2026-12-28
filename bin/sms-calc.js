#!/usr/bin/env node
'use strict';
const fs = require('fs');
const S = require('../src/sms.js');

const HELP = `sms-calc: SMS segment counter, E.164 checker and OTP template lint (offline)

usage:
  sms-calc segments [TEXT]            count GSM-7 / UCS-2 segments (reads stdin without TEXT)
  sms-calc fix [TEXT]                 replace smart quotes, dashes, NBSP and similar with GSM-7
  sms-calc e164 NUMBER... [--region ES]   check numbers, print E.164 (use - to read one per line from stdin)
  sms-calc otp [TEMPLATE] [--length 6] [--android-hash] [--domain example.com]

options:
  --json        machine-readable output
  --encoding    gsm7 | ucs2 | auto (segments only)
  -h, --help    this help

Exit code 1 when a number is invalid or the OTP lint finds an error.
More: https://smsrec.com/?utm_source=github&utm_campaign=sms-segment-calc`;

function parseArgs(argv) {
  const o = { _: [], json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--android-hash') o.androidHash = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else if (['--region', '--length', '--domain', '--encoding'].includes(a)) o[a.slice(2)] = argv[++i];
    else o._.push(a);
  }
  return o;
}

function readText(args) {
  if (args.length && args[0] !== '-') return args.join(' ');
  return fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
}

function main(argv, out) {
  const o = parseArgs(argv);
  const cmd = o._.shift();
  if (o.help || !cmd) { out(HELP); return cmd || o.help ? 0 : 2; }
  if (cmd === 'segments') {
    const r = S.segments(readText(o._), { encoding: o.encoding || 'auto' });
    if (o.json) { out(JSON.stringify(r, null, 2)); return 0; }
    out(`${r.encoding}: ${r.characters} characters, ${r.units} ${r.unitName}`);
    out(`${r.segments} segment${r.segments === 1 ? '' : 's'} (${r.perSegment} per segment), ${r.remaining} left in the last one`);
    if (r.extendedChars.length) out('extended GSM characters (2 septets each): ' + r.extendedChars.join(' '));
    if (r.nonGsmChars.length) out('not in GSM-7: ' + r.nonGsmChars.map(c => JSON.stringify(c) + ' ' + S.codePoint(c)).join(', '));
    return 0;
  }
  if (cmd === 'fix') {
    const r = S.toGsm(readText(o._));
    if (o.json) { out(JSON.stringify(r, null, 2)); return 0; }
    out(r.text);
    return 0;
  }
  if (cmd === 'e164') {
    let nums = o._;
    if (!nums.length || nums[0] === '-') nums = fs.readFileSync(0, 'utf8').split(/\r?\n/).filter(s => s.trim());
    const rows = nums.map(n => S.parsePhone(n, o.region));
    if (o.json) out(JSON.stringify(rows, null, 2));
    else rows.forEach(r => out(r.valid ? `${r.input}\t${r.e164}\t+${r.callingCode}\t${r.region}\t${r.country}` : `${r.input}\tINVALID\t${r.reason}`));
    return rows.every(r => r.valid) ? 0 : 1;
  }
  if (cmd === 'otp') {
    const r = S.lintOtp(readText(o._), { codeLength: o.length ? parseInt(o.length, 10) : 6, androidHash: !!o.androidHash, domain: o.domain });
    if (o.json) { out(JSON.stringify(r, null, 2)); return r.ok ? 0 : 1; }
    r.passed.forEach(p => out('ok    ' + p));
    r.issues.forEach(i => out(i.level.padEnd(5) + ' ' + i.text));
    out(r.ok ? 'result: pass' : 'result: fail');
    return r.ok ? 0 : 1;
  }
  out('unknown command: ' + cmd + '\n\n' + HELP);
  return 2;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2), s => console.log(s)); }
  catch (e) { console.error('error: ' + e.message); process.exitCode = 2; }
}
module.exports = { main };
