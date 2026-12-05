// §S7 "Contract present" of a theme, read from its sources: every view,
// seam, page type and block, the helpers and nothing else at the top level,
// no views/vendor/, every key, token and default of config/theme.yaml, every
// public class and t() key in views/, and nothing the theme withdrew or
// must not read. Modelled on the five themes' `test/contract.test.js`; what
// a theme renders with Pug (business's shell and page types) stays its own.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { listFiles } from '../files.js'
import { loadYaml } from '../yaml.js'
import { checkClassList, checkRootOption, classInSource, classSelector, escapeRegExp, isPlainObject, isRelative, readText, registerCases } from './suite.js'

const SUITE = 'contractSuite'
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/
const PUG_VIEW = (value) => isRelative(value) && value.endsWith('.pug')

// A `- const` line, or a declaration at the first indent of a `-` block.
const TOP_LEVEL = /^(?:- *| {4})(?:const|let|var|function) +([A-Za-z_$][\w$]*)/gm
// The lines that may mention `content` without parsing it: the page loop's
// destructuring, the skip link's string and a `content=` attribute.
const CONTENT_MENTION = /\{ content, meta \}|'Skip to content'|\bcontent=/
// What a theme does with `content`: output it, or test it for being empty.
const CONTENT_USE = /^(!= content|if String\(content \|\| ''\)\.trim\(\))$/

const json = (value) => JSON.stringify(value, (_key, v) => (v instanceof RegExp ? String(v) : v))

function list(option, value, { check, example, required = true }) {
    if (value === undefined && !required) return []
    if (!Array.isArray(value) || (required && value.length === 0) || !value.every(check)) {
        throw new TypeError(`${SUITE}({ ${option} }) expects ${required ? 'a non-empty' : 'an'} array such as ${example}, got ${json(value)}.`)
    }
    return value
}

const viewList = (option, value, required = true) => list(option, value, { check: PUG_VIEW, example: '[\'partials/header.pug\'], paths relative to views/', required })
const nameList = (option, value, example, required = true) => list(option, value, { check: (v) => typeof v === 'string' && IDENTIFIER.test(v), example, required })
const textList = (option, value, example, required = true) => list(option, value, { check: (v) => typeof v === 'string' && v !== '', example, required })

function checkTokens(tokens) {
    if (
        !isPlainObject(tokens) ||
        Object.keys(tokens).length === 0 ||
        !Object.values(tokens).every((names) =>
            Array.isArray(names) && names.length > 0 && names.every((n) => typeof n === 'string' && n !== ''))
    ) {
        throw new TypeError(
            `${SUITE}({ tokens }) expects the token names per group, ` +
                `e.g. { color: ['bg', 'text'], size: ['base'] }, got ${json(tokens)}.`,
        )
    }
    return tokens
}

function checkValues(values) {
    if (values === undefined) return {}
    if (!isPlainObject(values) || !Object.keys(values).every((key) => /^[\w-]+(\.[\w-]+)*$/.test(key))) {
        throw new TypeError(
            `${SUITE}({ values }) expects config defaults by dotted key, each a value or a RegExp, ` +
                `e.g. { label: 'Stack', 'tokens.font.body': /^'Inter', / }, got ${json(values)}.`,
        )
    }
    return values
}

function checkComputed(computed) {
    if (computed === undefined) return {}
    const isEvidence = (v) => v instanceof RegExp || (typeof v === 'string' && v !== '')
    if (
        !isPlainObject(computed) ||
        !Object.entries(computed).every(([name, evidence]) =>
            /^[\w-]+$/.test(name) &&
            (isEvidence(evidence) || (Array.isArray(evidence) && evidence.length > 0 && evidence.every(isEvidence))))
    ) {
        throw new TypeError(
            `${SUITE}({ computedClasses }) expects the source that builds each class, ` +
                'a string or RegExp (or a list of them) found in views/, ' +
                `e.g. { 'post-card__cover--red': ['post-card__cover--\${', '\\'red\\''] }, got ${json(computed)}.`,
        )
    }
    return Object.fromEntries(Object.entries(computed).map(([name, evidence]) => [name, [evidence].flat()]))
}

