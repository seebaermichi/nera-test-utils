// §S7 "Tokens" and §S2.5 of a theme: the defaults of config/theme.yaml are
// emitted as custom properties in one `:root` rule on every page, a site
// override changes only its token, a value with `}` is not emitted, and the
// theme's stylesheet reads every token with the same default and applies
// what it reads. Modelled on the five themes' `test/tokens.test.js`.
import fs from 'node:fs'
import path from 'node:path'
import { loadYaml } from '../yaml.js'
import { checkPublicOption, checkRootOption, escapeRegExp, isPlainObject, isRelative, readPages, readText, registerCases } from './suite.js'

const isScalar = (value) => typeof value === 'string' || typeof value === 'number'
// `group.name` of a token, as config/theme.yaml nests it under `tokens:`.
const TOKEN = /^[a-z][\w-]*\.[a-z][\w-]*$/i

// The first <style> block of a page: core's inline token rule.
const styleOf = (html) => (/<style>([\s\S]*?)<\/style>/.exec(html) || [])[1] || ''

function checkToken(option, value, needsBrace) {
    if (!isPlainObject(value) || typeof value.token !== 'string' || !TOKEN.test(value.token) || !isScalar(value.value) || (needsBrace && !String(value.value).includes('}'))) {
        const example = needsBrace ? '{ token: \'color.injected\', value: \'red}body{display:none\' }' : '{ token: \'color.accent\', value: \'#006400\' }'
        throw new TypeError(`tokensSuite({ ${option} }) expects the token the overrides variant sets as { token: 'group.name', value }${needsBrace ? ' with a } in its value' : ''}, e.g. ${example}, got ${JSON.stringify(value)}.`)
    }
    const [group, name] = value.token.split('.')
    return { group, name, value: String(value.value) }
}

