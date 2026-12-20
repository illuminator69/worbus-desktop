/**
 * Worbus P4 (design §6.8): the one redaction rule for everything that leaves through Export
 * diagnostics. A port of the controller's reference (`redact_ref.py`, ruling R2); Worbus for Android applies
 * the same rule, and `diagnostics-redaction.harness.ts` holds both apps to the same vectors.
 *
 * Applied per line, in this order:
 *   a. a quoted JSON field whose name contains password, secret, token, apikey, key or
 *      authorization (any case): its string value;
 *   b. the same names unquoted, `name=value` / `name: value` (a quoted value, or an optional
 *      Bearer/Basic scheme plus one run up to whitespace, `&`, `,`, `;` or a quote);
 *   c. a bare `bearer <credential>`, any case;
 *   d. the Subsonic `u`, `t`, `s`, `p` query parameters;
 *   e. `user:password@` in a URL.
 *
 * Worbus for desktop adds one rule of its own: every value under main-config.json's `server` record (the
 * saved passwords, keyed by server id, a name the field rule does not catch).
 *
 * Known limit: a credential split across two lines is not caught by a per-line rule.
 *
 * No Electron import: the harness runs this under `node --test`.
 */

import type { ZipEntry } from '/@/main/utils/zip';

export const REDACTED = '[removed]';

// Rule v3 (README of the 2026-12-16 round, contract C1). Every class is ASCII and spelled out: no
// `\s`, `\w` or `\b`, and the `i` flag only (never `u` or `v`), so case folding stays ASCII for these
// letters. Whitespace is space, tab, CR, LF, FF, VT; a word character is [A-Za-z0-9_]; "any
// character" never crosses CR or LF.
//
// Linear in the line's length: a name is found by one lookahead (the first sensitive word in the
// run) and then one greedy run. The run is followed by a character outside its own class (a
// quote, a colon, an equals sign, a backslash), so backing off could never succeed and the
// failure costs one pass; the starts of a name are anchored by a quote or by a lookbehind.
const WS = '[ \\t\\r\\n\\f\\v]';
const W = '(?:password|secret|token|apikey|key|authorization)';
const CLS = '[A-Za-z0-9_.\\-]';
const NAME = `(?=${CLS}*?${W})${CLS}+`;
const DQ = '"(?:[^"\\\\\\r\\n]|\\\\[^\\r\\n])*"';
const SQ = "'(?:[^'\\\\\\r\\n]|\\\\[^\\r\\n])*'";