function normalize({
    root,
    views,
    seams,
    filledSeams = [],
    withdrawnSeams,
    pageTypes,
    layout = 'layouts/layout.pug',
    blocks,
    helpers,
    helpersFile = 'partials/helpers.pug',
    globals,
    keys,
    tokens,
    values,
    tKeys,
    classes,
    computedClasses,
    absentClasses,
    pluginData,
    contentOutputOnly = false,
    config = 'config/theme.yaml',
    css = 'assets/css/theme.css',
} = {}) {
    checkRootOption(SUITE, root)
    const opts = {
        root,
        viewsDir: path.join(root, 'views'),
        views: viewList('views', views),
        seams: viewList('seams', seams),
        filledSeams: viewList('filledSeams', filledSeams, false),
        withdrawnSeams: viewList('withdrawnSeams', withdrawnSeams, false),
        pageTypes: viewList('pageTypes', pageTypes),
        blocks: nameList('blocks', blocks, '[\'head\', \'main\']'),
        helpers: nameList('helpers', helpers, '[\'pageLang\', \'hrefFor\']'),
        globals: nameList('globals', globals, '[\'themeStack\']', false),
        keys: textList('keys', keys, '[\'label\', \'tokens\']'),
        tokens: checkTokens(tokens),
        values: checkValues(values),
        tKeys: textList('tKeys', tKeys, '[\'Skip to content\']'),
        classes,
        computedClasses: checkComputed(computedClasses),
        absentClasses: absentClasses ?? [],
        pluginData: nameList('pluginData', pluginData, '[\'tagLinks\', \'nav\']', false),
        contentOutputOnly,
        layout,
        helpersFile,
        config,
        configFile: path.join(root, config),
        cssName: css,
        css: path.join(root, css),
    }
    checkClassList(`${SUITE}({ classes })`, classes, false)
    checkClassList(`${SUITE}({ absentClasses })`, opts.absentClasses)
    for (const [option, value] of [['layout', layout], ['helpersFile', helpersFile]]) {
        if (!PUG_VIEW(value)) throw new TypeError(`${SUITE}({ ${option} }) expects a .pug file relative to views/, e.g. '${option === 'layout' ? 'layouts/layout.pug' : 'partials/helpers.pug'}', got ${json(value)}.`)
    }
    for (const [option, value] of [['config', config], ['css', css]]) {
        if (!isRelative(value)) throw new TypeError(`${SUITE}({ ${option} }) expects a file relative to root, e.g. '${option === 'config' ? 'config/theme.yaml' : 'assets/css/theme.css'}', got ${json(value)}.`)
    }
    if (typeof contentOutputOnly !== 'boolean') throw new TypeError(`${SUITE}({ contentOutputOnly }) expects true or false, got ${json(contentOutputOnly)}.`)
    const stray = filledSeams.filter((seam) => !opts.seams.includes(seam))
    if (stray.length > 0) throw new TypeError(`${SUITE}({ filledSeams }) lists ${stray.join(', ')}, which { seams } does not. A filled seam is one of the seams.`)
    const strayComputed = Object.keys(opts.computedClasses).filter((name) => !classes.includes(name))
    if (strayComputed.length > 0) throw new TypeError(`${SUITE}({ computedClasses }) lists ${strayComputed.join(', ')}, which { classes } does not. A computed class is one of the public classes.`)
    return opts
}

const exists = (opts, view) => fs.existsSync(path.join(opts.viewsDir, view))
const read = (opts, view) =>
    readText(path.join(opts.viewsDir, view), `Ship it in views/, or drop it from the ${SUITE} options.`)

// Every .pug source below views/, joined, with or without its comment lines.
function allViews(opts) {
    if (!fs.existsSync(opts.viewsDir)) return ''
    return listFiles(opts.viewsDir, ['.pug']).map((file) => fs.readFileSync(path.join(opts.viewsDir, file), 'utf-8')).join('\n')
}
const withoutComments = (source) => source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')

const missing = (opts, list) => list.filter((view) => !exists(opts, view))
    .map((view) => `views/${view} does not exist. Ship it, or drop it from the ${SUITE} options.`)

/**
 * Case: every view and partial exists.
 */
const shipsViews = (opts) => missing(opts, opts.views)

/**
 * Case: every seam exists and holds only `//-` comments (a filled seam
 * only exists), and no withdrawn seam exists.
 */
function shipsSeams(opts) {
    const problems = missing(opts, opts.seams)
    for (const seam of opts.seams.filter((s) => !opts.filledSeams.includes(s) && exists(opts, s))) {
        const code = read(opts, seam).text.split('\n').filter((line) => line.trim() && !line.trim().startsWith('//-'))
        if (code.length > 0) {
            problems.push(
                `views/${seam} holds markup (${JSON.stringify(code[0].trim())}). ` +
                    'A seam ships empty, with //- comments only; list it under { filledSeams } if its default is contract.',
            )
        }
    }
    for (const seam of opts.withdrawnSeams.filter((s) => exists(opts, s))) {
        problems.push(`views/${seam} exists, but the seam was withdrawn. Remove it.`)
    }
    return problems
}