function normalize({
    root,
    defaults,
    overrides,
    prefix,
    override,
    injected,
    config = 'config/theme.yaml',
    css = 'assets/css/theme.css',
    ignoreLocals = ['--nera-'],
} = {}) {
    checkRootOption('tokensSuite', root)
    checkPublicOption('tokensSuite({ defaults })', defaults, 'builds.default.public')
    checkPublicOption('tokensSuite({ overrides })', overrides, 'builds.overrides.public')
    if (typeof prefix !== 'string' || !/^--[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(prefix)) {
        throw new TypeError(
            'tokensSuite({ prefix }) expects the custom-property prefix of the public tokens without a trailing dash, ' +
                `e.g. '--theme', got ${JSON.stringify(prefix)}.`,
        )
    }
    if (!isRelative(config)) {
        throw new TypeError(
            'tokensSuite({ config }) expects the theme\'s config file relative to root, ' +
                `e.g. 'config/theme.yaml', got ${JSON.stringify(config)}.`,
        )
    }
    if (css !== null && !isRelative(css)) {
        throw new TypeError(
            'tokensSuite({ css }) expects the theme\'s stylesheet relative to root, e.g. \'assets/css/theme.css\', ' +
                `or null to skip the stylesheet cases, got ${JSON.stringify(css)}.`,
        )
    }
    if (!Array.isArray(ignoreLocals) || !ignoreLocals.every((p) => typeof p === 'string' && p.startsWith('--'))) {
        throw new TypeError(
            'tokensSuite({ ignoreLocals }) expects custom-property prefixes such as [\'--nera-\'], ' +
                `got ${JSON.stringify(ignoreLocals)}.`,
        )
    }
    const configFile = path.join(root, config)
    if (!fs.existsSync(configFile)) {
        throw new Error(
            `tokensSuite: ${configFile} does not exist. ` +
                `Pass the theme's config file as { config }, relative to ${root}.`,
        )
    }
    const tokens = loadYaml(configFile)?.tokens
    if (!isPlainObject(tokens) || !Object.values(tokens).every(isPlainObject)) {
        throw new Error(
            `tokensSuite: ${configFile} has no tokens: mapping of groups (tokens: { color: { accent: '#…' } }). ` +
                'The suite reads the defaults from it.',
        )
    }
    const property = (group, name) => `${prefix}-${group}-${name.replace(/_/g, '-')}`
    return {
        root,
        defaults,
        overrides,
        prefix,
        config,
        css: css === null ? null : path.join(root, css),
        cssName: css,
        ignoreLocals,
        override: checkToken('override', override, false),
        injected: injected === undefined ? undefined : checkToken('injected', injected, true),
        property,
        tokens: Object.entries(tokens).flatMap(([group, values]) =>
            Object.entries(values).map(([name, value]) => ({ group, name, value, property: property(group, name) }))),
    }
}

// `<property>: <value>;` in a style rule.
const declaration = (property, value) =>
    new RegExp(`${escapeRegExp(property)}:\\s*${escapeRegExp(String(value))};`)

/**
 * Case: config/theme.yaml holds scalar defaults, the overridden token among
 * them with a default other than the override, and not the injected one.
 */
function readsDefaults({ config, tokens, override, injected, property }) {
    const problems = []
    if (tokens.length === 0) problems.push(`${config} defines no token. Add the theme's defaults under tokens:.`)
    for (const { property: prop, value } of tokens) {
        if (!isScalar(value)) {
            problems.push(
                `${config}: ${prop} has the default ${JSON.stringify(value)}; ` +
                    'a token\'s default is a string or a number.',
            )
        }
    }
    const accent = tokens.find((t) => t.group === override.group && t.name === override.name)
    if (accent === undefined) {
        problems.push(
            `${config} has no tokens.${override.group}.${override.name}, the token the overrides variant changes. ` +
                'Override a token the theme defines.',
        )
    } else if (String(accent.value) === override.value) {
        problems.push(
            `${config}: ${property(override.group, override.name)} defaults to ${override.value}, ` +
                'the override\'s own value, so the override proves nothing. Override it with another value.',
        )
    }
    if (injected && tokens.some((t) => t.group === injected.group && t.name === injected.name)) {
        problems.push(
            `${config} defines tokens.${injected.group}.${injected.name}, the token the overrides variant injects. ` +
                'Inject a site token the theme does not define.',
        )
    }
    return problems
}

/**
 * Problems with one page's token rule: not a single leading `:root` rule,
 * or a token not at `expected(token)`.
 */
function ruleProblems(file, html, tokens, expected) {
    const style = styleOf(html)
    if (!/^\s*:root\s*\{/.test(style)) {
        return [
            `${file}: the first <style> is not a :root rule (${JSON.stringify(style.slice(0, 60))}). ` +
                'The theme\'s layout must emit the tokens as :root { … } in the head.',
        ]
    }
    const wrong = tokens.filter((t) => !declaration(t.property, expected(t)).test(style))
        .map((t) => `${t.property}: ${expected(t)}`)
    return wrong.length === 0
        ? []
        : [
            `${file}: the :root rule lacks ${wrong.join('; ')}. ` +
                'Emit every token of config/theme.yaml, a site value over the default.',
        ]
}

/**
 * Case: every page of the default build emits every default token.
 */
function emitsDefaults({ defaults, tokens }) {
    const { built, problems } = readPages(defaults, 'the default build')
    for (const { file, html } of built) problems.push(...ruleProblems(file, html, tokens, (t) => t.value))
    return problems
}

/**
 * Case: every page of the overrides build emits the override, not its
 * default, and every other token at its default.
 */
function emitsOverride({ overrides, tokens, override, property }) {
    const { built, problems } = readPages(overrides, 'the overrides build')
    const prop = property(override.group, override.name)
    const isOverridden = (t) => t.property === prop
    const fallback = tokens.find(isOverridden)
    for (const { file, html } of built) {
        problems.push(...ruleProblems(file, html, tokens, (t) => (isOverridden(t) ? override.value : t.value)))
        if (fallback && declaration(prop, fallback.value).test(styleOf(html))) {
            problems.push(
                `${file}: the :root rule still declares ${prop}: ${fallback.value}, the default, ` +
                    'next to the override. A site value replaces the default.',
            )
        }
    }
    return problems
}

/**
 * Case: no page of the overrides build emits the injected token or its
 * value, and the token rule holds one `{` and one `}`.
 */
function dropsInjected({ overrides, injected, property }) {
    const { built, problems } = readPages(overrides, 'the overrides build')
    const prop = property(injected.group, injected.name)
    for (const { file, html } of built) {
        if (html.includes(prop) || html.includes(injected.value)) {
            problems.push(
                `${file}: emits ${prop} or its value ${JSON.stringify(injected.value)}. ` +
                    'Drop a token value that contains } before it reaches the :root rule.',
            )
        }
        const braces = (styleOf(html).match(/[{}]/g) || []).join('')
        if (braces !== '{}') {
            problems.push(
                `${file}: the :root rule holds the braces "${braces}", expected one { and one }. ` +
                    'A token value must not open or close a rule.',
            )
        }
    }
    return problems
}

const readCss = ({ css, root }) =>
    readText(
        css,
        `Pass the theme's stylesheet as { css } relative to ${root}, or css: null to skip the stylesheet cases.`,
    )

/**
 * Case: the stylesheet reads every token as `var(<prop>, <its default>)`,
 * at least once, and reads no other property of the prefix.
 */
function readsEveryToken(opts) {
    const { text, problems } = readCss(opts)
    if (problems.length > 0) return problems
    const known = new Set(opts.tokens.map((t) => t.property))
    for (const { property, value } of opts.tokens) {
        const uses = [
            ...text.matchAll(new RegExp(`var\\(${escapeRegExp(property)}(,\\s*([^;]*?))?\\)(?=[;\\s/,)])`, 'g')),
        ]
        if (uses.length === 0) {
            problems.push(`${opts.cssName} never reads ${property}. Use the token, or remove it from ${opts.config}.`)
        }
        for (const use of uses) {
            if (use[2] !== String(value)) {
                problems.push(
                    `${opts.cssName}: ${use[0]} falls back to ${JSON.stringify(use[2] ?? null)}, ` +
                        `expected the default from ${opts.config}: var(${property}, ${value}).`,
                )
            }
        }
    }
    for (const [, prop] of text.matchAll(new RegExp(`var\\((${escapeRegExp(opts.prefix)}-[\\w-]+)`, 'g'))) {
        if (!known.has(prop)) {
            problems.push(
                `${opts.cssName} reads ${prop}, which ${opts.config} does not define. ` +
                    'Add it under tokens:, or use a property of the theme\'s own name.',
            )
        }
    }
    return problems
}

/**
 * Case: every local custom property that reads a token is applied
 * somewhere in the stylesheet (`ignoreLocals` prefixes excepted: a
 * plugin's `--nera-*` property is applied by the plugin's own CSS).
 */
function appliesEveryLocal(opts) {
    const { text, problems } = readCss(opts)
    if (problems.length > 0) return problems
    for (const [, local, token] of text.matchAll(
        new RegExp(`(--[\\w-]+):\\s*var\\((${escapeRegExp(opts.prefix)}-[\\w-]+)`, 'g'),
    )) {
        if (opts.ignoreLocals.some((p) => local.startsWith(p))) continue
        if (!text.includes(`var(${local})`)) {
            problems.push(
                `${opts.cssName}: ${local} reads ${token} but nothing applies var(${local}). Use it, or drop it.`,
            )
        }
    }
    return problems
}

/**
 * The cases `tokensSuite` registers, each a name and a `check()` that
 * returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `tokensSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function tokensCases(options) {
    const opts = normalize(options)
    const cases = [
        { name: `reads its defaults from ${opts.config}`, check: () => readsDefaults(opts) },
        { name: 'emits every default token in one :root rule on every page', check: () => emitsDefaults(opts) },
        {
            name: `emits the site's ${opts.override.group}.${opts.override.name} ` +
                'and keeps every other token at its default',
            check: () => emitsOverride(opts),
        },
    ]
    if (opts.injected) cases.push({ name: 'does not emit a value containing }', check: () => dropsInjected(opts) })
    if (opts.css !== null) {
        cases.push(
            {
                name: `${opts.cssName} reads every token as var(${opts.prefix}-…, <the same default>)`,
                check: () => readsEveryToken(opts),
            },
            {
                name: `${opts.cssName} applies every local property that reads a token`,
                check: () => appliesEveryLocal(opts),
            },
        )
    }
    return cases
}

/**
 * Register the "Tokens" cases of a theme (§S7, §S2.5) in a
 * `describe('Tokens')`, one `it` each, on builds made by
 * `buildVariants`/`themeGlobalSetup`. The defaults are read from the
 * theme's `config/theme.yaml` (core's YAML parser).
 *
 * Cases: reads its defaults from the config (the overridden token among
 * them, with another default; the injected one not); emits every default
 * in one `:root` rule on every page of `defaults`; emits the override and
 * every other default on every page of `overrides`; with `injected`, does
 * not emit a value containing `}`; unless `css: null`, the stylesheet reads
 * every token as `var(<prop>, <its default>)` and no unknown one, and
 * applies every local property that reads a token.
 *
 * @param {object} options
 * @param {string} options.root absolute root of the theme repo
 * @param {string} options.defaults public/ dir of the fixture as committed (`builds.default.public`)
 * @param {string} options.overrides public/ dir of the variant that overrides tokens (`builds.overrides.public`)
 * @param {string} options.prefix the tokens' custom-property prefix, e.g. `'--theme'` (`<prefix>-<group>-<name>`)
 * @param {{ token: string, value: string }} options.override the token the variant changes, e.g. `{ token: 'color.accent', value: '#006400' }`
 * @param {{ token: string, value: string }} [options.injected] a site token whose value holds `}`, which must not be emitted
 * @param {string} [options.config] the theme's config relative to root, default `'config/theme.yaml'`
 * @param {string | null} [options.css] the theme's stylesheet relative to root, default `'assets/css/theme.css'`; `null` skips its two cases
 * @param {string[]} [options.ignoreLocals] local property prefixes the "applies" case skips, default `['--nera-']`
 */
export function tokensSuite(options) {
    registerCases('Tokens', tokensCases(options))
}
