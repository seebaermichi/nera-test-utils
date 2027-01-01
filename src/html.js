// Readers for built pages. `countTags`, `tags`, `attr`, `elementByClass` and
// `stripTags` keep the behaviour of the themes' byte-identical
// `test/helpers/html.js`: core beautifies its HTML, so attribute-level
// regular expressions are enough. `$` and `jsonLd` parse the page for
// what needs a real parser.
import fs from 'node:fs'
import path from 'node:path'
import { listFiles } from './files.js'
import { load } from './query.js'

/**
 * Every built page below `publicDir`, sorted by path.
 *
 * @param {string} publicDir the site's `public/` dir
 * @returns {{ file: string, html: string }[]} `file` relative to `publicDir`, `/`-separated
 */
export function pages(publicDir) {
    return listFiles(publicDir, ['.html']).map((file) => ({
        file,
        html: fs.readFileSync(path.join(publicDir, file), 'utf-8'),
    }))
}

/**
 * One built page's HTML.
 *
 * @param {string} publicDir the site's `public/` dir
 * @param {string} file path relative to `publicDir`
 * @returns {string}
 */
export function page(publicDir, file) {
    return fs.readFileSync(path.join(publicDir, file), 'utf-8')
}

/**
 * Count the opening tags of `name` (`<h1>`, `<h1 class="…">`, not `<h1x>`).
 *
 * @param {string} html
 * @param {string} name tag name
 * @returns {number}
 */
export const countTags = (html, name) => (html.match(new RegExp(`<${name}[\\s>]`, 'g')) || []).length

/**
 * Every opening tag of `name`, as its attribute string (`' class="a"'`, `''`
 * for a bare tag). Read one attribute from it with `attr`.
 *
 * @param {string} html
 * @param {string} name tag name
 * @returns {string[]}
 */
export const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}(\\s[^>]*)?>`, 'g'))].map((m) => m[1] || '')

/**
 * One attribute's value from an attribute string (from `tags`).
 *
 * @param {string} attrs attribute string
 * @param {string} name attribute name
 * @returns {string | undefined} the value, `undefined` when the attribute is missing
 */
export function attr(attrs, name) {
    const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)
    return match ? match[1] : undefined
}

/**
 * The inner HTML of the first `tag` element with `className` among its
 * classes, nested elements of the same tag included.
 *
 * @param {string} html
 * @param {string} tag tag name
 * @param {string} className one class name
 * @returns {string | undefined} `undefined` when there is no such element
 */
export function elementByClass(html, tag, className) {
    const open = new RegExp(`<${tag}\\s[^>]*class="(?:[^"]*\\s)?${className}(?:\\s[^"]*)?"[^>]*>`).exec(html)
    if (!open) return undefined
    let depth = 1
    const re = new RegExp(`<(/?)${tag}[\\s>]`, 'g')
    re.lastIndex = open.index + open[0].length
    let match
    while ((match = re.exec(html))) {
        depth += match[1] ? -1 : 1
        if (depth === 0) return html.slice(open.index + open[0].length, match.index)
    }
    return undefined
}

/**
 * The text of `html`: tags removed, whitespace collapsed to single spaces.
 *
 * @param {string} html
 * @returns {string}
 */
export const stripTags = (html) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

/**
 * Parse `html` as a page, to select in it with CSS and read from it. The README
 * lists what the result can do.
 *
 * @param {string | object} html a page, or a node of another one to look into
 * @returns {Function}
 */
export const $ = (html) => load(html)

/**
 * Every `<script type="application/ld+json">` block of `html`, parsed, in
 * document order. A block that is not valid JSON fails with its number and
 * its start.
 *
 * @param {string} html
 * @returns {unknown[]}
 */
export function jsonLd(html) {
    const doc = load(html)
    return doc('script[type="application/ld+json"]').toArray().map((script, index) => {
        const text = doc(script).text()
        try {
            return JSON.parse(text)
        } catch (err) {
            throw new Error(
                `jsonLd: JSON-LD block ${index + 1} is not valid JSON (${err.message}): ${text.trim().slice(0, 80)}`,
                { cause: err },
            )
        }
    })
}