/**
 * Case: every page type extends the layout and fills `block main`.
 */
function shipsPageTypes(opts) {
    const problems = missing(opts, opts.pageTypes)
    for (const type of opts.pageTypes.filter((t) => exists(opts, t))) {
        const source = read(opts, type).text
        const relative = path.posix.relative(path.posix.dirname(type), opts.layout)
        if (!new RegExp(`^extends (${escapeRegExp(relative)}|/${escapeRegExp(opts.layout)})$`, 'm').test(source)) {
            problems.push(`views/${type} does not extend the layout. Start it with: extends ${relative}`)
        }
        if (!/^block main$/m.test(source)) {
            problems.push(`views/${type} does not fill block main. Put the page's markup under: block main`)
        }
    }
    return problems
}

/**
 * Case: the layout defines every block.
 */
function definesBlocks(opts) {
    const { text, problems } = read(opts, opts.layout)
    if (problems.length > 0) return problems
    return opts.blocks.filter((block) => !new RegExp(`^\\s*block ${block}$`, 'm').test(text))
        .map((block) => `views/${opts.layout} does not define block ${block}. Add a line: block ${block}`)
}

/**
 * Case: the helpers file defines every helper, and no view declares
 * another top-level name than the helpers and `globals`.
 */
function definesHelpers(opts) {
    const { text, problems } = read(opts, opts.helpersFile)
    for (const helper of opts.helpers) {
        if (problems.length === 0 && !new RegExp(`function ${helper}\\(`).test(text)) {
            problems.push(`views/${opts.helpersFile} does not define function ${helper}(…). Define it there.`)
        }
    }
    const allowed = new Set([...opts.helpers, ...opts.globals])
    const declared = [...new Set([...allViews(opts).matchAll(TOP_LEVEL)].map((match) => match[1]))].sort()
    for (const name of declared.filter((n) => !allowed.has(n))) {
        problems.push(`views/ declares the top-level name ${name}, which is neither a helper nor one of { globals } (${[...opts.globals].join(', ') || 'none'}). Scope it inside the theme's global object, or list it.`)
    }
    return problems
}

/**
 * Case: views/vendor/ does not exist; a theme publishes no plugin views.
 */
const shipsNoVendor = (opts) => (fs.existsSync(path.join(opts.viewsDir, 'vendor')) ? ['views/vendor/ exists. A theme ships no plugin views; style the plugins\' own markup through its classes instead.'] : [])

function readConfig(opts) {
    if (!fs.existsSync(opts.configFile)) {
        return {
            config: undefined,
            problems: [
                `${opts.configFile} does not exist. ` +
                    `Pass the theme's config file as { config }, relative to ${opts.root}.`,
            ],
        }
    }
    const config = loadYaml(opts.configFile)
    return isPlainObject(config)
        ? { config, problems: [] }
        : {
            config: undefined,
            problems: [`${opts.config} is not a mapping. Declare the theme's keys and tokens in it.`],
        }
}

/**
 * Case: config/theme.yaml declares every key, and per token group exactly
 * the listed names, each a non-empty string or number without `<>{};`.
 */
function declaresKeys(opts) {
    const { config, problems } = readConfig(opts)
    if (!config) return problems
    for (const key of opts.keys.filter((k) => !Object.hasOwn(config, k))) {
        problems.push(`${opts.config} has no key ${key}. Declare it with its default.`)
    }
    for (const [group, names] of Object.entries(opts.tokens)) {
        const declared = isPlainObject(config.tokens?.[group]) ? config.tokens[group] : undefined
        if (!declared) {
            problems.push(`${opts.config} has no token group tokens.${group}. Declare ${names.join(', ')} under it.`)
            continue
        }
        for (const name of names.filter((n) => !Object.hasOwn(declared, n))) {
            problems.push(`${opts.config} has no token tokens.${group}.${name}. Declare it with its default.`)
        }
        for (const name of Object.keys(declared).filter((n) => !names.includes(n))) {
            problems.push(
                `${opts.config} declares tokens.${group}.${name}, which the contract does not list. ` +
                    'Remove it, or add it to { tokens }.',
            )
        }
        for (const name of names.filter((n) => Object.hasOwn(declared, n))) {
            const value = declared[name]
            if (!['string', 'number'].includes(typeof value) || String(value) === '' || /[<>{};]/.test(String(value))) {
                problems.push(
                    `${opts.config}: tokens.${group}.${name} is ${JSON.stringify(value)}. ` +
                        'A token\'s default is a non-empty string or number without < > { } ;.',
                )
            }
        }
    }
    return problems
}

