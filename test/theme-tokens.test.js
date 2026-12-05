import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { tokensCases, tokensSuite } from '../src/theme/tokens.js'
import { tempDir, writeFiles } from '../src/files.js'

const CONFIG = `tokens:
    color:
        accent: '#aa0000'
        text: '#111111'
    space:
        gutter_wide: 2rem
`
const CSS = `:root {
    --demo-accent: var(--theme-color-accent, #aa0000);
    --nera-code-bg: var(--theme-color-text, #111111);
}
body { color: var(--theme-color-text, #111111); padding: var(--theme-space-gutter-wide, 2rem); }
a { color: var(--demo-accent); }
`
const DEFAULT_RULE = ':root{--theme-color-accent:#aa0000;--theme-color-text:#111111;--theme-space-gutter-wide:2rem;}'
const OVERRIDE_RULE = ':root{--theme-color-accent:#006400;--theme-color-text:#111111;--theme-space-gutter-wide:2rem;}'

const html = (rule) => `<!DOCTYPE html>
<html lang="en">
  <head>
    <style>${rule}</style>
  </head>
  <body><main>Text</main></body>
</html>
`
const theme = (files = {}) => writeFiles(tempDir('nera-tokens-theme-'), { 'config/theme.yaml': CONFIG, 'assets/css/theme.css': CSS, ...files })
const build = (rule, pages = {}) => writeFiles(tempDir('nera-tokens-'), { 'index.html': html(rule), 'de/index.html': html(rule), ...pages })

const options = (extra = {}) => ({
    root: theme(),
    defaults: build(DEFAULT_RULE),
    overrides: build(OVERRIDE_RULE),
    prefix: '--theme',
    override: { token: 'color.accent', value: '#006400' },
    injected: { token: 'color.injected', value: 'red}body{display:none' },
    ...extra,
})
const problemsOf = (opts) => Object.fromEntries(tokensCases(opts).map(({ name, check }) => [name, check()]))
const READS = 'reads its defaults from config/theme.yaml'
const DEFAULTS = 'emits every default token in one :root rule on every page'
const OVERRIDE = 'emits the site\'s color.accent and keeps every other token at its default'
const INJECTED = 'does not emit a value containing }'
const CSS_READS = 'assets/css/theme.css reads every token as var(--theme-…, <the same default>)'
const CSS_APPLIES = 'assets/css/theme.css applies every local property that reads a token'

// The suite itself, on a theme and builds that pass every case.
tokensSuite(options())

