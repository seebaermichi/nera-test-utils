// What the theme build suites share: the wrapper that turns a list of cases
// into one `it` each (D5), the option checks and the reader of a build's
// pages that turns a missing build into a problem instead of an error.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { escapeRegExp } from '@nera-static/plugin-utils/html'
import { isPlainObject } from '@nera-static/plugin-utils/values'
import { isRelative } from '../files.js'
import { pages } from '../html.js'

// Re-exported for the suites, so each imports its helpers from one place.
export { escapeRegExp, isPlainObject, isRelative }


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
        throw new TypeError(
            `${option} expects the absolute public/ dir of a build, e.g. ${example} from inject('builds'), ` +
                `got ${JSON.stringify(value)}.`,
        )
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
        return {
            built: [],
            problems: [
                `${publicDir} does not exist: ${build} wrote no public/ dir. ` +
                    'Read its build.stdout/build.stderr from inject(\'builds\') for the reason.',
            ],
        }
    }
    const built = pages(publicDir)
    if (built.length === 0) {
        return {
            built,
            problems: [
                `${publicDir} holds no .html page: ${build} rendered nothing. ` +
                    'Check the fixture\'s pages and their layout.',
            ],
        }
    }
    return { built, problems: [] }
}

/**
 * Refuse a theme repo root that is not an absolute, existing dir.
 *
 * @param {string} suite the suite's name, e.g. `'contractSuite'`
 * @param {unknown} root
 */
export function checkRootOption(suite, root) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || !fs.existsSync(root)) {
        throw new TypeError(
            `${suite}({ root }) expects the absolute path of the theme repo, got ${JSON.stringify(root)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'..\').',
        )
    }
}

/**
 * Refuse a list option that is not an array of class names (`allowEmpty`
 * false: not empty either).
 *
 * @param {string} option the option as the caller writes it, e.g. `'contractSuite({ classes })'`
 * @param {unknown} value
 * @param {boolean} [allowEmpty]
 */
export function checkClassList(option, value, allowEmpty = true) {
    if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || !value.every(isClassName)) {
        throw new TypeError(`${option} expects ${allowEmpty ? 'an' : 'a non-empty'} array of class names such as ['site-footer', 'post__title'], got ${JSON.stringify(value)}.`)
    }
}

/**
 * The text of a file the suite reads, or the problem that it is missing:
 * a red case, not a crash.
 *
 * @param {string} file absolute path
 * @param {string} fix what to do when it is missing, e.g. `'Pass the theme\'s stylesheet as { css }.'`
 * @returns {{ text: string, problems: string[] }}
 */
export const readText = (file, fix) =>
    fs.existsSync(file) ? { text: fs.readFileSync(file, 'utf-8'), problems: [] } : { text: '', problems: [`${file} does not exist. ${fix}`] }

/**
 * A class name written in Pug source: after `.` (the `.name` shorthand) or
 * inside a quoted string, not followed by more of a name.
 *
 * @param {string} className
 * @returns {RegExp}
 */
export const classInSource = (className) => new RegExp(`(\\.|'|")${escapeRegExp(className)}(?![\\w-])`)

/**
 * A class selector `.name` in a stylesheet, not followed by more of a name.
 *
 * @param {string} className
 * @returns {RegExp}
 */
export const classSelector = (className) => new RegExp(`\\.${escapeRegExp(className)}(?![\\w-])`)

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
