// §S7 "Subdirectory deploy" of a theme: with `base_path` set, every
// root-absolute link, the theme's stylesheet and the theme's own links
// start with the base path, and the fonts the stylesheet names are written
// where it points. Modelled on the five themes' `test/subdirectory.test.js`.
import fs from 'node:fs'
import path from 'node:path'
import { attr, elementByClass, tags } from '../html.js'
import { checkClassOption, checkPublicOption, classAttr, escapeRegExp, isPlainObject, isRelative, readPages, registerCases } from './suite.js'

// URLs a base path never prefixes: other hosts, inline data, mail, phone, fragments.
const EXTERNAL = /^(https?:|\/\/|data:|mailto:|tel:|#)/
// The url(...) of a font file in a stylesheet.
const FONT_URL = /url\(\s*(['"]?)([^'")]+\.(?:woff2?|ttf|otf|eot)(?:[?#][^'")]*)?)\1\s*\)/g
// A brand link to the home page of the default or of a language.
const homePage = (basePath) =>
    new RegExp(`^${escapeRegExp(basePath)}/([a-z]{2,3}(-[A-Za-z0-9]+)?/)?index\\.html$`)

function normalize({
    publicDir,
    basePath,
    minUrls = 1,
    stylesheet = 'css/theme.css',
    brandClass = 'site-header__brand',
    groups = [],
    fonts,
} = {}) {
    checkPublicOption('subdirectorySuite({ publicDir })', publicDir, 'builds.sub.public')
    if (typeof basePath !== 'string' || !/^\/[\w.~-]+(\/[\w.~-]+)*$/.test(basePath)) {
        throw new TypeError(
            'subdirectorySuite({ basePath }) expects the base_path the variant sets, without a trailing slash, ' +
                `e.g. '/sub', got ${JSON.stringify(basePath)}.`,
        )
    }
    if (!Number.isInteger(minUrls) || minUrls < 1) {
        throw new TypeError(
            'subdirectorySuite({ minUrls }) expects the least number of local href/src values over all pages ' +
                `(an integer >= 1), got ${JSON.stringify(minUrls)}.`,
        )
    }
    if (!isRelative(stylesheet)) {
        throw new TypeError(
            'subdirectorySuite({ stylesheet }) expects the theme\'s stylesheet relative to public/, ' +
                `e.g. 'css/theme.css', got ${JSON.stringify(stylesheet)}.`,
        )
    }
    checkClassOption('subdirectorySuite({ brandClass })', brandClass)
    if (
        !Array.isArray(groups) ||
        !groups.every((group) => isPlainObject(group) && typeof group.tag === 'string' && /^[a-z][a-z0-9]*$/.test(group.tag))
    ) {
        throw new TypeError(
            'subdirectorySuite({ groups }) expects an array of { tag, className, links?, optional? }, ' +
                `e.g. [{ tag: 'nav', className: 'site-footer__legal', links: 2 }], got ${JSON.stringify(groups)}.`,
        )
    }
    for (const group of groups) {
        checkClassOption('subdirectorySuite({ groups[].className })', group.className)
        if (group.links !== undefined && !(Number.isInteger(group.links) && group.links >= 0)) {
            throw new TypeError(
                'subdirectorySuite({ groups[].links }) expects the exact number of links in ' +
                    `${group.tag}.${group.className}, got ${JSON.stringify(group.links)}.`,
            )
        }
    }
    if (fonts !== undefined) {
        if (
            !isPlainObject(fonts) ||
            !isRelative(fonts.dir) ||
            (fonts.count !== undefined && !(Number.isInteger(fonts.count) && fonts.count >= 1))
        ) {
            throw new TypeError(
                'subdirectorySuite({ fonts }) expects { dir, count? }: dir relative to public/ (e.g. \'fonts/<theme>\'), ' +
                    `count the number of font files the stylesheet names, got ${JSON.stringify(fonts)}.`,
            )
        }
    }
    return { publicDir, basePath, minUrls, stylesheet, brandClass, groups, fonts }
}