describe('tokensCases', () => {
    it('generates the config and build cases, the injected case and the two stylesheet cases', () => {
        expect(tokensCases(options()).map(({ name }) => name)).toEqual([
            READS, DEFAULTS, OVERRIDE, INJECTED, CSS_READS, CSS_APPLIES,
        ])
        expect(tokensCases(options({ injected: undefined, css: null })).map(({ name }) => name)).toEqual([
            READS, DEFAULTS, OVERRIDE,
        ])
    })

    it('finds no problem in a theme and builds that keep the token contract', () => {
        for (const problems of Object.values(problemsOf(options()))) expect(problems).toEqual([])
    })

    it('reports a config that cannot prove the override, and a default that is not a scalar', () => {
        const config = CONFIG.replace('        text:', '        injected: x\n        text:') + '    font:\n        stack: [a, b]\n'
        expect(problemsOf(options({ root: theme({ 'config/theme.yaml': config }), override: { token: 'color.link', value: '#006400' } }))[READS]).toEqual([
            'config/theme.yaml: --theme-font-stack has the default ["a","b"]; a token\'s default is a string or a number.',
            'config/theme.yaml has no tokens.color.link, the token the overrides variant changes. Override a token the theme defines.',
            'config/theme.yaml defines tokens.color.injected, the token the overrides variant injects. Inject a site token the theme does not define.',
        ])
        expect(problemsOf(options({ override: { token: 'color.accent', value: '#aa0000' } }))[READS]).toEqual([
            expect.stringMatching(
                '--theme-color-accent defaults to #aa0000, the override\'s own value, ' +
                    'so the override proves nothing\\.',
            ),
        ])
    })

    it('reports a page without the :root rule or with a token missing or changed', () => {
        const problems = problemsOf(options({
            defaults: build(DEFAULT_RULE, { 'a.html': html('body{}'), 'b.html': html(DEFAULT_RULE.replace('#111111', '#222222')), 'c.html': '<main></main>' }),
        }))[DEFAULTS]
        expect(problems).toEqual([
            'a.html: the first <style> is not a :root rule ("body{}"). The theme\'s layout must emit the tokens as :root { … } in the head.',
            'b.html: the :root rule lacks --theme-color-text: #111111. Emit every token of config/theme.yaml, a site value over the default.',
            'c.html: the first <style> is not a :root rule (""). The theme\'s layout must emit the tokens as :root { … } in the head.',
        ])
    })

    it('reports an override that is not emitted, one that keeps the default beside it, and other tokens off their default', () => {
        const problems = problemsOf(options({
            overrides: build(OVERRIDE_RULE, {
                'a.html': html(DEFAULT_RULE),
                'b.html': html(OVERRIDE_RULE.replace(';}', ';--theme-color-accent:#aa0000;}')),
                'c.html': html(OVERRIDE_RULE.replace('2rem', '3rem')),
            }),
        }))[OVERRIDE]
        expect(problems).toEqual([
            'a.html: the :root rule lacks --theme-color-accent: #006400. Emit every token of config/theme.yaml, a site value over the default.',
            'a.html: the :root rule still declares --theme-color-accent: #aa0000, the default, next to the override. A site value replaces the default.',
            'b.html: the :root rule still declares --theme-color-accent: #aa0000, the default, next to the override. A site value replaces the default.',
            'c.html: the :root rule lacks --theme-space-gutter-wide: 2rem. Emit every token of config/theme.yaml, a site value over the default.',
        ])
    })

    it('reports an emitted injected token, its value, and extra braces', () => {
        const problems = problemsOf(options({
            overrides: build(OVERRIDE_RULE, {
                'a.html': html(OVERRIDE_RULE.replace(';}', ';--theme-color-injected:red}body{display:none;}')),
                'b.html': html(OVERRIDE_RULE).replace('<main>', '<main>red}body{display:none'),
            }),
        }))[INJECTED]
        expect(problems).toEqual([
            'a.html: emits --theme-color-injected or its value "red}body{display:none". Drop a token value that contains } before it reaches the :root rule.',
            'a.html: the :root rule holds the braces "{}{}", expected one { and one }. A token value must not open or close a rule.',
            expect.stringMatching(/^b\.html: emits --theme-color-injected or its value/),
        ])
    })

    it('reports a token the stylesheet never reads, reads with another default, or does not define', () => {
        const css = CSS.replace('var(--theme-color-text, #111111); padding', 'var(--theme-color-text, #000); padding')
            .replace(/padding: var\(--theme-space-gutter-wide, 2rem\)/, 'margin: var(--theme-space-gutter, 1rem)')
        const problems = problemsOf(options({ root: theme({ 'assets/css/theme.css': css }) }))[CSS_READS]
        expect(problems).toEqual([
            'assets/css/theme.css: var(--theme-color-text, #000) falls back to "#000", expected the default from config/theme.yaml: var(--theme-color-text, #111111).',
            'assets/css/theme.css never reads --theme-space-gutter-wide. Use the token, or remove it from config/theme.yaml.',
            'assets/css/theme.css reads --theme-space-gutter, which config/theme.yaml does not define. Add it under tokens:, or use a property of the theme\'s own name.',
        ])
        const bare = problemsOf(options({ root: theme({ 'assets/css/theme.css': 'a { color: var(--theme-color-accent); }\n' }) }))[CSS_READS]
        expect(bare[0]).toBe('assets/css/theme.css: var(--theme-color-accent) falls back to null, expected the default from config/theme.yaml: var(--theme-color-accent, #aa0000).')
    })

    it('reports a local property that reads a token and is never applied, --nera-* excepted', () => {
        const css = CSS.replace('a { color: var(--demo-accent); }', '')
        expect(problemsOf(options({ root: theme({ 'assets/css/theme.css': css }) }))[CSS_APPLIES]).toEqual([
            'assets/css/theme.css: --demo-accent reads --theme-color-accent but nothing applies var(--demo-accent). Use it, or drop it.',
        ])
        expect(problemsOf(options({ ignoreLocals: [] }))[CSS_APPLIES]).toEqual([
            'assets/css/theme.css: --nera-code-bg reads --theme-color-text but nothing applies var(--nera-code-bg). Use it, or drop it.',
        ])
    })

    it('reads another prefix, config and stylesheet when told to', () => {
        const root = theme({ 'config/tokens.yaml': CONFIG, 'assets/site.css': CSS.replaceAll('--theme-', '--ds-') })
        const opts = options({
            root,
            config: 'config/tokens.yaml',
            css: 'assets/site.css',
            prefix: '--ds',
            defaults: build(DEFAULT_RULE.replaceAll('--theme-', '--ds-')),
            overrides: build(OVERRIDE_RULE.replaceAll('--theme-', '--ds-')),
        })
        for (const problems of Object.values(problemsOf(opts))) expect(problems).toEqual([])
        expect(tokensCases(opts).map(({ name }) => name)[4]).toBe('assets/site.css reads every token as var(--ds-…, <the same default>)')
    })

    it('reports builds without public/ and a missing stylesheet', () => {
        const missing = path.join(tempDir('nera-tokens-'), 'public')
        const root = theme({ 'assets/css/theme.css': null })
        const problems = problemsOf(options({ root, defaults: missing, overrides: missing }))
        for (const name of [DEFAULTS, OVERRIDE, INJECTED]) {
            expect(problems[name]).toEqual([
                expect.stringMatching(/does not exist: the (default|overrides) build wrote no public\/ dir/),
            ])
        }
        for (const name of [CSS_READS, CSS_APPLIES]) {
            expect(problems[name]).toEqual([`${path.join(root, 'assets/css/theme.css')} does not exist. Pass the theme's stylesheet as { css } relative to ${root}, or css: null to skip the stylesheet cases.`])
        }
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => tokensCases(options({ root: 'theme' }))).toThrow(/tokensSuite\(\{ root \}\) expects the absolute path of the theme repo/)
        expect(() => tokensCases(options({ defaults: undefined })))
            .toThrow(/tokensSuite\(\{ defaults \}\) expects .*builds\.default\.public/)
        expect(() => tokensCases(options({ overrides: 'x' }))).toThrow(/tokensSuite\(\{ overrides \}\) expects .*builds\.overrides\.public/)
        for (const prefix of [undefined, 'theme', '--theme-']) {
            expect(() => tokensCases(options({ prefix })))
                .toThrow(/tokensSuite\(\{ prefix \}\) expects the custom-property prefix/)
        }
        expect(() => tokensCases(options({ override: { token: 'accent', value: '#006400' } }))).toThrow(/tokensSuite\(\{ override \}\) expects the token the overrides variant sets as \{ token: 'group\.name', value \}/)
        expect(() => tokensCases(options({ injected: { token: 'color.injected', value: 'red' } }))).toThrow(/tokensSuite\(\{ injected \}\) expects .* with a \} in its value/)
        expect(() => tokensCases(options({ config: '../theme.yaml' }))).toThrow(/tokensSuite\(\{ config \}\) expects the theme's config file relative to root/)
        expect(() => tokensCases(options({ css: '' }))).toThrow(/tokensSuite\(\{ css \}\) expects .* or null to skip the stylesheet cases/)
        expect(() => tokensCases(options({ ignoreLocals: ['nera-'] }))).toThrow(/tokensSuite\(\{ ignoreLocals \}\)/)
        expect(() => tokensCases(options({ config: 'config/missing.yaml' }))).toThrow(/config\/missing\.yaml does not exist\. Pass the theme's config file as \{ config \}/)
        expect(() => tokensCases(options({ root: theme({ 'config/theme.yaml': 'tokens:\n    accent: red\n' }) }))).toThrow(/has no tokens: mapping of groups/)
    })
})