const valueAt = (config, key) => key.split('.').reduce((value, part) => (isPlainObject(value) && Object.hasOwn(value, part) ? value[part] : undefined), config)

/**
 * Case: each `values` key of config/theme.yaml equals its value, or
 * matches its RegExp.
 */
function holdsValues(opts) {
    const { config, problems } = readConfig(opts)
    if (!config) return problems
    for (const [key, expected] of Object.entries(opts.values)) {
        const actual = valueAt(config, key)
        const ok = expected instanceof RegExp
            ? actual !== undefined && expected.test(String(actual))
            : isDeepStrictEqual(actual, expected)
        if (!ok) {
            problems.push(
                `${opts.config}: ${key} is ${JSON.stringify(actual)}, ` +
                    'expected ' +
                    `${expected instanceof RegExp ? `a value matching ${expected}` : JSON.stringify(expected)}. ` +
                    'Restore the theme\'s default.',
            )
        }
    }
    return problems
}

/**
 * Case: every public class is written in views/ (`.name` or quoted), a
 * computed one by every piece of source that builds it.
 */
function usesClasses(opts) {
    const source = allViews(opts)
    const problems = []
    for (const name of opts.classes) {
        const evidence = opts.computedClasses[name]
        if (evidence) {
            for (const piece of evidence.filter((p) => !(p instanceof RegExp ? p.test(source) : source.includes(p)))) {
                problems.push(
                    `views/ lacks ${piece instanceof RegExp ? piece : JSON.stringify(piece)}, ` +
                        `the source that builds the computed class ${name}. Restore it, or update { computedClasses }.`,
                )
            }
        } else if (!classInSource(name).test(source)) {
            problems.push(
                `views/ never uses the public class ${name}. ` +
                    `Render it (.${name} or '${name}'), or drop it from { classes } with a major release.`,
            )
        }
    }
    return problems
}

/**
 * Case: no absent class is written in views/ (comment lines aside) or
 * selected in the stylesheet.
 */
function usesNoAbsentClass(opts) {
    const code = withoutComments(allViews(opts))
    const { text: css, problems } = readText(
        opts.css,
        `Pass the theme's stylesheet as { css } relative to ${opts.root}.`,
    )
    for (const name of opts.absentClasses) {
        if (classInSource(name).test(code)) {
            problems.push(`views/ renders ${name}, a class the theme leaves out. Remove it from the markup.`)
        }
        if (classSelector(name).test(css)) {
            problems.push(`${opts.cssName} styles .${name}, a class the theme leaves out. Remove the rule.`)
        }
    }
    return problems
}

/**
 * Case: no view reads `meta.<name>`, `app.<name>`, `item.meta.<name>` or
 * `page.meta.<name>` for a plugin's data (comment lines aside).
 */
function readsNoPluginData(opts) {
    const code = withoutComments(allViews(opts))
    return opts.pluginData.filter((name) => new RegExp(`(meta|app|item\\.meta|page\\.meta)\\.${name}\\b`).test(code))
        .map((name) =>
            `views/ reads ${name}, a plugin's data. ` +
            'A theme renders plugin output through its seams only; read nothing a plugin writes.')
}

/**
 * Case: `content` is only output (`!= content`) or tested for being empty,
 * never parsed (comment lines aside).
 */
function outputsContentOnly(opts) {
    const lines = withoutComments(allViews(opts)).split('\n').filter((line) => /\bcontent\b/.test(line) && !CONTENT_MENTION.test(line))
    if (lines.length === 0) return ['views/ never outputs content. The layout or a page type must render it with: != content']
    return lines.filter((line) => !CONTENT_USE.test(line.trim()))
        .map((line) =>
            `views/ uses content in ${JSON.stringify(line.trim())}. ` +
            'Only output it (!= content) or test it (if String(content || \'\').trim()); never parse it.')
}

/**
 * Case: every UI string key is passed through `t('<key>')` in views/.
 */
function translatesKeys(opts) {
    const source = allViews(opts)
    return opts.tKeys.filter((key) => !source.includes(`t('${key}')`))
        .map((key) => `views/ never calls t('${key}'). Pass the UI string through t() with exactly this key.`)
}