// Rule a' : a sensitive field inside escaped JSON, a document carried as a string so its quotes read
// `\"`. The value ends at the next `\"`.
const A2 = new RegExp(`\\\\"(${NAME})\\\\"(${WS}*:${WS}*)\\\\"(?:(?!\\\\")[^\\r\\n])*\\\\"`, 'gi');
// Rule a: a quoted field, the name and the value each in double or single quotes.
const A = new RegExp(
    `(["'])(${NAME})\\1(${WS}*:${WS}*)(?:(")${DQ.slice(1)}|(')${SQ.slice(1)})`,
    'gi',
);
// Rule b: an unquoted name, `=` or `:`, then a quoted value (either quote) or one bare run.
const B = new RegExp(
    `(?<![A-Za-z0-9_.\\-"])(${NAME})(${WS}*[:=]${WS}*)(?:(")${DQ.slice(1)}|(')${SQ.slice(1)}|(?:(?:bearer|basic)${WS}+)?[^ \\t\\r\\n\\f\\v&,;"']+)`,
    'gi',
);
const C = new RegExp(`(?<![A-Za-z0-9_])(bearer)${WS}+[A-Za-z0-9._~+/=\\-]+`, 'gi');
const D = /([?&])([utsp])=([^& \t\r\n\f\v"'\\#<>]+)/g;

// Rule e: userinfo in a URL, `scheme://user:password@`. The tail after `://` is found first, then
// the scheme is walked back over once (see `redactUserinfo`). e1 is the v2 form, a password with no
// whitespace; e2 a password holding spaces or tabs, 1 to 64 characters, none of / @ " CR LF, when
// the user does not start with `[` (an IPv6 host) and the password does not start with 1 to 5
// digits and a non-word character (a port followed by words).
const E_TAIL = new RegExp(
    `://(?:[^/ \\t\\r\\n\\f\\v:@"]+:[^/ \\t\\r\\n\\f\\v@"]+@|(?!\\[)[^/ \\t\\r\\n\\f\\v:@"]+:(?!\\d{1,5}[^A-Za-z0-9_])[^/@"\\r\\n]{1,64}?@)`,
    'g',
);
const isSchemeChar = (c: string): boolean => /^[A-Za-z0-9+.-]$/.test(c);
const isLetter = (c: string): boolean => /^[A-Za-z]$/.test(c);
const isWordChar = (c: string): boolean => /^[A-Za-z0-9_]$/.test(c);

const redactUserinfo = (s: string): string => {
    const out: string[] = [];
    let last = 0;
    let pos = 0;
    for (;;) {
        E_TAIL.lastIndex = pos;
        const m = E_TAIL.exec(s);
        if (!m) break;
        const i = m.index;
        let j = i;
        while (j > last && isSchemeChar(s[j - 1])) j -= 1;
        let letterAtBoundary = false;
        for (let k = j; k < i; k += 1) {
            if (isLetter(s[k]) && (k === 0 || !isWordChar(s[k - 1]))) {
                letterAtBoundary = true;
                break;
            }
        }
        if (letterAtBoundary) {
            out.push(`${s.slice(last, i)}://${REDACTED}@`);
            last = pos = i + m[0].length;
        } else {
            pos = i + 1;
        }
    }
    out.push(s.slice(last));
    return out.join('');
};

// Settings objects also drop `credential` and `cookie` fields, as the sanitizer this replaced did.
const SENSITIVE_NAME = /password|secret|token|apikey|key|authorization|credential|cookie/i;

// Electron's safeStorage backend choice (`localSettings.set('password_store', …)`, main-config.json
// top level): not a secret, and the one setting that explains a Linux keyring problem. Exempt only
// that key, at that depth, holding one of Chromium's backend names; any other value stays removed.
const PASSWORD_STORE_BACKENDS = new Set([
    'basic',
    'gnome',
    'gnome-keyring',
    'gnome-libsecret',
    'kwallet',
    'kwallet5',
    'kwallet6',
]);
const isPasswordStoreChoice = (key: string, value: string, depth: number): boolean =>
    depth === 0 && key === 'password_store' && PASSWORD_STORE_BACKENDS.has(value);

/** One line, redacted. */
export const redact = (line: string): string =>
    redactUserinfo(
        line
            .replace(A2, (_m, name: string, sep: string) => `\\"${name}\\"${sep}\\"${REDACTED}\\"`)
            .replace(A, (_m, q: string, name: string, sep: string, dq?: string, sq?: string) => {
                const vq = dq ?? sq ?? '';
                return `${q}${name}${q}${sep}${vq}${REDACTED}${vq}`;
            })
            .replace(B, (_m, name: string, sep: string, dq?: string, sq?: string) => {
                const vq = dq ?? sq ?? '';
                return `${name}${sep}${vq}${REDACTED}${vq}`;
            })
            .replace(C, (_m, word: string) => `${word} ${REDACTED}`)
            .replace(D, (_m, lead: string, param: string) => `${lead}${param}=${REDACTED}`),
    );

/**
 * {@link redact}, for Worbus for desktop's own log lines. They print objects with `util.inspect`
 * (logger.ts): `secret: 'abc'`, the name bare or in single quotes and the value in single quotes.
 * Rule v3 covers that form itself, so this is the same rule.
 */
export const redactLogLine = (line: string): string => redact(line);

/** A whole text, redacted line by line (the line endings kept). */
export const redactText = (text: string): string =>
    text
        .split(/(\r?\n)/)
        .map((part, i) => (i % 2 === 0 ? redactLogLine(part) : part))
        .join('');

/**
 * A parsed settings object, redacted: a string under a sensitive name becomes the mark, every
 * other string goes through {@link redact} (a URL kept in a setting), and with `serverRecord`
 * every value under the top-level `server` record is replaced whatever it is called.
 */
export const redactSettings = (value: unknown, serverRecord = false, depth = 0): unknown => {
    if (typeof value === 'string') return redact(value);
    if (value === null || typeof value !== 'object') return value;
    if (depth >= 20) return REDACTED;
    if (Array.isArray(value)) return value.map((item) => redactSettings(item, false, depth + 1));
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
        if (serverRecord && depth === 0 && key === 'server') {
            out[key] =
                nested && typeof nested === 'object' && !Array.isArray(nested)
                    ? Object.fromEntries(Object.keys(nested).map((id) => [id, REDACTED]))
                    : REDACTED;
        } else if (typeof nested === 'string' && isPasswordStoreChoice(key, nested, depth)) {
            out[key] = nested;
        } else if (typeof nested === 'string' && SENSITIVE_NAME.test(key)) {
            out[key] = REDACTED;
        } else {
            out[key] = redactSettings(nested, false, depth + 1);
        }
    }
    return out;
};

const json = (value: unknown): Buffer => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');

/** The first lines of the export (ruling R1): what was running, the server's version included. */
export const diagnosticsHeader = (h: {
    appVersion: string;
    arch: string;
    electron: string;
    exportedAt: string;
    os: string;
    serverVersion: null | string;
}): string =>
    [
        `Worbus ${h.appVersion}`,
        `${h.os} (${h.arch})`,
        `Electron ${h.electron}`,
        h.serverVersion ? `Worbus Server ${h.serverVersion}` : 'server version unknown',
        `Exported ${h.exportedAt}`,
        '',
    ].join('\n');

export interface DiagnosticsInput {
    /** main-config.json as read from disk; null when it could not be read. */
    configRaw: null | string;
    diagnostics: Record<string, unknown>;
    header: string;
    logs: { data: Buffer; name: string }[];
    rendererSettings: null | Record<string, unknown>;
}

/**
 * Every file Export diagnostics writes, each one redacted. A config that does not parse is left
 * out rather than written as it is.
 */
export const diagnosticsEntries = (input: DiagnosticsInput): ZipEntry[] => {
    const entries: ZipEntry[] = [
        { data: Buffer.from(redactText(input.header), 'utf8'), name: 'header.txt' },
        { data: json(redactSettings(input.diagnostics)), name: 'diagnostics.json' },
    ];
    if (input.configRaw !== null) {
        let parsed: undefined | unknown;
        try {
            parsed = JSON.parse(input.configRaw);
        } catch {
            parsed = undefined;
        }
        if (parsed !== undefined) {
            entries.push({ data: json(redactSettings(parsed, true)), name: 'main-config.json' });
        }
    }
    if (input.rendererSettings) {
        entries.push({
            data: json(redactSettings(input.rendererSettings)),
            name: 'renderer-settings.json',
        });
    }
    for (const log of input.logs) {
        entries.push({
            data: Buffer.from(redactText(log.data.toString('utf8')), 'utf8'),
            name: log.name,
        });
    }
    return entries;
};
