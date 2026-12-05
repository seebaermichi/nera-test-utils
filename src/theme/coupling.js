// §S7 "No unlisted plugin coupling" of a theme: every class selector in its
// stylesheet is a public class or a plugin class it lists, a plugin's block
// is styled only under the theme element that holds it, and the plugin
// classes that must stay unstyled are never reached. Modelled on the five
// themes' `test/coupling.test.js`.
import path from 'node:path'
import { checkClassList, checkRootOption, classSelector, escapeRegExp, isClassName, isPlainObject, isRelative, readText, registerCases } from './suite.js'

const SUITE = 'couplingSuite'

// The stylesheet without comments, as the rule preludes (the text before
// each `{`, at-rules left out) and their single selectors.
function readSelectors(opts) {
    const { text, problems } = readText(opts.css, `Pass the theme's stylesheet as { css } relative to ${opts.root}.`)
    const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
    const preludes = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((p) => !p.startsWith('@'))
    return { css, preludes, selectors: preludes.flatMap((p) => p.split(',').map((s) => s.trim())), problems }
}

// The plugin classes a theme lists, flat: `plugins` is the `{ range,
// classes }` map `pluginClassesSuite` takes too, or a plain array.
const pluginClassNames = (plugins) =>
    (Array.isArray(plugins) ? plugins : Object.values(plugins).flatMap((p) => p.classes))

function normalize({
    root,
    classes,
    plugins = [],
    minClasses = 1,
    scopes = {},
    unstyled = [],
    css = 'assets/css/theme.css',
} = {}) {
    checkRootOption(SUITE, root)
    checkClassList(`${SUITE}({ classes })`, classes, false)
    if (
        !Array.isArray(plugins) &&
        !(isPlainObject(plugins) && Object.values(plugins).every((p) => isPlainObject(p) && Array.isArray(p.classes)))
    ) {
        throw new TypeError(
            `${SUITE}({ plugins }) expects the plugin classes the theme styles, ` +
                'as { \'<package>\': { range, classes } } (the map pluginClassesSuite takes) ' +
                `or an array of class names, got ${JSON.stringify(plugins)}.`,
        )
    }
    checkClassList(`${SUITE}({ plugins })`, pluginClassNames(plugins))
    if (!Number.isInteger(minClasses) || minClasses < 1) {
        throw new TypeError(
            `${SUITE}({ minClasses }) expects a positive integer, the fewest classes the stylesheet selects, ` +
                `got ${JSON.stringify(minClasses)}.`,
        )
    }
    if (
        !isPlainObject(scopes) ||
        !Object.entries(scopes).every(([block, under]) =>
            isClassName(block) && typeof under === 'string' && /^\.[\w-]+$/.test(under))
    ) {
        throw new TypeError(
            `${SUITE}({ scopes }) expects plugin blocks and the theme class they are styled under, ` +
                'e.g. { nav: \'.site-header__nav\', \'social-media-links\': \'.site-footer\' }, ' +
                `got ${JSON.stringify(scopes)}.`,
        )
    }
    checkClassList(`${SUITE}({ unstyled })`, unstyled)
    const bare = unstyled.filter((name) => !name.includes('__'))
    if (bare.length > 0) {
        throw new TypeError(
            `${SUITE}({ unstyled }) expects BEM elements such as 'contact-form__decoy', ` +
                `got ${bare.join(', ')}: the suite guards their block.`,
        )
    }
    if (!isRelative(css)) {
        throw new TypeError(
            `${SUITE}({ css }) expects the theme's stylesheet relative to root, e.g. 'assets/css/theme.css', ` +
                `got ${JSON.stringify(css)}.`,
        )
    }
    return {
        root,
        classes,
        plugins: pluginClassNames(plugins),
        minClasses,
        scopes,
        unstyled,
        cssName: css,
        css: path.join(root, css),
    }
}

/**
 * Case: the stylesheet selects at least `minClasses` classes, each a
 * public class or a listed plugin class.
 */
function usesListedClasses(opts) {
    const { preludes, problems } = readSelectors(opts)
    if (problems.length > 0) return problems
    const allowed = new Set([...opts.classes, ...opts.plugins])
    const found = [...new Set(preludes.flatMap((p) => [...p.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1])))].sort()
    if (found.length < opts.minClasses) {
        problems.push(
            `${opts.cssName} selects ${found.length} classes, fewer than { minClasses: ${opts.minClasses} }. ` +
                'Check that the stylesheet is the theme\'s, or lower the floor.',
        )
    }
    for (const name of found.filter((n) => !allowed.has(n))) {
        problems.push(
            `${opts.cssName} styles .${name}, which is neither a public class nor a listed plugin class. ` +
                'Use a public class, or list the plugin class with its package.',
        )
    }
    return problems
}