/**
 * The cases `contractSuite` registers, each a name and a `check()` that
 * returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `contractSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function contractCases(options) {
    const opts = normalize(options)
    const cases = [
        { name: 'ships every view and partial', check: () => shipsViews(opts) },
        { name: `ships every seam empty${opts.withdrawnSeams.length > 0 ? ', and no withdrawn seam' : ''}`, check: () => shipsSeams(opts) },
        { name: 'ships every page type, each extending the layout and filling block main', check: () => shipsPageTypes(opts) },
        { name: `defines every block in views/${opts.layout}`, check: () => definesBlocks(opts) },
        { name: `defines the helpers and no other top-level name than ${opts.globals.length > 0 ? opts.globals.join(', ') : 'them'}`, check: () => definesHelpers(opts) },
        { name: 'ships no views/vendor/', check: () => shipsNoVendor(opts) },
        { name: `declares every key and token in ${opts.config}`, check: () => declaresKeys(opts) },
    ]
    if (Object.keys(opts.values).length > 0) {
        cases.push({ name: `keeps the defaults of ${opts.config}`, check: () => holdsValues(opts) })
    }
    cases.push({ name: 'uses every public class in views/', check: () => usesClasses(opts) })
    if (opts.absentClasses.length > 0) {
        cases.push({
            name: `uses no class it leaves out, in views/ or ${opts.cssName}`,
            check: () => usesNoAbsentClass(opts),
        })
    }
    if (opts.pluginData.length > 0) cases.push({ name: 'reads no plugin data', check: () => readsNoPluginData(opts) })
    if (opts.contentOutputOnly) cases.push({ name: 'outputs content without parsing it', check: () => outputsContentOnly(opts) })
    cases.push({ name: 'passes every UI string through t()', check: () => translatesKeys(opts) })
    return cases
}

/**
 * Register the "Contract present" cases of a theme (§S7) in a
 * `describe('Contract present')`, one `it` each, read from the theme's
 * sources: `views/`, `config/theme.yaml` (core's YAML parser) and the
 * stylesheet. Every list is the theme's own contract; nothing is a default
 * but the file locations.
 *
 * Cases: ships every view; ships every seam with `//-` comments only
 * (`filledSeams` only exist) and no `withdrawnSeams`; every page type
 * extends the layout and fills `block main`; the layout defines every
 * block; the helpers file defines every helper and views/ declares no
 * other top-level name than the helpers and `globals`; no views/vendor/;
 * the config declares every key and exactly the listed tokens per group
 * (non-empty scalars without `<>{};`); with `values`, the config keeps
 * those defaults; every public class is written in views/ (a computed one
 * by its source); with `absentClasses`, none of them is rendered or
 * styled; with `pluginData`, no view reads that plugin data; with
 * `contentOutputOnly`, `content` is only output or tested; every `tKeys`
 * key goes through `t()`.
 *
 * @param {object} options
 * @param {string} options.root absolute root of the theme repo
 * @param {string[]} options.views views and partials that must exist, relative to views/
 * @param {string[]} options.seams seams that must exist, each with `//-` comments only
 * @param {string[]} [options.filledSeams] seams of `seams` whose default markup is contract (Stack's tag-overview)
 * @param {string[]} [options.withdrawnSeams] seams that must not exist
 * @param {string[]} options.pageTypes page types relative to views/, e.g. `'pages/home.pug'`
 * @param {string[]} options.blocks blocks the layout defines, e.g. `['head', 'header', 'main', 'footer', 'scripts']`
 * @param {string[]} options.helpers functions the helpers file defines
 * @param {string[]} [options.globals] other top-level names views/ may declare, e.g. `['themeStack']`
 * @param {string[]} options.keys top-level keys of the config
 * @param {Record<string, string[]>} options.tokens the token names per group, exactly
 * @param {Record<string, unknown>} [options.values] defaults by dotted key (`'tokens.color'`), each deep-equal to its value or matching its RegExp
 * @param {string[]} options.tKeys UI string keys passed through `t()`
 * @param {string[]} options.classes public classes written in views/
 * @param {Record<string, string | RegExp | (string | RegExp)[]>} [options.computedClasses] classes of `classes` built at render time, by the source in views/ that builds them
 * @param {string[]} [options.absentClasses] classes neither rendered in views/ (comment lines aside) nor styled
 * @param {string[]} [options.pluginData] plugin data names no view reads as `meta.`/`app.`/`item.meta.`/`page.meta.<name>`
 * @param {boolean} [options.contentOutputOnly] whether `content` may only be output or tested, default false
 * @param {string} [options.layout] the layout, default `'layouts/layout.pug'`
 * @param {string} [options.helpersFile] the helpers, default `'partials/helpers.pug'`
 * @param {string} [options.config] the config relative to root, default `'config/theme.yaml'`
 * @param {string} [options.css] the stylesheet relative to root, default `'assets/css/theme.css'`
 */
export function contractSuite(options) {
    registerCases('Contract present', contractCases(options))
}