/**
 * Case: every href and src that is not external, and every srcset
 * candidate, starts with `<basePath>/`; there are at least `minUrls` of the
 * former.
 */
function prefixesEveryUrl({ publicDir, basePath, minUrls }) {
    const { built, problems } = readPages(publicDir, 'the build with base_path')
    if (built.length === 0) return problems
    const prefix = `${basePath}/`
    let count = 0
    for (const { file, html } of built) {
        for (const [, name, url] of html.matchAll(/\s(href|src)="([^"]*)"/g)) {
            if (EXTERNAL.test(url)) continue
            count++
            if (!url.startsWith(prefix)) {
                problems.push(
                    `${file}: ${name}="${url}" does not start with ${prefix}. ` +
                        'Build the URL with app.base_path (or a helper that adds it), never as a literal root path.',
                )
            }
        }
        for (const [, set] of html.matchAll(/\ssrcset="([^"]*)"/g)) {
            for (const part of set.split(',')) {
                if (!part.trim().startsWith(prefix)) {
                    problems.push(
                        `${file}: srcset candidate "${part.trim()}" does not start with ${prefix}. ` +
                            'Build every candidate with app.base_path.',
                    )
                }
            }
        }
    }
    if (count < minUrls) {
        problems.push(
            `${publicDir}: ${count} local href/src values ` +
                '(not http(s):, //, data:, mailto:, tel: or #) over all pages, ' +
                `expected at least ${minUrls}. ` +
                'Fewer links than the fixture renders means pages or navigation went missing.',
        )
    }
    return problems
}

/**
 * Case: the first stylesheet is `<basePath>/<stylesheet>`, the brand link
 * goes to a home page under the base path, and every link of each group
 * starts with it.
 */
function linksTheme({ publicDir, basePath, stylesheet, brandClass, groups }) {
    const { built, problems } = readPages(publicDir, 'the build with base_path')
    const prefix = `${basePath}/`
    const home = homePage(basePath)
    for (const { file, html } of built) {
        const first = tags(html, 'link').filter((a) => attr(a, 'rel') === 'stylesheet').map((a) => attr(a, 'href'))[0]
        if (first !== `${prefix}${stylesheet}`) {
            problems.push(
                `${file}: the first stylesheet is ${JSON.stringify(first)}, expected "${prefix}${stylesheet}". ` +
                    'Link the theme\'s stylesheet first, through app.base_path.',
            )
        }
        const brand = tags(html, 'a').find((a) => classAttr(brandClass).test(a))
        if (brand === undefined) {
            problems.push(`${file}: no <a class="${brandClass}">. The theme's header must link the home page.`)
        } else if (!home.test(attr(brand, 'href') ?? '')) {
            problems.push(
                `${file}: a.${brandClass} links ${JSON.stringify(attr(brand, 'href'))}, ` +
                    `expected ${prefix}index.html or ${prefix}<lang>/index.html.`,
            )
        }
        for (const { tag, className, links, optional = false } of groups) {
            const element = elementByClass(html, tag, className)
            if (element === undefined) {
                if (!optional) {
                    problems.push(
                        `${file}: no <${tag} class="${className}">. ` +
                            'Render it, or mark the group { optional: true } when not every page has it.',
                    )
                }
                continue
            }
            const hrefs = tags(element, 'a').map((a) => attr(a, 'href'))
            if (links !== undefined && hrefs.length !== links) {
                problems.push(`${file}: ${tag}.${className} holds ${hrefs.length} links, expected ${links}.`)
            }
            for (const href of hrefs) {
                if (!(href ?? '').startsWith(prefix)) {
                    problems.push(
                        `${file}: ${tag}.${className} links ${JSON.stringify(href)}, ` +
                            `which does not start with ${prefix}.`,
                    )
                }
            }
        }
    }
    return problems
}

/**
 * Case: every font file the built stylesheet names resolves, relative to
 * the stylesheet, to an existing file below `public/<fonts.dir>/`; with
 * `fonts.count`, it names exactly that many.
 */
