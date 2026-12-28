# SMS segment calculator, E.164 checker and OTP template lint

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/blureshot/sms-segment-e164-calc)

Homebrew (macOS, Linux): `brew install blureshot/tap/sms-segment-e164-calc`

**Open it:** https://blureshot.github.io/sms-segment-e164-calc/

Three small offline tools for anyone who sends SMS from code: sign-up codes, alerts, reminders.

1. **Segment counter.** Exact GSM-7 and UCS-2 segment count, the characters that force UCS-2, extended GSM characters that count twice, and the text of every part as it would be split.
2. **E.164 checker.** Normalizes `0044 20 7946 0018`, `(212) 555-0123` or `+34 612 345 678` to E.164, finds the country from the calling code (and from the area code for +1 and +7) and checks the national number length.
3. **OTP template lint.** Renders a template with a dummy code and checks: placeholder present, one segment, GSM-7 only, no links, the Android SMS Retriever app hash and 140-byte limit, and the `@domain #code` last line for domain-bound codes.

There is a static page (HTML, CSS and plain JavaScript, no build step, network requests blocked by its Content Security Policy) and a Node CLI with zero dependencies.

## Limits used

| Encoding | One SMS | Per part of a long SMS | Counted in |
|---|---|---|---|
| GSM-7 | 160 | 153 | septets; `^ { } \ [ ~ ] \|`, the euro sign and form feed count 2 |
| UCS-2 | 70 | 67 | UTF-16 code units; emoji outside the BMP count 2 |

A long message carries a 6-byte user data header in every part, which is why 160 becomes 153 and 70 becomes 67. An escape pair or a surrogate pair is never split across two parts, so a part can end one unit short.

## Command line

Requires Node.js 18 or newer. No install step:

```
git clone https://github.com/blureshot/sms-segment-e164-calc
cd sms-segment-e164-calc
node bin/sms-calc.js segments "Price: 5 EUR [promo] today"
```

```
$ node bin/sms-calc.js segments "Your code is 1234. Don't share it."
GSM-7: 34 characters, 34 septets
1 segment (160 per segment), 126 left in the last one

$ node bin/sms-calc.js e164 "+34 612 345 678" "0044 20 7946 0018" "+34 6123"
+34 612 345 678	+34612345678	+34	ES	Spain
0044 20 7946 0018	+442079460018	+44	GB	United Kingdom
+34 6123	INVALID	too short for Spain

$ node bin/sms-calc.js e164 "612 345 678" --region ES
612 345 678	+34612345678	+34	ES	Spain

$ node bin/sms-calc.js otp "Acme: your login code is {code}. Do not share it."
ok    code placeholder found
ok    GSM-7 only
ok    one segment (49 of 160)
result: pass
```

Other commands: `fix` (replace curly quotes, dashes, non-breaking spaces and similar look-alikes with GSM-7 characters), `--json` on every command, `-` to read from stdin. `e164` and `otp` exit with code 1 when something fails, so they fit in a CI step.

As a library:

```js
const S = require('./src/sms.js');
S.segments('Hello');            // { encoding: 'GSM-7', segments: 1, units: 5, ... }
S.parsePhone('+1 416 555 0199'); // { valid: true, e164: '+14165550199', region: 'CA', ... }
S.lintOtp('Code: {code}', { androidHash: true });
```

## Docker

Public image (`node:20-alpine`, runs as a non-root user):

```
docker run --rm ghcr.io/blureshot/sms-segment-e164-calc segments "Your code is 123456"
docker run --rm ghcr.io/blureshot/sms-segment-e164-calc e164 "+34 612 345 678" "+44 20 7946 0018"
echo "Acme: your code is {code}" | docker run --rm -i ghcr.io/blureshot/sms-segment-e164-calc otp
```

## Notes

- Some carriers use national language shift tables (Turkish, Spanish, Portuguese, Indian languages) or transliterate UCS-2 to GSM-7. This tool counts the standard default alphabet, which is what most gateways bill by.
- The E.164 check looks at the country code and the national number length. It does not tell you whether a number is assigned or reachable.
- Numbering plan data: Google libphonenumber metadata, Apache-2.0 (see NOTICE). `tools/gen_data.py` regenerates it.

## Tests

```
node --test test/*.test.js
```

## Related

If you test sign-up or OTP flows and need a number to receive the SMS, [SMSRec](https://smsrec.com/?utm_source=github&utm_campaign=sms-segment-calc) offers temporary numbers in many countries.

## License

MIT. Numbering plan data: Apache-2.0, see NOTICE.
