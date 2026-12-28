// The cases of `cmsSuite`: a starter's `config/cms.yaml`, the editing schema
// Nera Pro reads (format version 1), held to the starter's sample pages and
// its theme's views. Modelled on the six starters' `test/cms.test.js`; where
// they differed, the strictest reading counts. Internal: `./cms` exports the
// suite only.
import fs from 'node:fs'
import path from 'node:path'
import { toDate } from '@nera-static/plugin-utils/dates'
import { splitFrontmatter } from '@nera-static/plugin-utils/frontmatter'
import { isPlainObject, isText } from '@nera-static/plugin-utils/values'
import { isRelative, listFiles } from './files.js'
import { frontmatter, loadYaml, parseYaml } from './yaml.js'

const FIRST_LINE = '# Read by Nera Pro only; Nera ignores this file.'
const TOP_KEYS = ['version', 'page_types']
const VERSION_LINE = /^version:[ \t]*(.*?)[ \t]*(?:#.*)?$/m

// Format version 1. A key outside these lists is a typo, or a flow-mapping
// value cut at an unquoted comma (`help: a, b` makes `b` a key).
const PAGE_TYPE_KEYS = ['label', 'folder', 'fields']
const FIELD_KEYS = ['label', 'help', 'type', 'default', 'entries']
const ENTRY_KEYS = ['label', 'help']
const LIST_OF_OBJECTS = 'list_of_objects'
// Nera's own frontmatter keys: Nera Pro drops a field of that name.
const NERA_KEYS = ['layout', 'lang']

// A page without a layout is typed by its folder: `folder:pages/stacks`.
const FOLDER_PREFIX = 'folder:'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

// Whether a sample value has the shape its field's type promises: `value` as
// the build reads it (an unquoted date is a Date), `written` with a date left
// as the text the page writes.
const FITS_TYPE = {
    string: (value) => typeof value === 'string',
    boolean: (value) => typeof value === 'boolean',
    date: (value, written) => value instanceof Date && ISO_DATE.test(written),
    number: (value) => Number.isInteger(value),
    list: (value) => Array.isArray(value) && value.every((item) => typeof item === 'string'),
    [LIST_OF_OBJECTS]: (value) => Array.isArray(value) && value.every(isPlainObject),
}
const TYPES = Object.keys(FITS_TYPE)

const EXPECTED_VALUE = {
    string: 'text',
    boolean: 'true or false',
    date: 'an unquoted YYYY-MM-DD date',
    number: 'a whole number',
    list: 'a list of texts',
    [LIST_OF_OBJECTS]: 'a list of mappings',
}

const json = (value) => JSON.stringify(value)
const isAbsoluteFile = (value) => typeof value === 'string' && path.isAbsolute(value) && fs.existsSync(value) && fs.statSync(value).isFile()
const isAbsoluteDir = (value) => typeof value === 'string' && path.isAbsolute(value) && fs.existsSync(value) && fs.statSync(value).isDirectory()
const isPagePath = (value) => isRelative(value) && value.startsWith('pages/') && value.endsWith('.md')
const mappingOr = (value) => (isPlainObject(value) ? value : {})

/**
 * The sample pages as `{ 'pages/<path>.md': absolute source }`, from the
 * `pages` option in either form.
 *
 * @param {unknown} pages
 * @returns {Record<string, string>}
 */
function pageSources(pages) {
    const sources = isAbsoluteDir(pages)
        ? Object.fromEntries(listFiles(pages, ['.md']).map((file) => [`pages/${file}`, path.join(pages, file)]))
        : pages
    if (
        !isPlainObject(sources) ||
        Object.keys(sources).length === 0 ||
        !Object.entries(sources).every(([file, source]) => isPagePath(file) && isAbsoluteFile(source))
    ) {
        throw new TypeError(
            'cmsSuite({ pages }) expects the absolute path of a pages/ folder with Markdown pages, or the pages as ' +
                `{ 'pages/index.md': '/absolute/source.md' }, got ${json(pages)}.`,
        )
    }
    return sources
}

/**
 * Check the options once, so every case can trust them.
 *
 * @param {object} options see `cmsSuite`
 * @returns {object} the options with their defaults, `pages` as a source map
 */
function normalize({
    file, pages, views, folders = {}, listLayout, stringFields = [], untypedMappings = [], markers = {},
} = {}) {
    if (!isAbsoluteFile(file)) {
        throw new TypeError(
            `cmsSuite({ file }) expects the absolute path of the starter's cms.yaml, got ${json(file)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'../config/cms.yaml\').',
        )
    }
    if (!Array.isArray(views) || views.length === 0 || !views.every(isAbsoluteDir)) {
        throw new TypeError(
            'cmsSuite({ views }) expects the absolute views/ folders a layout may come from, all of them existing: ' +
                `the installed theme's and, if it has layouts, the starter's own, got ${json(views)}.`,
        )
    }
    if (!isPlainObject(folders) || !Object.values(folders).every(isRelative)) {
        throw new TypeError(
            'cmsSuite({ folders }) expects the folder below pages/ per page type that opens new pages in one, ' +
                `e.g. { 'pages/post.pug': 'posts' }, got ${json(folders)}.`,
        )
    }
    if (listLayout !== undefined && !isText(listLayout)) {
        throw new TypeError(
            `cmsSuite({ listLayout }) expects a layout such as 'pages/list.pug', got ${json(listLayout)}.`,
        )
    }
    for (const [option, value] of Object.entries({ stringFields, untypedMappings })) {
        if (Array.isArray(value) && value.every(isText)) continue
        throw new TypeError(
            `cmsSuite({ ${option} }) expects an array of field names, each 'image' for every page type or ` +
                `'pages/post.pug.image' for one, got ${json(value)}.`,
        )
    }
    if (!isPlainObject(markers)) {
        throw new TypeError(
            'cmsSuite({ markers }) expects the frontmatter that is no field, by key and value, ' +
                `e.g. { type: 'stack' }, got ${json(markers)}.`,
        )
    }
    return { file, pages: pageSources(pages), views, folders, listLayout, stringFields, untypedMappings, markers }
}

/** Every declared field, `where` being `<page type>.<name>`. */
const fieldsOf = (pageTypes) =>
    Object.entries(pageTypes).flatMap(([key, pageType]) =>
        Object.entries(mappingOr(pageType?.fields)).map(([name, field]) => ({ name, where: `${key}.${name}`, field })))

/** The declared page types, `{}` when the file has none (the first case names that). */
const readPageTypes = ({ file }) => mappingOr(loadYaml(file)?.page_types)

/** Whether an entry of `stringFields` or `untypedMappings` names this field. */
const names = (entries, { name, where }) => entries.includes(name) || entries.includes(where)

/**
 * A page's frontmatter with every date left as the text the page writes.
 *
 * @param {string} source
 * @returns {Record<string, unknown>}
 */
function writtenFrontmatter(source) {
    const split = splitFrontmatter(fs.readFileSync(source, 'utf-8'))
    if (!split) return {}
    try {
        return parseYaml(split.yamlText) || {}
    } catch (err) {
        throw new Error(`cmsSuite: the frontmatter of ${source} is not valid YAML: ${err.message}`, { cause: err })
    }
}

/**
 * The sample pages with their frontmatter and the page type Nera Pro gives
 * them: the layout, or the folder of a page without one.
 *
 * @returns {{ file: string, source: string, front: Record<string, unknown>, pageType: string }[]}
 */
const readPages = ({ pages }) =>
    Object.entries(pages).map(([file, source]) => {
        const front = frontmatter(source)
        return { file, source, front, pageType: front.layout ?? `${FOLDER_PREFIX}${path.posix.dirname(file)}` }
    })

/** Case: the first line, the two top-level keys in order, version 1. */
function declaresVersion({ file }) {
    const problems = []
    const source = fs.readFileSync(file, 'utf-8')
    const [firstLine] = source.split(/\r?\n/)
    if (firstLine !== FIRST_LINE) {
        problems.push(
            `${file} starts with ${json(firstLine)}. ` +
                `Its first line must be ${json(FIRST_LINE)}, so a site owner knows who reads it.`,
        )
    }
    const cms = loadYaml(file)
    const keys = Object.keys(mappingOr(cms))
    if (json(keys) !== json(TOP_KEYS)) {
        problems.push(
            `${file} has the top-level keys ${json(keys)}. Format version 1 has ${json(TOP_KEYS)}, in this order.`,
        )
    }
    // As written, not as parsed: YAML reads `1.0` as 1 too, but Nera Pro warns about it.
    const version = source.match(VERSION_LINE)?.[1]
    if (version !== '1') problems.push(`${file} declares version ${version || 'nothing'}. Write \`version: 1\`.`)
    if (Object.keys(mappingOr(cms?.page_types)).length === 0) {
        problems.push(`${file} declares no page type. Give page_types one entry per layout of the sample pages.`)
    }
    return problems
}

/** Case: one page type per layout (or folder) of the sample pages, and no other. */
function declaresPageTypes(options) {
    const declared = Object.keys(readPageTypes(options))
    const pages = readPages(options)
    const used = [...new Set(pages.map(({ pageType }) => pageType))]
    return [
        ...used.filter((key) => !declared.includes(key)).map((key) => {
            const files = pages.filter(({ pageType }) => pageType === key).map(({ file }) => file)
            return `page_types has no ${json(key)}, the page type of ${files.join(', ')}. ` +
                'Declare it, or fix the pages\' layout.'
        }),
        ...declared.filter((key) => !used.includes(key))
            .map((key) =>
                `page_types declares ${json(key)}, which no sample page uses. Remove it, or add a sample page.`),
    ]
}

/** Case: a page type is a view of the theme or the starter, unless it is a folder. */
function keysLayoutsByView(options) {
    const layouts = Object.keys(readPageTypes(options)).filter((key) => !key.startsWith(FOLDER_PREFIX))
    if (layouts.length === 0) return ['page_types declares no layout. Key a page type by its pages\' `layout`.']
    return layouts
        .filter((layout) => !options.views.some((dir) => fs.existsSync(path.join(dir, layout))))
        .map((layout) =>
            `page_types declares ${json(layout)}, but there is no such view in ${options.views.join(' or ')}. ` +
                'Use the layout as the pages write it.')
}

/** Case: `folder` stands exactly where the options say, on folders that hold such pages. */
function opensNewPages(options) {
    const problems = []
    const pageTypes = readPageTypes(options)
    const pages = readPages(options)
    for (const key of new Set([...Object.keys(pageTypes), ...Object.keys(options.folders)])) {
        const folder = pageTypes[key]?.folder
        const expected = options.folders[key]
        if (folder !== expected) {
            problems.push(
                `${key}.folder is ${json(folder) ?? 'not set'}, expected ${json(expected) ?? 'none'}. ` +
                    'Fix the file, or the suite\'s `folders`.',
            )
        }
        if (expected === undefined) continue
        const inFolder = pages.filter(({ file }) => path.posix.dirname(file) === `pages/${expected}`)
            .map(({ pageType }) => pageType)
        const wanted = options.listLayout === undefined ? [key] : [key, options.listLayout]
        for (const pageType of wanted.filter((type) => !inFolder.includes(type))) {
            problems.push(
                `${key} opens new pages in ${json(expected)}, but no sample page directly in pages/${expected}/ ` +
                    `is a ${json(pageType)}. Name the folder those pages sit in.`,
            )
        }
    }
    return problems
}

/** Problems with one declaration's keys and texts. */
function textProblems(where, declaration, keys) {
    if (!isPlainObject(declaration)) {
        return [`${where} is ${json(declaration)}. Write a mapping such as { label: Title }.`]
    }
    const problems = Object.keys(declaration).filter((key) => !keys.includes(key))
        .map((key) =>
            `${where} has the unknown key ${json(key)}. ` +
                `Known are ${keys.join(', ')}; quote a text that holds a comma.`)
    if (!isText(declaration.label)) {
        problems.push(`${where}.label is ${json(declaration.label) ?? 'missing'}. Give it a text.`)
    }
    if ('help' in declaration && !isText(declaration.help)) {
        problems.push(`${where}.help is ${json(declaration.help)}. Give it a text, or remove the key.`)
    }
    return problems
}

/** Case: labels and help texts, known keys, known types. */
function labelsEverything(options) {
    const problems = []
    const pageTypes = readPageTypes(options)
    for (const [key, pageType] of Object.entries(pageTypes)) {
        problems.push(...textProblems(key, pageType, PAGE_TYPE_KEYS))
        if (Object.keys(mappingOr(pageType?.fields)).length === 0) {
            problems.push(`${key}.fields declares no field. Give it one entry per frontmatter key of its pages.`)
        }
    }
    for (const { name, where, field } of fieldsOf(pageTypes)) {
        problems.push(...textProblems(where, field, FIELD_KEYS))
        if (NERA_KEYS.includes(name)) {
            problems.push(`${where} declares Nera's own key ${json(name)}, which Nera Pro drops. Remove it.`)
        }
        if (isPlainObject(field) && 'type' in field && !TYPES.includes(field.type)) {
            problems.push(`${where}.type is ${json(field.type)}. Known are ${TYPES.join(', ')}.`)
        }
    }
    return problems
}

/** Case: `entries` on every list of objects and nowhere else. */
function declaresEntries(options) {
    const problems = []
    for (const { where, field } of fieldsOf(readPageTypes(options))) {
        const has = isPlainObject(field) && 'entries' in field
        if (field?.type !== LIST_OF_OBJECTS) {
            if (has) {
                problems.push(
                    `${where} has entries, which only a ${LIST_OF_OBJECTS} has. Remove them, or fix the type.`,
                )
            }
            continue
        }
        const entries = Object.entries(mappingOr(field.entries))
        if (entries.length === 0) {
            problems.push(
                `${where} is a ${LIST_OF_OBJECTS} without entries. ` +
                    'Declare the keys of one object under `entries`.',
            )
        }
        for (const [name, entry] of entries) {
            problems.push(...textProblems(`${where}.entries.${name}`, entry, ENTRY_KEYS))
        }
    }
    return problems
}

/**
 * Case: a `default` fits its field's type, by the rules a sample value has to
 * meet; Nera Pro drops one that does not. A date is text in a config file, so
 * the text is checked, quoted or not.
 */
function declaresDefaults(options) {
    return fieldsOf(readPageTypes(options)).flatMap(({ name, where, field }) => {
        if (!isPlainObject(field) || !('default' in field)) return []
        const isMapping = names(options.untypedMappings, { name, where })
        if (field.type === LIST_OF_OBJECTS || isMapping) {
            return [`${where} has a default, which a ${isMapping ? 'mapping' : LIST_OF_OBJECTS} cannot have. Remove it.`]
        }
        const type = field.type ?? 'string'
        // An unknown type is the labels case's problem.
        if (!TYPES.includes(type)) return []
        const value = field.default
        const fits = type === 'date'
            ? typeof value === 'string' && ISO_DATE.test(value) && toDate(value) !== null
            : FITS_TYPE[type](value)
        if (fits) return []
        const declared = field.type ? `type ${type}` : 'a field without a type (text)'
        const expected = type === 'date' ? 'an existing day as YYYY-MM-DD' : EXPECTED_VALUE[type]
        return [`${where}.default is ${json(value)}, which does not fit ${declared}: expected ${expected}.`]
    })
}

/** Case: the fields the options name have the type, or no type, they need. */
function typesNamedFields(options) {
    const fields = fieldsOf(readPageTypes(options))
    const check = (option, type, why) => options[option].flatMap((entry) => {
        const named = fields.filter((field) => names([entry], field))
        if (named.length === 0) {
            return [
                `No page type declares the field ${json(entry)} of the suite's \`${option}\`. ` +
                    'Declare it, or fix the option.',
            ]
        }
        return named.filter(({ field }) => field?.type !== type)
            .map(({ where, field }) =>
                `${where}.type is ${json(field?.type) ?? 'not set'}, expected ${json(type) ?? 'none'}: ${why}.`)
    })
    return [
        ...check('stringFields', 'string', 'Nera Pro could take a comma in its text for a list'),
        ...check('untypedMappings', undefined, 'format version 1 has no type for a mapping'),
    ]
}

/** The problems of one frontmatter value with the field declared for it. */
function valueProblems(options, { where, name, pageType, field, value, written }) {
    if (!isPlainObject(field)) return [`${where} is not declared. Add ${json(name)} to the fields of ${pageType}.`]
    if (names(options.untypedMappings, { name, where: `${pageType}.${name}` })) {
        if (isPlainObject(value)) return []
        return [`${where} is ${json(value)}, expected a mapping, as the suite's \`untypedMappings\` says.`]
    }
    const type = field.type ?? 'string'
    // An unknown type is the labels case's problem.
    if (!TYPES.includes(type)) return []
    if (!FITS_TYPE[type](value, written)) {
        const declared = field.type ? `type ${type}` : 'a field without a type (text)'
        return [`${where} is ${json(written)}, which does not fit ${declared}: expected ${EXPECTED_VALUE[type]}.`]
    }
    if (type !== LIST_OF_OBJECTS) return []
    const known = Object.keys(mappingOr(field.entries))
    return [...new Set(value.flatMap(Object.keys))].filter((key) => !known.includes(key))
        .map((key) =>
            `${where} writes the entry key ${json(key)}, which its field does not declare. Add it to \`entries\`.`)
}

/** Whether the page needs this key without anybody editing it. */
const isMarker = ({ markers }, key, value) => Object.hasOwn(markers, key) && markers[key] === value

/** Case: every key a sample page writes is a field whose type its value fits. */
function declaresEveryKey(options) {
    const pageTypes = readPageTypes(options)
    return readPages(options).flatMap(({ file, source, front, pageType }) => {
        const declared = mappingOr(pageTypes[pageType]?.fields)
        const written = writtenFrontmatter(source)
        return Object.entries(front)
            .filter(([key, value]) => key !== 'layout' && !isMarker(options, key, value))
            .flatMap(([name, value]) => valueProblems(options, {
                where: `${file}: ${name}`,
                name,
                pageType,
                field: Object.hasOwn(declared, name) ? declared[name] : undefined,
                value,
                written: written[name] ?? value,
            }))
    })
}

/**
 * The cases `cmsSuite` registers, each a name and a `check()` that reads the
 * files and returns the problems it found (empty when the case holds).
 *
 * @param {object} options see `cmsSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function cmsCases(options) {
    const opts = normalize(options)
    const namesFields = opts.stringFields.length + opts.untypedMappings.length > 0
    return [
        { name: 'says that only Nera Pro reads it, and declares format version 1 first', check: () => declaresVersion(opts) },
        { name: 'declares exactly the page types of the sample pages', check: () => declaresPageTypes(opts) },
        { name: 'keys every page type with a layout by an existing view', check: () => keysLayoutsByView(opts) },
        { name: 'opens new pages in the folders given, and only there', check: () => opensNewPages(opts) },
        { name: 'labels every page type and field, with known keys and types only', check: () => labelsEverything(opts) },
        { name: 'gives every list_of_objects field its entries, and no other field', check: () => declaresEntries(opts) },
        { name: 'gives a field only a default its type can hold', check: () => declaresDefaults(opts) },
        ...(namesFields ? [{ name: 'types the fields a comma or a mapping would mislead', check: () => typesNamedFields(opts) }] : []),
        { name: 'declares every key the sample pages write, with a type its value fits', check: () => declaresEveryKey(opts) },
    ]
}
