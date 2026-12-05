// §S7 "Per-file override" of a theme: the fixture's own copy of a footer
// partial prints a marker inside the theme's footer on every page, and a
// build without it falls back to the theme's partial. Modelled on the five
// themes' `test/override.test.js`.
import { elementByClass } from '../html.js'
import { checkClassOption, checkPublicOption, classIndex, isClassName, readPages, registerCases } from './suite.js'

const isClassList = (value) => Array.isArray(value) && value.every(isClassName)

function normalize({
    overridden,
    fallback,
    marker,
    footerClass = 'site-footer',
    before = [],
    after = ['site-footer__legal', 'site-footer__copy'],
    minPages = 1,
} = {}) {
    checkPublicOption('overrideSuite({ overridden })', overridden, 'builds.default.public')
    if (fallback !== undefined) checkPublicOption('overrideSuite({ fallback })', fallback, 'builds.noplugins.public')
    if (typeof marker !== 'string' || marker.trim() === '') {
        throw new TypeError(
            'overrideSuite({ marker }) expects the exact text the fixture\'s override prints, ' +
                `e.g. '<!-- fixture: footer-extra override-->', got ${JSON.stringify(marker)}.`,
        )
    }
    checkClassOption('overrideSuite({ footerClass })', footerClass)
    if (!isClassList(before)) {
        throw new TypeError(
            'overrideSuite({ before }) expects class names rendered before the marker inside the footer, ' +
                `e.g. ['address'], got ${JSON.stringify(before)}.`,
        )
    }
    if (!isClassList(after)) {
        throw new TypeError(
            'overrideSuite({ after }) expects class names rendered after the marker inside the footer, ' +
                `e.g. ['site-footer__legal', 'site-footer__copy'], got ${JSON.stringify(after)}.`,
        )
    }
    if (!Number.isInteger(minPages) || minPages < 1) {
        throw new TypeError(
            'overrideSuite({ minPages }) expects the least number of pages the build renders (an integer >= 1), ' +
                `got ${JSON.stringify(minPages)}.`,
        )
    }
    return { overridden, fallback, marker, footerClass, before, after, minPages }
}

/**
 * Case: every page of the overridden build holds the marker once, inside
 * `footer.<footerClass>`, after each `before` class and before each `after`
 * class, so the theme's footer still renders around it.
 */
function rendersOverride({ overridden, marker, footerClass, before, after, minPages }) {
    const { built, problems } = readPages(overridden, 'the build with the override')
    if (problems.length > 0) return problems
    if (built.length < minPages) {
        problems.push(
            `${overridden} holds ${built.length} pages, expected at least ${minPages}. ` +
                'A page lost its layout or the build stopped early; compare build.stdout with the fixture\'s pages.',
        )
    }
    for (const { file, html } of built) {
        const footer = elementByClass(html, 'footer', footerClass)
        if (footer === undefined) {
            problems.push(
                `${file}: no <footer class="${footerClass}">. ` +
                    'The theme\'s layout must render the footer the override goes into.',
            )
            continue
        }
        const at = footer.indexOf(marker)
        if (at === -1) {
            problems.push(
                `${file}: footer.${footerClass} does not contain the marker ${marker}. ` +
                    'Include the overridable partial inside the footer, so the site\'s copy replaces the theme\'s file per file.',
            )
            continue
        }
        const count = html.split(marker).length - 1
        if (count !== 1) {
            problems.push(
                `${file}: the marker ${marker} appears ${count} times, expected once. ` +
                    'Include the overridable partial exactly once.',
            )
        }
        for (const name of before) {
            const index = classIndex(footer, name)
            if (index === -1 || index > at) problems.push(`${file}: .${name} ${index === -1 ? 'is missing from' : 'comes after the marker in'} footer.${footerClass}; it must render before the override.`)
        }
        for (const name of after) {
            const index = classIndex(footer, name)
            if (index === -1 || index < at) problems.push(`${file}: .${name} ${index === -1 ? 'is missing from' : 'comes before the marker in'} footer.${footerClass}; it must render after the override.`)
        }
    }
    return problems
}

/**
 * Case: without the site's copy no page holds the marker, and the theme's
 * footer still renders with each `after` class.
 */
function fallsBack({ fallback, marker, footerClass, after }) {
    const { built, problems } = readPages(fallback, 'the build without the override')
    for (const { file, html } of built) {
        if (html.includes(marker)) {
            problems.push(
                `${file}: holds the marker ${marker} in the build without the override. ` +
                    'The theme\'s own partial must not print it; the fallback build must not keep the site\'s copy.',
            )
        }
        const footer = elementByClass(html, 'footer', footerClass)
        if (footer === undefined) {
            problems.push(
                `${file}: no <footer class="${footerClass}"> without the override. ` +
                    'The theme\'s partial must be a working default.',
            )
            continue
        }
        for (const name of after) {
            if (classIndex(footer, name) === -1) {
                problems.push(
                    `${file}: .${name} is missing from footer.${footerClass} without the override. ` +
                        'The theme\'s footer must render it on its own.',
                )
            }
        }
    }
    return problems
}

/**
 * The cases `overrideSuite` registers, each a name and a `check()` that
 * returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `overrideSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function overrideCases(options) {
    const opts = normalize(options)
    const cases = [{
        name: `renders the site's override inside footer.${opts.footerClass} on every page`,
        check: () => rendersOverride(opts),
    }]
    if (opts.fallback !== undefined) cases.push({ name: 'falls back to the theme\'s own partial without the override', check: () => fallsBack(opts) })
    return cases
}

/**
 * Register the "Per-file override" cases of a theme (§S7) in a
 * `describe('Per-file override')`, one `it` each, on builds made by
 * `buildVariants`/`themeGlobalSetup`.
 *
 * Cases: renders the site's override inside the footer on every page (once,
 * after each `before` class, before each `after` class, at least `minPages`
 * pages); with `fallback`, falls back to the theme's own partial (no marker,
 * the footer with each `after` class).
 *
 * @param {object} options
 * @param {string} options.overridden public/ dir of the build whose fixture overrides the partial (`builds.default.public`)
 * @param {string} [options.fallback] public/ dir of a build without the override (`builds.noplugins.public`)
 * @param {string} options.marker the exact text the fixture's override prints
 * @param {string} [options.footerClass] the footer's class, default `'site-footer'`
 * @param {string[]} [options.before] classes inside the footer that render before the override, default `[]`
 * @param {string[]} [options.after] classes inside the footer that render after it, default `['site-footer__legal', 'site-footer__copy']`
 * @param {number} [options.minPages] the least number of pages the overridden build renders, default 1
 */
export function overrideSuite(options) {
    registerCases('Per-file override', overrideCases(options))
}
