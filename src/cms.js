// Entry point `@nera-static/test-utils/cms`: what a starter that ships a
// `config/cms.yaml`, the editing schema for Nera Pro, tests about it.
import fs from 'node:fs'
import path from 'node:path'
import { expect } from 'vitest'
import { nera } from './cli.js'
import { cmsCases } from './cms-cases.js'
import { isRelative, listFiles } from './files.js'
import { registerCases } from './theme/suite.js'

/**
 * Register the tests of a starter's `config/cms.yaml`, one `it` per case in a
 * `describe(title)`: the format (version 1), the page types against the
 * sample pages and the views, and every key the sample pages write against
 * the declared fields.
 *
 * @param {object} options
 * @param {string} options.file absolute path of the `cms.yaml`
 * @param {string | Record<string, string>} options.pages absolute path of the `pages/` folder, or, when a variant's
 *   pages come from several folders, `{ 'pages/<path>.md': absolute source }`
 * @param {string[]} options.views absolute `views/` folders a layout may come from
 * @param {Record<string, string>} [options.folders] exactly the page types with a `folder`, and that folder
 *   (relative to `pages/`), default none
 * @param {string} [options.listLayout] a layout each of those folders must hold a page of, e.g. `'pages/list.pug'`
 * @param {string[]} [options.stringFields] fields that must be `type: string`, as `'<field>'` or
 *   `'<page type>.<field>'`
 * @param {string[]} [options.untypedMappings] fields whose value is a mapping, which must have no `type`; named alike
 * @param {Record<string, unknown>} [options.markers] frontmatter that needs no field when it has this value,
 *   e.g. `{ type: 'stack' }`; `layout` never needs one
 * @param {string} [options.title] the `describe` title, default `'config/cms.yaml'`
 */
export function cmsSuite({ title = 'config/cms.yaml', ...options } = {}) {
    registerCases(title, cmsCases(options))
}

/**
 * Build the site with the CLI and read what it published.
 *
 * @param {string} site
 * @param {{ root?: string }} options passed to `nera()`
 * @returns {Promise<Map<string, Buffer>>} every file of `public/` -> its bytes
 */
async function publishedFiles(site, options) {
    const { code, stdout, stderr } = await nera(site, ['build'], options)
    expect(code, `nera build in ${site} exited ${code}.\n--- stdout\n${stdout}\n--- stderr\n${stderr}`).toBe(0)
    const dist = path.join(site, 'public')
    return new Map(listFiles(dist).map((name) => [name, fs.readFileSync(path.join(dist, name))]))
}

/**
 * Assert that Nera ignores a file of the site: `nera build` publishes the same
 * files, byte for byte, with and without it, and none of its name. The file is
 * back afterwards, also when the check fails; `public/` is left from the
 * build without it.
 *
 * @param {string} site absolute site root
 * @param {string} file the file, relative to `site`, e.g. `'config/cms.yaml'`
 * @param {{ root?: string }} [options] passed to `nera()`
 * @returns {Promise<string[]>} the published files, sorted, relative to `public/`
 */
export async function expectSameBuildWithout(site, file, options = {}) {
    const isUsable = typeof site === 'string' && path.isAbsolute(site) && isRelative(file)
    const target = isUsable ? path.join(site, file) : null
    if (target === null || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        throw new TypeError(
            'expectSameBuildWithout(site, file) expects an absolute site root and an existing file relative to it, ' +
                `e.g. 'config/cms.yaml', got ${JSON.stringify(site)} and ${JSON.stringify(file)}.`,
        )
    }

    const bytes = fs.readFileSync(target)
    const before = await publishedFiles(site, options)
    expect(before.size, `nera build in ${site} published no file, so there is nothing to compare.`).toBeGreaterThan(0)
    fs.rmSync(target)
    try {
        const after = await publishedFiles(site, options)
        expect(
            fs.existsSync(target),
            `nera build wrote ${file} itself, so the second build did not run without it.`,
        ).toBe(false)
        const differing = [...new Set([...before.keys(), ...after.keys()])]
            .filter((name) => !before.has(name) || !after.has(name) || !before.get(name).equals(after.get(name)))
        expect(differing, `Published differently without ${file}, so the build reads it.`).toEqual([])
        const copies = [...after.keys()].filter((name) => path.posix.basename(name) === path.basename(file))
        expect(copies, `A file named like ${file} is published. Remove the copy from the site's assets.`).toEqual([])
        return [...after.keys()]
    } finally {
        fs.writeFileSync(target, bytes)
    }
}
