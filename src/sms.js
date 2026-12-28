/* sms-segment-e164-calc: SMS segment counter (GSM 03.38 / UCS-2), E.164 checker and OTP template lint.
   Plain JavaScript, no dependencies. Works in Node (require) and in the browser (window.SmsCalc). */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./e164-data.js'));
  else root.SmsCalc = factory(root.E164_DATA);
})(typeof self !== 'undefined' ? self : this, function (E164) {
  'use strict';

  // GSM 03.38 default alphabet (the escape 0x1B is left out: it is not a character you type).
  var GSM_BASIC = '@\u00a3$\u00a5\u00e8\u00e9\u00f9\u00ec\u00f2\u00c7\n\u00d8\u00f8\r\u00c5\u00e5' +
    '\u0394_\u03a6\u0393\u039b\u03a9\u03a0\u03a8\u03a3\u0398\u039e\u00c6\u00e6\u00df\u00c9' +
    ' !"#\u00a4%&\'()*+,-./0123456789:;<=>?' +
    '\u00a1ABCDEFGHIJKLMNOPQRSTUVWXYZ\u00c4\u00d6\u00d1\u00dc\u00a7' +
    '\u00bfabcdefghijklmnopqrstuvwxyz\u00e4\u00f6\u00f1\u00fc\u00e0';
  // Extension table: each of these costs two septets (escape + character).
  var GSM_EXT = '\f^{}\\[~]|\u20ac';

  var BASIC = {}, EXT = {};
  for (var i = 0; i < GSM_BASIC.length; i++) BASIC[GSM_BASIC[i]] = true;
  for (var j = 0; j < GSM_EXT.length; j++) EXT[GSM_EXT[j]] = true;

  // Common characters that silently switch a message to UCS-2, and a GSM-7 replacement.
  var LOOKALIKES = {
    '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u201b': "'", '\u2032': "'",
    '\u201c': '"', '\u201d': '"', '\u201e': '"', '\u2033': '"', '\u00ab': '"', '\u00bb': '"',
    '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2013': '-', '\u2014': '-', '\u2015': '-', '\u2212': '-',
    '\u2026': '...', '\u00a0': ' ', '\u2002': ' ', '\u2003': ' ', '\u2009': ' ', '\u200a': ' ', '\u202f': ' ',
    '\u200b': '', '\u200c': '', '\u200d': '', '\ufeff': '', '\u2022': '*', '\u00b7': '.',
    '\u00e1': 'a', '\u00ed': 'i', '\u00f3': 'o', '\u00fa': 'u', '\u00e7': '\u00c7', '\u00ea': 'e', '\u00e2': 'a',
    '\u00c1': 'A', '\u00cd': 'I', '\u00d3': 'O', '\u00da': 'U', '\u00e3': 'a', '\u00f5': 'o', '\u00ee': 'i', '\u00f4': 'o',
    '\u0060': "'", '\u00b4': "'"
  };

  function chars(text) { return Array.from(text == null ? '' : String(text)); }

  function isGsmChar(ch) { return BASIC[ch] === true || EXT[ch] === true; }

  function pack(costs, single, multi) {
    // costs: array of unit costs per character; a character never splits across segments.
    var total = 0;
    for (var k = 0; k < costs.length; k++) total += costs[k];
    if (total === 0) return { units: 0, segments: 0, perSegment: single, remaining: single, parts: [] };
    if (total <= single) return { units: total, segments: 1, perSegment: single, remaining: single - total, parts: [[0, costs.length]] };
    var parts = [], start = 0, used = 0;
    for (var m = 0; m < costs.length; m++) {
      if (used + costs[m] > multi) { parts.push([start, m]); start = m; used = 0; }
      used += costs[m];
    }
    parts.push([start, costs.length]);
    return { units: total, segments: parts.length, perSegment: multi, remaining: multi - used, parts: parts };
  }

  /** Count SMS segments. options.encoding: 'auto' (default), 'gsm7' or 'ucs2'. */
  function segments(text, options) {
    var opts = options || {};
    var list = chars(text);
    var bad = [], ext = [];
    list.forEach(function (ch) {
      if (!isGsmChar(ch)) { if (bad.indexOf(ch) < 0) bad.push(ch); }
      else if (EXT[ch] && ext.indexOf(ch) < 0) ext.push(ch);
    });
    var enc = opts.encoding || 'auto';
    if (enc === 'auto') enc = bad.length ? 'ucs2' : 'gsm7';
    if (enc === 'gsm7' && bad.length) throw new Error('text has characters outside GSM-7: ' + bad.join(' '));
    var p;
    if (enc === 'gsm7') p = pack(list.map(function (ch) { return EXT[ch] ? 2 : 1; }), 160, 153);
    else p = pack(list.map(function (ch) { return ch.length; }), 70, 67);
    return {
      encoding: enc === 'gsm7' ? 'GSM-7' : 'UCS-2',
      characters: list.length,
      units: p.units,
      unitName: enc === 'gsm7' ? 'septets' : 'UTF-16 code units',
      segments: p.segments,
      perSegment: p.perSegment,
      remaining: p.remaining,
      singleLimit: enc === 'gsm7' ? 160 : 70,
      parts: p.parts.map(function (r) { return list.slice(r[0], r[1]).join(''); }),
      extendedChars: enc === 'gsm7' ? ext : [],
      nonGsmChars: bad,
      bytes: enc === 'gsm7' ? Math.ceil(p.units * 7 / 8) : p.units * 2
    };
  }

  /** Replace typographic look-alikes with GSM-7 characters. Returns { text, replaced: [[from, to, count]] }. */
  function toGsm(text) {
    var counts = {}, out = '';
    chars(text).forEach(function (ch) {
      if (!isGsmChar(ch) && Object.prototype.hasOwnProperty.call(LOOKALIKES, ch)) {
        out += LOOKALIKES[ch]; counts[ch] = (counts[ch] || 0) + 1;
      } else out += ch;
    });
    return { text: out, replaced: Object.keys(counts).map(function (k) { return [k, LOOKALIKES[k], counts[k]]; }) };
  }

  function codePoint(ch) { return 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'); }

  // ---------------- E.164 ----------------
  var BY_CODE = {};
  Object.keys(E164.regions).forEach(function (r) {
    var c = E164.regions[r][0];
    (BY_CODE[c] = BY_CODE[c] || []).push(r);
  });
  Object.keys(E164.shared).forEach(function (c) {
    var main = E164.shared[c].main, keys = BY_CODE[c];
    keys.sort(function (a, b) { return a === main ? -1 : b === main ? 1 : a < b ? -1 : 1; });
  });
  var RULES = {};
  Object.keys(E164.shared).forEach(function (c) {
    RULES[c] = E164.shared[c].rules.map(function (r) {
      return [r[0], r[1], new RegExp(r[1] === 'full' ? '^(?:' + r[2] + ')$' : '^(?:' + r[2] + ')')];
    });
  });

  function splitCode(digits) {
    for (var n = 1; n <= 3; n++) {
      if (digits.length < n) break;
      var c = parseInt(digits.slice(0, n), 10);
      if (BY_CODE[c]) return [c, digits.slice(n)];
    }
    return [null, digits];
  }

  function pickRegion(code, nsn) {
    var keys = BY_CODE[code];
    if (keys.length === 1) return [keys[0], []];
    var rules = RULES[code] || [];
    for (var i = 0; i < rules.length; i++) if (rules[i][2].test(nsn)) return [rules[i][0], keys.slice()];
    return [keys[0], keys.slice()];
  }

  /** Check a phone number and turn it into E.164. defaultRegion (ISO 3166 alpha-2) is used for numbers without + or 00. */
  function parsePhone(raw, defaultRegion) {
    var res = { input: raw == null ? '' : String(raw), valid: false, e164: null, reason: '' };
    var text = res.input.trim();
    if (/^tel:/i.test(text)) text = text.slice(4);
    text = text.replace(/\s*(?:ext\.?|x|#)\s*\d+$/i, '');
    if (!text) { res.reason = 'empty'; return res; }
    if (!/^[+\d\s().\-\/]+$/.test(text)) { res.reason = 'invalid characters'; return res; }
    var plus = text.replace(/^\(/, '').charAt(0) === '+';
    if ((text.match(/\+/g) || []).length > 1 || (text.indexOf('+') >= 0 && !plus)) { res.reason = 'misplaced +'; return res; }
    var digits = text.replace(/\D/g, '');
    if (!digits) { res.reason = 'no digits'; return res; }
    var intl = plus, code, nsn, region = defaultRegion ? String(defaultRegion).toUpperCase() : null;
    if (region && !E164.regions[region]) throw new Error('unknown region: ' + defaultRegion);
    if (!intl && digits.slice(0, 2) === '00') { digits = digits.slice(2); intl = true; res.notes = ['00 prefix read as +']; }
    if (intl) {
      var s = splitCode(digits);
      if (s[0] === null) { res.reason = 'unknown country code'; return res; }
      code = s[0]; nsn = s[1];
    } else if (region) {
      var d = E164.regions[region];
      code = d[0]; nsn = digits;
      if (d[3] && nsn.indexOf(d[3]) === 0 && d[2].indexOf(nsn.length - d[3].length) >= 0) nsn = nsn.slice(d[3].length);
    } else { res.reason = 'no country code (start with + or pick a default country)'; return res; }
    var pr = pickRegion(code, nsn), key = pr[0];
    if (region && !intl && E164.regions[region][0] === code) key = region;
    var info = E164.regions[key];
    res.callingCode = code;
    res.region = key.indexOf('001') === 0 ? '001' : key;
    res.country = info[1];
    res.nationalNumber = nsn;
    res.candidates = pr[1].filter(function (k) { return k.indexOf('001') !== 0; });
    res.lengths = info[2];
    var total = String(code).length + nsn.length;
    if (!nsn) res.reason = 'no national number';
    else if (total > 15) res.reason = 'longer than 15 digits (E.164 maximum)';
    else if (nsn.length < Math.min.apply(null, info[2])) res.reason = 'too short for ' + info[1];
    else if (nsn.length > Math.max.apply(null, info[2])) res.reason = 'too long for ' + info[1];
    else if (info[2].indexOf(nsn.length) < 0) res.reason = 'length ' + nsn.length + ' is not used in ' + info[1];
    else { res.valid = true; res.e164 = '+' + code + nsn; }
    return res;
  }

  function isE164(s) { return /^\+[1-9]\d{1,14}$/.test(String(s)); }

  // ---------------- OTP template lint ----------------
  var PLACEHOLDER = /\{\{\s*code\s*\}\}|\{code\}|%code%|\$\{code\}/i;

  /** Lint an OTP SMS template. options: { codeLength: 6, androidHash: bool, domain: 'example.com' } */
  function lintOtp(template, options) {
    var o = options || {};
    var len = o.codeLength || 6;
    var issues = [], ok = [];
    var t = template == null ? '' : String(template);
    if (!PLACEHOLDER.test(t)) issues.push({ level: 'error', id: 'placeholder', text: 'No code placeholder. Use {code} or {{code}}.' });
    else ok.push('code placeholder found');
    if (len < 4 || len > 10) issues.push({ level: 'warn', id: 'code-length', text: 'Code length ' + len + ' is unusual; 4 to 8 digits is the common range.' });
    var sample = t.replace(new RegExp(PLACEHOLDER.source, 'gi'), '9'.repeat(len));
    var seg = segments(sample);
    if (seg.encoding !== 'GSM-7') {
      issues.push({ level: 'warn', id: 'ucs2', text: 'Message is UCS-2 because of: ' + seg.nonGsmChars.map(function (c) { return JSON.stringify(c) + ' ' + codePoint(c); }).join(', ') + '. Limit drops from 160 to 70 characters.' });
    } else ok.push('GSM-7 only');
    if (seg.segments > 1) issues.push({ level: 'error', id: 'segments', text: 'Rendered message is ' + seg.segments + ' segments. Keep OTP texts in one segment.' });
    else ok.push('one segment (' + seg.units + ' of ' + seg.singleLimit + ')');
    if (/https?:\/\/|www\./i.test(t)) issues.push({ level: 'warn', id: 'link', text: 'Contains a link. Many carriers filter OTP messages with URLs, short links in particular.' });
    if (!/^\s*(\[[^\]]+\]|[^\s:]{2,}:)/.test(t) && !/\b(code|c\u00f3digo|codigo|code de)\b/i.test(t.replace(PLACEHOLDER, ''))) {
      issues.push({ level: 'info', id: 'context', text: 'Say what the code is for, for example "Your Acme code is {code}".' });
    }
    if (!/(do not share|don't share|never share|no lo compartas|no compartas|ne le partagez)/i.test(t)) {
      issues.push({ level: 'info', id: 'share', text: 'Consider a short "do not share this code" line.' });
    }
    if (o.androidHash) {
      var lines = sample.trim().split(/\n/);
      var last = lines[lines.length - 1].trim();
      var bytes = new TextEncoder().encode(sample).length;
      if (!/(^|\s)[A-Za-z0-9+\/]{11}$/.test(last)) issues.push({ level: 'error', id: 'android-hash', text: 'Android SMS Retriever: end the message with the 11-character app hash.' });
      else ok.push('ends with an 11-character app hash');
      if (bytes > 140) issues.push({ level: 'error', id: 'android-bytes', text: 'Android SMS Retriever: message is ' + bytes + ' bytes, the limit is 140.' });
    }
    if (o.domain) {
      var want = new RegExp('(^|\\n)@' + String(o.domain).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' #9{' + len + '}\\s*$');
      if (!want.test(sample)) issues.push({ level: 'error', id: 'domain-bound', text: 'Domain-bound code: last line should be "@' + o.domain + ' #{code}".' });
      else ok.push('domain-bound last line found');
    }
    return { ok: issues.filter(function (i) { return i.level === 'error'; }).length === 0, issues: issues, passed: ok, rendered: sample, segments: seg };
  }

  return {
    GSM_BASIC: GSM_BASIC, GSM_EXT: GSM_EXT, LOOKALIKES: LOOKALIKES,
    isGsmChar: isGsmChar, segments: segments, toGsm: toGsm, codePoint: codePoint,
    parsePhone: parsePhone, isE164: isE164, lintOtp: lintOtp,
    regions: function () { return Object.keys(E164.regions).filter(function (k) { return k.indexOf('001') !== 0; }).map(function (k) { return { region: k, code: E164.regions[k][0], name: E164.regions[k][1] }; }); },
    dataVersion: E164.version
  };
});