function writesFonts({ publicDir, stylesheet, fonts }) {
    const cssFile = path.join(publicDir, stylesheet)
    if (!fs.existsSync(cssFile)) {
        return [`${cssFile} does not exist. The build must copy the theme's stylesheet to public/${stylesheet}.`]
    }
    const urls = [...fs.readFileSync(cssFile, 'utf-8').matchAll(FONT_URL)].map((match) => match[2])
    const problems = []
    if (fonts.count !== undefined && urls.length !== fonts.count) {
        problems.push(
            `${stylesheet} names ${urls.length} font files, expected ${fonts.count}. ` +
                'Update { fonts: { count } } when the theme adds or drops a font, or restore the missing @font-face.',
        )
    }
    const dir = path.join(publicDir, fonts.dir)
    for (const url of urls) {
        if (url.startsWith('/') || /^[a-z]+:/i.test(url)) {
            problems.push(
                `${stylesheet}: url(${url}) is not relative. ` +
                    `Name the font relative to the stylesheet (e.g. ../${fonts.dir}/…), ` +
                    'so it works under base_path and from the theme\'s own host.',
            )
            continue
        }
        const target = path.resolve(path.dirname(cssFile), url.replace(/[?#].*$/, ''))
        if (!target.startsWith(dir + path.sep)) {
            problems.push(
                `${stylesheet}: url(${url}) points outside public/${fonts.dir}/. Ship the theme's fonts there.`,
            )
        } else if (!fs.existsSync(target)) {
            problems.push(
                `${stylesheet}: url(${url}) names ${path.relative(publicDir, target)}, ` +
                    'which the build did not write. Ship the font in the theme\'s assets.',
            )
        }
    }
    return problems
}

/**
 * The cases `subdirectorySuite` registers, each a name and a `check()` that
 * returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `subdirectorySuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function subdirectoryCases(options) {
    const opts = normalize(options)
    const cases = [
        {
            name: `prefixes every root-absolute href, src and srcset with ${opts.basePath}/`,
            check: () => prefixesEveryUrl(opts),
        },
        {
            name: `links the theme's stylesheet and the theme's own links under ${opts.basePath}/`,
            check: () => linksTheme(opts),
        },
    ]
    if (opts.fonts !== undefined) {
        cases.push({
            name: `writes every font the stylesheet names under public/${opts.fonts.dir}/`,
            check: () => writesFonts(opts),
        })
    }
    return cases
}

/**
 * Register the "Subdirectory deploy" cases of a theme (§S7) in a
 * `describe('Subdirectory deploy')`, one `it` each, on a build with
 * `base_path` set (made by `buildVariants`/`themeGlobalSetup`).
 *
 * Cases: prefixes every root-absolute href, src and srcset with the base
 * path (`http(s):`, `mailto:`, `tel:` and `#` links excepted; at least
 * `minUrls`); links the theme's stylesheet first and the brand link and
 * each group's links under the base path; with `fonts`, writes every font
 * the stylesheet names under `public/<fonts.dir>/`.
 *
 * @param {object} options
 * @param {string} options.publicDir public/ dir of the build with `base_path` (`builds.sub.public`)
 * @param {string} options.basePath the variant's `base_path`, e.g. `'/sub'`
 * @param {number} [options.minUrls] the least number of local href/src values over all pages, default 1
 * @param {string} [options.stylesheet] the theme's stylesheet relative to public/, default `'css/theme.css'`
 * @param {string} [options.brandClass] the class of the header's home link, default `'site-header__brand'`
 * @param {{ tag: string, className: string, links?: number, optional?: boolean }[]} [options.groups]
 *   elements whose links must all start with the base path; `links` their exact number, `optional` when not every page has the element
 * @param {{ dir: string, count?: number }} [options.fonts] where the theme's fonts land below public/ and how many the stylesheet names
 */
export function subdirectorySuite(options) {
    registerCases('Subdirectory deploy', subdirectoryCases(options))
}
