import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * No inside names in what the app says (2026-12-23). To a person there is one thing, their Worbus
 * Server; `lb-bot`, `navi-connect` and `hub` are names of its parts.
 *
 *     node --test src/server-words.harness.ts
 *
 * Read with TypeScript's own parser, so comments and code never count, only text. A sentence the
 * server sends (`reason`, `error`) is shown as it came and is not checked here.
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(root + file, 'utf8');
const INSIDE = /lb-bot|navi-connect|\bhubs?\b/i;

/** Files whose text may use the names, each with its reason. */
const ALLOWED: Record<string, string> = {
    'src/renderer/features/settings/components/settings-keywords.ts':
        'people may search Settings for the old names; settings-search.harness.ts requires them',
};

// Everything given to a logger is for the log: `logger.warn(...)`, `log.info(...)`,
// `console.log(...)`, `deps.log('warn', ...)`, `deps.log.info(...)`.
const LOGS = /(^|\.)(logger|log|console)(\.\w+)?$/;

const inLog = (node: ts.Node): boolean => {
    for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
        if (ts.isCallExpression(at) && LOGS.test(at.expression.getText())) return true;
        if (ts.isFunctionLike(at)) return false;
    }
    return false;
};

/** A name code uses, not words: an import path, a channel, a route, a key, a union's member. */
const isCode = (node: ts.Node, text: string): boolean =>
    !ts.isJsxText(node) &&
    !ts.isJsxAttribute(node.parent) &&
    /^[a-z\d./:@_-]+$/i.test(text) &&
    // A label of one word starts with a capital ("Hub"); a name in code here does not.
    !/^[A-Z][a-z]+$/.test(text);

const insideNames = (file: string, source: string): string[] => {
    const src = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
        if (
            ts.isStringLiteralLike(node) ||
            ts.isTemplateHead(node) ||
            ts.isTemplateMiddleOrTemplateTail(node) ||
            ts.isJsxText(node)
        ) {
            const text = node.text.trim();
            if (INSIDE.test(text) && !isCode(node, text) && !inLog(node)) {
                const { line } = src.getLineAndCharacterOfPosition(node.getStart());
                found.push(`${file}:${line + 1}: ${text}`);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(src);
    return found;
};

test('the_check_sees_text_and_only_text', () => {
    const seen = (source: string) => insideNames('x.tsx', source).length;
    assert.equal(seen("const a = 'Open in lb-bot';"), 1);
    assert.equal(seen('const a = `Your hub ${b} is away`;'), 1);
    assert.equal(seen('const a = `${b} on the hub`;'), 1);
    assert.equal(seen('const a = <p>The hub is away</p>;'), 1);
    assert.equal(seen('const a = <p>hub</p>;'), 1);
    assert.equal(seen('const a = <p title="hub" />;'), 1);
    assert.equal(seen("const a = { label: 'Hub' };"), 1);
    assert.equal(seen("toast.error({ message: 'lb-bot refused' });"), 1);
    assert.equal(seen("// the hub\nimport a from './hub/lb-bot';"), 0);
    assert.equal(seen("ipc.on('hub-message', () => {});"), 0);
    assert.equal(seen("logger.warn('the hub is away');"), 0);
    assert.equal(seen("deps.log.info(`the hub ${b ? 'of lb-bot' : ''} is away`);"), 0);
    // What runs inside a logged callback is not the log line.
    assert.equal(seen("log.info(run(() => toast('the hub is away')));"), 1);
});

test('no_inside_name_in_the_code_s_own_texts', () => {
    const files = execFileSync(
        'git',
        ['ls-files', 'src/renderer', 'src/main', 'src/shared', 'src/preload'],
        { cwd: root, encoding: 'utf8' },
    )
        .split('\n')
        .filter((file) => /\.tsx?$/.test(file) && !/\.(harness|d)\.ts$/.test(file));
    assert.ok(files.length > 500, `only ${files.length} files read`);
    for (const file of Object.keys(ALLOWED)) assert.ok(files.includes(file), `${file} is gone`);
    assert.deepEqual(
        files.filter((file) => !(file in ALLOWED)).flatMap((file) => insideNames(file, read(file))),
        [],
    );
});

test('no_inside_name_in_the_translations', () => {
    const found: string[] = [];
    const walk = (node: unknown, trail: string) => {
        if (typeof node === 'string') {
            if (INSIDE.test(node)) found.push(`${trail}: ${node}`);
        } else if (node && typeof node === 'object') {
            for (const [key, value] of Object.entries(node)) walk(value, `${trail}.${key}`);
        }
    };
    walk(JSON.parse(read('src/i18n/locales/en.json')), 'en');
    assert.deepEqual(found, []);
});