/**
 * Case: every selector holding a class of a scoped plugin block (`.block`,
 * `.block--…`, `.block__…`) starts with its theme class.
 */
function scopesPluginBlocks(opts) {
    const { selectors, problems } = readSelectors(opts)
    if (problems.length > 0) return problems
    for (const [block, under] of Object.entries(opts.scopes)) {
        const ofBlock = new RegExp(`\\.${escapeRegExp(block)}(?![\\w-])|\\.${escapeRegExp(block)}(--|__)`)
        for (const selector of selectors.filter((s) => ofBlock.test(s) && !s.startsWith(`${under} `))) {
            problems.push(
                `${opts.cssName}: "${selector}" styles the plugin block ${block} outside ${under}. ` +
                    `Start the selector with "${under} ", where the theme places the plugin's markup.`,
            )
        }
    }
    return problems
}

/**
 * Case: no unstyled class is in the stylesheet, and no rule below its
 * block reaches an element through a classless subject.
 */
function leavesUnstyled(opts) {
    const { css, selectors, problems } = readSelectors(opts)
    if (problems.length > 0) return problems
    for (const name of opts.unstyled.filter((n) => css.includes(n))) {
        problems.push(`${opts.cssName} names ${name}, which must stay unstyled (the plugin hides it). Remove the rule.`)
    }
    for (const block of [...new Set(opts.unstyled.map((name) => name.split('__')[0]))]) {
        const below = new RegExp(`${classSelector(block).source}\\s*[\\s>+~]`)
        for (const selector of selectors.filter((s) => below.test(s))) {
            const subject = selector.split(/\s*[\s>+~]\s*/).pop()
            if (!subject.startsWith(`.${block}__`)) {
                problems.push(`${opts.cssName}: "${selector}" reaches below .${block} with the subject "${subject}", which could style ${opts.unstyled.filter((n) => n.startsWith(`${block}__`)).join(' or ')}. Name the .${block}__… class the rule styles.`)
            }
        }
    }
    return problems
}

/**
 * The cases `couplingSuite` registers, each a name and a `check()` that
 * returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `couplingSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function couplingCases(options) {
    const opts = normalize(options)
    const cases = [{ name: 'uses only public classes and listed plugin classes', check: () => usesListedClasses(opts) }]
    const scoped = Object.entries(opts.scopes)
    if (scoped.length > 0) {
        cases.push({ name: `styles ${scoped.map(([block, under]) => `${block} only under ${under}`).join(' and ')}`, check: () => scopesPluginBlocks(opts) })
    }
    if (opts.unstyled.length > 0) cases.push({ name: `never styles ${opts.unstyled.join(' or ')}`, check: () => leavesUnstyled(opts) })
    return cases
}

/**
 * Register the "No unlisted plugin coupling" cases of a theme (§S7) in a
 * `describe('No unlisted plugin coupling')`, one `it` each, read from the
 * theme's stylesheet (comments and at-rule preludes aside).
 *
 * Cases: the stylesheet selects at least `minClasses` classes, each a
 * public class or a listed plugin class; with `scopes`, every selector of
 * a plugin block starts with its theme class; with `unstyled`, those
 * classes never appear and no rule below their block has a classless
 * subject.
 *
 * @param {object} options
 * @param {string} options.root absolute root of the theme repo
 * @param {string[]} options.classes the theme's public classes
 * @param {Record<string, { classes: string[] }> | string[]} [options.plugins] the plugin classes the theme styles: the `pluginClassesSuite` map, or a list
 * @param {number} [options.minClasses] the fewest classes the stylesheet selects, default 1
 * @param {Record<string, string>} [options.scopes] plugin block → the theme class it is styled under, e.g. `{ nav: '.site-header__nav' }`
 * @param {string[]} [options.unstyled] plugin elements that must stay unstyled, e.g. `['contact-form__decoy']`
 * @param {string} [options.css] the stylesheet relative to root, default `'assets/css/theme.css'`
 */
export function couplingSuite(options) {
    registerCases('No unlisted plugin coupling', couplingCases(options))
}
