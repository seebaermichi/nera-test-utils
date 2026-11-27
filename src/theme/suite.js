// What the theme build suites share: the wrapper that turns a list of cases
// into one `it` each (D5), the option checks and the reader of a build's
// pages that turns a missing build into a problem instead of an error.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pages } from '../html.js'

export const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// A path below a root: not empty, not absolute, no `..` segment.
export const isRelative = (value) => typeof value === 'string' && value !== '' && !path.isAbsolute(value) && !value.split(/[\\/]/).includes('..')

export const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Refuse a build output path that is not absolute: it is the `public` of a
 * `buildVariants` result, read with `inject('builds')`.
 *
 * @param {string} option the option as the caller writes it, e.g. `'overrideSuite({ overridden })'`
 * @param {unknown} value
 * @param {string} example e.g. `'builds.default.public'`
 */
export function checkPublicOption(option, value, example) {
    if (typeof value !== 'string' || !path.isAbsolute(value)) {
        throw new TypeError(`${option} expects the absolute public/ dir of a build, e.g. ${example} from inject('builds'), got ${JSON.stringify(value)}.`)
    }
}

// One class name, as the HTML readers match it.
export const isClassName = (value) => typeof value === 'string' && /^[\w-]+$/.test(value)

/**
 * A `class="…"` attribute (with its leading whitespace) that holds
 * `className` among its classes.
 *
 * @param {string} className
 * @returns {RegExp}
 */
export const classAttr = (className) => new RegExp(`\\sclass="(?:[^"]*\\s)?${escapeRegExp(className)}(?:\\s[^"]*)?"`)

/**
 * Refuse a class name the HTML readers cannot match.
 *
 * @param {string} option
 * @param {unknown} value
 */
export function checkClassOption(option, value) {
    if (!isClassName(value)) {
        throw new TypeError(`${option} expects one class name such as 'site-footer', got ${JSON.stringify(value)}.`)
    }
}

/**
 * The pages of a build, or the problem that there are none: a build that
 * failed has no public/ dir, and that is a red case, not a crash.
 *
 * @param {string} publicDir
 * @param {string} build names the build in the problem, e.g. `'the build with the override'`
 * @returns {{ built: { file: string, html: string }[], problems: string[] }}
 */
export function readPages(publicDir, build) {
    if (!fs.existsSync(publicDir)) {
        return { built: [], problems: [`${publicDir} does not exist: ${build} wrote no public/ dir. Read its build.stdout/build.stderr from inject('builds') for the reason.`] }
    }
    const built = pages(publicDir)
    if (built.length === 0) return { built, problems: [`${publicDir} holds no .html page: ${build} rendered nothing. Check the fixture's pages and their layout.`] }
    return { built, problems: [] }
}

/**
 * Where the first element with `className` among its classes starts in
 * `html`, or -1.
 *
 * @param {string} html
 * @param {string} className
 * @returns {number}
 */
export const classIndex = (html, className) => html.search(classAttr(className))

/**
 * Register `cases` as one `it` per case inside `describe(title)`, each
 * expecting its `check()` to find no problem.
 *
 * @param {string} title
 * @param {{ name: string, check: () => string[] }[]} cases
 */
export function registerCases(title, cases) {
    describe(title, () => {
        for (const { name, check } of cases) {
            it(name, () => {
                expect(check()).toEqual([])
            })
        }
    })
}
