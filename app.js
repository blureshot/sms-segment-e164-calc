(function () {
  'use strict';
  var S = window.SmsCalc;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function show(ch) { return ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\f' ? '\\f' : ch === ' ' ? 'space' : ch.trim() === '' ? S.codePoint(ch) : ch; }

  function seg() {
    var enc = document.querySelector('input[name=enc]:checked').value;
    var r = S.segments($('msg').value, { encoding: enc });
    $('sSeg').textContent = r.segments;
    $('sPer').textContent = r.segments > 1 ? r.perSegment + ' per part' : 'single limit ' + r.singleLimit;
    $('sEnc').textContent = r.encoding;
    $('sUnits').textContent = r.units + ' ' + r.unitName;
    $('sChars').textContent = r.characters;
    $('sLeft').textContent = r.segments ? r.remaining + ' left in last part' : '';
    $('sBytes').textContent = r.bytes;
    var flags = '';
    if (r.nonGsmChars.length) flags += '<p class="warn">Not in GSM-7: ' + r.nonGsmChars.map(function (c) { return '<span class="pill bad">' + esc(show(c)) + ' ' + S.codePoint(c) + '</span>'; }).join('') + '</p>';
    if (r.extendedChars.length) flags += '<p class="info">Extended GSM characters, 2 each: ' + r.extendedChars.map(function (c) { return '<span class="pill">' + esc(show(c)) + '</span>'; }).join('') + '</p>';
    $('sFlags').innerHTML = flags;
    $('sParts').innerHTML = r.parts.map(function (p, i) { return '<code>' + (i + 1) + '/' + r.parts.length + ': ' + esc(p) + '</code>'; }).join('');
    $('fix').disabled = !S.toGsm($('msg').value).replaced.length;
  }

  function nums() {
    var region = $('region').value || undefined;
    var rows = $('nums').value.split(/\r?\n/).filter(function (s) { return s.trim(); }).map(function (n) { return S.parsePhone(n, region); });
    $('numTable').tBodies[0].innerHTML = rows.map(function (r) {
      return '<tr><td>' + esc(r.input) + '</td>' + (r.valid
        ? '<td class="ok">' + esc(r.e164) + '</td><td>+' + r.callingCode + ' ' + esc(r.country) + '</td>'
        : '<td class="bad">invalid</td><td>' + esc(r.reason) + '</td>') + '</tr>';
    }).join('');
    return rows;
  }

  function otp() {
    var r = S.lintOtp($('tpl').value, { codeLength: parseInt($('clen').value, 10) || 6, androidHash: $('andr').checked, domain: $('dom').value.trim() || undefined });
    $('otpResult').innerHTML = (r.ok ? '<strong class="ok">Pass</strong>' : '<strong class="bad">Fail</strong>') + ' &middot; rendered: ' + r.segments.segments + ' segment(s), ' + r.segments.encoding + ', ' + r.segments.units + ' ' + r.segments.unitName;
    $('otpIssues').innerHTML = r.passed.map(function (p) { return '<li class="ok">' + esc(p) + '</li>'; }).join('') +
      r.issues.map(function (i) { return '<li class="' + (i.level === 'error' ? 'bad' : i.level) + '">' + esc(i.text) + '</li>'; }).join('');
  }

  S.regions().sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (r) {
    var o = document.createElement('option'); o.value = r.region; o.textContent = r.name + ' (+' + r.code + ')'; $('region').appendChild(o);
  });
  $('msg').addEventListener('input', seg);
  Array.prototype.forEach.call(document.querySelectorAll('input[name=enc]'), function (el) { el.addEventListener('change', seg); });
  $('fix').addEventListener('click', function () { $('msg').value = S.toGsm($('msg').value).text; seg(); });
  $('clear').addEventListener('click', function () { $('msg').value = ''; seg(); $('msg').focus(); });
  $('nums').addEventListener('input', nums);
  $('region').addEventListener('change', nums);
  $('copyNums').addEventListener('click', function () {
    var list = nums().filter(function (r) { return r.valid; }).map(function (r) { return r.e164; }).join('\n');
    var done = function () { $('copied').textContent = 'Copied'; setTimeout(function () { $('copied').textContent = ''; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(list).then(done, function () {}); else done();
  });
  ['tpl', 'clen', 'dom'].forEach(function (id) { $(id).addEventListener('input', otp); });
  $('andr').addEventListener('change', otp);
  seg(); nums(); otp();
})();
