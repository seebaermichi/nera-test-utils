// Edits of a mirrored fixture, for the `mutate(site)` of a variant: rewrite a
// file, replace exactly one match, add frontmatter after a page's `slug:`
// line, drop keys of `business` from `config/app.yaml`. Each edit throws when
// its anchor is gone, so a variant cannot silently build the fixture
// unchanged after the fixture moved on.
import fs from 'node:fs'
import path from 'node:path'
import { isPlainObject } from '@nera-static/plugin-utils/values'
import { loadYaml } from '../yaml.js'

/**
 * Rewrite one file through `change(text)`.
 *
 * @param {string} file the file to rewrite
 * @param {(text: string) => string} change the new text from the old one
 */
export function editFile(file, change) {
    if (typeof change !== 'function') {
        throw new TypeError(`editFile(file, change) expects change as a function (text) => text, got ${typeof change}.`)
    }
    fs.writeFileSync(file, change(fs.readFileSync(file, 'utf-8')))
}

/**
 * `text.replace(pattern, replacement)` that throws unless `pattern` matches
 * exactly once, so a variant fails loudly when the fixture changed under it.
 *
 * @param {string} text the text to change
 * @param {RegExp} pattern matches the one place to change
 * @param {string | ((match: string, ...args: unknown[]) => string)} replacement as for `String.prototype.replace`
 * @returns {string} the text with the one match replaced
 */
export function replaceOnce(text, pattern, replacement) {
    if (!(pattern instanceof RegExp)) {
        throw new TypeError(
            `replaceOnce(text, pattern, replacement) expects pattern as a RegExp, got ${typeof pattern}.`,
        )
    }
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
    const count = [...text.matchAll(new RegExp(pattern.source, flags))].length
    if (count !== 1) {
        throw new Error(
            `replaceOnce: ${pattern} matches ${count === 0 ? 'nothing' : `${count} times`}, not once; ` +
                'the fixture changed under the variant.',
        )
    }
    return text.replace(pattern, replacement)
}

/**
 * Add frontmatter lines right after the `slug:` line of a copied page.
 *
 * @param {string} site the copied site (from `mirrorFixture`)
 * @param {string} page the page below `pages/`, e.g. `'about.md'`
 * @param {string[]} lines the frontmatter lines, without line breaks
 */
export function afterSlug(site, page, lines) {
    if (!Array.isArray(lines)) {
        throw new TypeError(`afterSlug(site, page, lines) expects lines as an array of strings, got ${typeof lines}.`)
    }
    editFile(path.join(site, 'pages', page), (text) => replaceOnce(text, /^(slug: .*\n)/m, `$1${lines.join('\n')}\n`))
}

/**
 * Remove keys of `business` from a copied site's `config/app.yaml`, written
 * back as JSON (which is YAML; comments are lost).
 *
 * @param {string} site the copied site (from `mirrorFixture`)
 * @param {string[]} keys the keys of `business` to remove, e.g. `['phone']`
 */
export function withoutBusiness(site, keys) {
    const file = path.join(site, 'config', 'app.yaml')
    const app = loadYaml(file)
    if (!isPlainObject(app?.business)) {
        throw new Error(`withoutBusiness: ${file} has no business map to remove ${JSON.stringify(keys)} from.`)
    }
    for (const key of keys) delete app.business[key]
    fs.writeFileSync(file, `${JSON.stringify(app, null, 4)}\n`)
}
