import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { cmsCases } from '../src/cms-cases.js'
import * as entry from '../src/cms.js'
import { tempDir, writeFiles } from '../src/files.js'

const { cmsSuite, expectSameBuildWithout } = entry

const CMS = `# Read by Nera Pro only; Nera ignores this file.
version: 1
page_types:
    pages/home.pug:
        label: Home
        fields:
            title: { label: Title }
            hero: { label: Hero, help: Edit it in the file }
    pages/list.pug:
        label: List
        fields:
            title: { label: Title }
    pages/post.pug:
        label: Post
        folder: posts
        fields:
            title: { label: Title }
            image: { label: Image, type: string, help: "A path, e.g. /images/a.jpg" }
            date: { label: Published on, type: date }
            draft: { label: Draft, type: boolean, default: true }
            order: { label: Position, type: number }
            tags: { label: Tags, type: list }
            facts:
                label: Facts
                type: list_of_objects
                entries:
                    label: { label: Label }
                    value: { label: Value, help: The figure }
    folder:pages/stacks:
        label: Quote
        fields:
            title: { label: Customer, type: string }
`
const POST = `---
layout: pages/post.pug
title: First
image: /images/a.jpg?focus=62,85
date: 2026-01-02
draft: false
order: 1
tags: [one, two]
facts:
    - { label: Weight, value: 2 kg }
---
`
const FILES = {
    'config/cms.yaml': CMS,
    'pages/index.md': '---\nlayout: pages/home.pug\ntitle: Home\nhero: { title: Hello }\n---\n',
    'pages/posts/index.md': '---\nlayout: pages/list.pug\ntitle: Posts\n---\n',
    'pages/posts/first.md': POST,
    'pages/stacks/anna.md': '---\ntype: stack\ntitle: Anna, Berlin\n---\n',
    'theme/views/pages/home.pug': 'h1\n',
    'installed/views/pages/list.pug': 'ul\n',
    'installed/views/pages/post.pug': 'article\n',
}

const starter = (files = {}) => writeFiles(tempDir('nera-cms-'), { ...FILES, ...files })
const optionsFor = (root) => ({
    file: path.join(root, 'config/cms.yaml'),
    pages: path.join(root, 'pages'),
    views: [path.join(root, 'theme/views'), path.join(root, 'installed/views')],
    folders: { 'pages/post.pug': 'posts' },
    listLayout: 'pages/list.pug',
    stringFields: ['image', 'folder:pages/stacks.title'],
    untypedMappings: ['hero'],
    markers: { type: 'stack' },
})

// `text` with `from`, which it must hold exactly once, replaced.
function edit(text, from, to) {
    expect(text.split(from), from).toHaveLength(2)
    return text.replace(from, () => to)
}
const cmsWith = (from, to) => ({ 'config/cms.yaml': edit(CMS, from, to) })
const postWith = (from, to) => ({ 'pages/posts/first.md': edit(POST, from, to) })

// The problems of the one case whose name starts with `name`.
function problemsOf(name, options) {
    const found = cmsCases(options).filter((entry) => entry.name.startsWith(name))
    expect(found, name).toHaveLength(1)
    return found[0].check()
}

const VERSION = 'says that only'
const PAGE_TYPES = 'declares exactly'
const VIEWS = 'keys every page type'
const FOLDERS = 'opens new pages'
const LABELS = 'labels every'
const ENTRIES = 'gives every list_of_objects'
const DEFAULTS = 'gives a field only a default'
const NAMED = 'types the fields'
const KEYS = 'declares every key'

// The suite itself, registered as a starter does.
cmsSuite(optionsFor(starter()))
cmsSuite({ ...optionsFor(starter()), title: 'variants/plain/config/cms.yaml' })

describe('the entry point', () => {
    it('exports the suite and the build assertion only', () => {
        expect(Object.keys(entry).sort()).toEqual(['cmsSuite', 'expectSameBuildWithout'])
    })
})

describe('cmsCases', () => {
    it('finds no problem in a good file, whichever way the pages are given', () => {
        const options = optionsFor(starter())
        const pages = Object.fromEntries(['index.md', 'posts/index.md', 'posts/first.md', 'stacks/anna.md']
            .map((file) => [`pages/${file}`, path.join(options.pages, file)]))
        for (const given of [options, { ...options, pages }]) {
            const cases = cmsCases(given)
            expect(cases).toHaveLength(9)
            for (const { name, check } of cases) expect(check(), name).toEqual([])
        }
    })

    it('leaves out the case of the named fields when the options name none', () => {
        const options = { ...optionsFor(starter()), stringFields: [], untypedMappings: [] }
        const names = cmsCases(options).map(({ name }) => name)
        expect(names).toHaveLength(8)
        expect(names.filter((name) => name.startsWith(NAMED))).toEqual([])
    })

    it.each([
        ['another first line', VERSION, cmsWith('# Read by', '# Used by'), /first line must be/],
        ['another version', VERSION, cmsWith('version: 1', 'version: 2'), /declares version 2/],
        ['a quoted version', VERSION, cmsWith('version: 1', 'version: "1"'), /declares version "1"/],
        ['a version that only parses as 1', VERSION, cmsWith('version: 1', 'version: 1.0'), /declares version 1\.0/],
        ['an empty version', VERSION, cmsWith('version: 1', 'version:'), /declares version nothing/],
        ['the version after the page types', VERSION, { 'config/cms.yaml': `${edit(CMS, 'version: 1\n', '')}version: 1\n` }, /in this order/],
        ['an unknown top-level key', VERSION, cmsWith('version: 1', 'version: 1\nlang: en'), /top-level keys/],
        ['no page types', VERSION, { 'config/cms.yaml': `${CMS.split('page_types:')[0]}page_types:\n` }, /no page type/],
        ['a layout without a page type', PAGE_TYPES, { 'pages/new.md': '---\nlayout: pages/x.pug\n---\n' }, /no "pages\/x\.pug".*pages\/new\.md/],
        ['a page without a layout', PAGE_TYPES, { 'pages/new.md': '---\ntitle: New\n---\n' }, /no "folder:pages"/],
        ['a page type without a page', PAGE_TYPES, { 'pages/stacks/anna.md': null }, /"folder:pages\/stacks", which no sample page uses/],
        ['a layout that is no view', VIEWS, { 'installed/views/pages/list.pug': null }, /"pages\/list\.pug", but there is no such view/],
        ['a missing folder', FOLDERS, cmsWith('        folder: posts\n', ''), /folder is not set, expected "posts"/],
        ['another folder', FOLDERS, cmsWith('folder: posts', 'folder: post'), /folder is "post", expected "posts"/],
        ['a folder the options do not name', FOLDERS, cmsWith('label: List', 'label: List\n        folder: posts'), /pages\/list\.pug\.folder is "posts", expected none/],
        ['a folder without a list page', FOLDERS, { 'pages/posts/index.md': null }, /directly in pages\/posts\/ is a "pages\/list\.pug"/],
        ['a folder without such a page', FOLDERS, { 'pages/posts/first.md': null }, /directly in pages\/posts\/ is a "pages\/post\.pug"/],
        ['an unknown page type key', LABELS, cmsWith('label: Post', 'label: Post\n        help: No'), /unknown key "help"/],
        ['a page type without a label', LABELS, cmsWith('        label: Post\n', ''), /pages\/post\.pug\.label is missing/],
        ['a page type without fields', LABELS, cmsWith('fields:\n            title: { label: Customer, type: string }', 'fields: {}'), /declares no field/],
        ['a help text cut at a comma', LABELS, cmsWith('help: Edit it in the file', 'help: Edit it, in the file'), /unknown key "in the file"/],
        ['a blank label', LABELS, cmsWith('label: Draft', 'label: " "'), /draft\.label is " "/],
        ['an empty help text', LABELS, cmsWith('help: Edit it in the file', 'help: ""'), /hero\.help is ""/],
        ['a field that is no mapping', LABELS, cmsWith('{ label: Hero, help: Edit it in the file }', 'Hero'), /hero is "Hero"/],
        ['an unknown type', LABELS, cmsWith('type: boolean', 'type: bool'), /draft\.type is "bool"/],
        ['one of Nera\'s own keys', LABELS, cmsWith('draft: {', 'lang: {'), /Nera's own key "lang"/],
        ['a list of objects without entries', ENTRIES, { 'config/cms.yaml': `${CMS.split('                entries:')[0]}` }, /facts is a list_of_objects without entries/],
        ['entries on another type', ENTRIES, cmsWith('type: list_of_objects', 'type: list'), /facts has entries/],
        ['an entry with a field\'s key', ENTRIES, cmsWith('{ label: Label }', '{ label: Label, type: string }'), /entries\.label has the unknown key "type"/],
        ['an entry without a label', ENTRIES, cmsWith('{ label: Label }', '{ help: Text }'), /entries\.label\.label is missing/],
        ['an entry with a default', ENTRIES, cmsWith('{ label: Label }', '{ label: Label, default: Weight }'), /entries\.label has the unknown key "default"/],
        ['a boolean default as text', DEFAULTS, cmsWith('default: true', 'default: "true"'), /draft\.default is "true", which does not fit type boolean: expected true or false/],
        ['an empty default', DEFAULTS, cmsWith('default: true', 'default: '), /draft\.default is null/],
        ['a default without a type that is no text', DEFAULTS, cmsWith('title: { label: Customer, type: string }', 'title: { label: Customer, default: 3 }'), /title\.default is 3, which does not fit a field without a type/],
        ['a day that does not exist', DEFAULTS, cmsWith('type: date', 'type: date, default: 2026-02-30'), /date\.default is "2026-02-30".*expected an existing day/],
        ['a default date with a time', DEFAULTS, cmsWith('type: date', 'type: date, default: 2026-01-02T10:00:00Z'), /does not fit type date/],
        ['a default on a list of objects', DEFAULTS, cmsWith('type: list_of_objects', 'type: list_of_objects\n                default: []'), /facts has a default, which a list_of_objects cannot have/],
        ['a default on a mapping', DEFAULTS, cmsWith('label: Hero,', 'label: Hero, default: Hello,'), /hero has a default, which a mapping cannot have/],
        ['an ambiguous text without a type', NAMED, cmsWith('Image, type: string', 'Image'), /image\.type is not set, expected "string"/],
        ['an ambiguous text of one page type', NAMED, cmsWith('Customer, type: string', 'Customer'), /stacks\.title\.type is not set/],
        ['a typed mapping', NAMED, cmsWith('label: Hero,', 'label: Hero, type: string,'), /hero\.type is "string", expected none/],
        ['a named field nobody declares', NAMED, cmsWith('hero: {', 'heros: {'), /declares the field "hero"/],
        ['an undeclared key', KEYS, postWith('order: 1', 'order: 1\nrank: 2'), /first\.md: rank is not declared/],
        ['a marker with another value', KEYS, { 'pages/stacks/anna.md': '---\ntype: other\ntitle: Anna\n---\n' }, /type is not declared/],
        ['a mapping that is a text', KEYS, { 'pages/index.md': '---\nlayout: pages/home.pug\nhero: Hello\n---\n' }, /hero is "Hello", expected a mapping/],
        ['a text field with a number', KEYS, postWith('title: First', 'title: 1'), /title is 1, which does not fit a field without a type/],
        ['a text field with a date', KEYS, postWith('title: First', 'title: 2026-01-02'), /title is "2026-01-02", which does not fit/],
        ['an empty value', KEYS, postWith('title: First', 'title:'), /title is null/],
        ['a typed text with a list', KEYS, postWith('/images/a.jpg?focus=62,85', '[a, b]'), /image is \["a","b"\], which does not fit type string/],
        ['a quoted date', KEYS, postWith('2026-01-02', '"2026-01-02"'), /date is "2026-01-02", which does not fit type date/],
        ['a date with a time', KEYS, postWith('2026-01-02', '2026-01-02T10:00:00Z'), /does not fit type date/],
        ['a boolean as text', KEYS, postWith('draft: false', 'draft: "false"'), /does not fit type boolean/],
        ['a fraction', KEYS, postWith('order: 1', 'order: 1.5'), /order is 1\.5, which does not fit type number: expected a whole number/],
        ['a list as text', KEYS, postWith('[one, two]', 'one, two'), /does not fit type list/],
        ['a list with a number', KEYS, postWith('[one, two]', '[one, 2]'), /does not fit type list/],
        ['a list of objects with a text', KEYS, postWith('- { label: Weight, value: 2 kg }', '- Weight'), /does not fit type list_of_objects/],
        ['an undeclared entry key', KEYS, postWith('value: 2 kg', 'value: 2 kg, unit: kg'), /entry key "unit"/],
    ])('names %s', (_what, name, files, message) => {
        const problems = problemsOf(name, optionsFor(starter(files)))
        expect(problems).toEqual([expect.stringMatching(message)])
    })

    it.each([
        ['type: boolean, default: true', 'type: boolean, default: false'],
        ['type: string, help', 'type: string, default: /images/a.jpg, help'],
        ['type: date', 'type: date, default: 2026-12-24'],
        ['type: number', 'type: number, default: 0'],
        ['type: list }', 'type: list, default: [news, garden] }'],
        ['Customer, type: string', 'Customer, type: string, default: ""'],
    ])('takes a default that fits: %s -> %s', (from, to) => {
        const options = optionsFor(starter(cmsWith(from, to)))
        for (const { name, check } of cmsCases(options)) expect(check(), name).toEqual([])
    })

    it('leaves a default of an unknown type to the case of the types', () => {
        const options = optionsFor(starter(cmsWith('type: boolean', 'type: bool')))
        expect(problemsOf(DEFAULTS, options)).toEqual([])
        expect(problemsOf(LABELS, options)).toHaveLength(1)
    })

    it('names a file that types pages by folder only', () => {
        const root = starter({
            'config/cms.yaml': `${CMS.split('    pages/home.pug:')[0]}    ${CMS.slice(CMS.indexOf('folder:pages/stacks'))}`,
        })
        expect(problemsOf(VIEWS, optionsFor(root))).toEqual([expect.stringMatching(/declares no layout/)])
    })

    it('opens new pages nowhere by default, and needs no list page unless told', () => {
        const { folders, listLayout, ...options } = optionsFor(starter({ 'pages/posts/index.md': null }))
        expect(listLayout).toBe('pages/list.pug')
        expect(problemsOf(FOLDERS, { ...options, folders })).toEqual([])
        expect(problemsOf(FOLDERS, options)).toEqual([expect.stringMatching(/folder is "posts", expected none/)])
    })

    it('names the page whose frontmatter is not valid YAML', () => {
        const root = starter(postWith('order: 1', 'order: 1\norder: 2'))
        expect(() => problemsOf(KEYS, optionsFor(root))).toThrow(/first\.md is not valid YAML/)
    })

    it.each([
        ['file', 'config/cms.yaml'],
        ['file', '/no/such/cms.yaml'],
        ['pages', 'pages'],
        ['pages', {}],
        ['pages', { 'index.md': import.meta.filename }],
        ['pages', { 'pages/index.md': '/no/such/index.md' }],
        ['views', []],
        ['views', ['/no/such/views']],
        ['folders', { 'pages/post.pug': '../posts' }],
        ['folders', ['posts']],
        ['listLayout', ''],
        ['stringFields', 'image'],
        ['untypedMappings', [1]],
        ['markers', ['type']],
    ])('refuses a wrong %s option: %j', (option, value) => {
        expect(() => cmsCases({ ...optionsFor(starter()), [option]: value }))
            .toThrow(new RegExp(`^cmsSuite\\(\\{ ${option} \\}\\) expects`))
    })
})

// A stand-in CLI whose build does what `public.json` says for a build with
// and without config/cms.yaml, and counts its runs.
const FAKE_CLI = `import fs from 'node:fs'
const has = fs.existsSync('config/cms.yaml')
const plan = JSON.parse(fs.readFileSync('plan.json', 'utf-8'))[has ? 'with' : 'without']
fs.appendFileSync('runs.txt', has ? 'with ' : 'without ')
if (plan === null) { console.error('build broke'); process.exit(1) }
fs.rmSync('public', { recursive: true, force: true })
fs.mkdirSync('public/config', { recursive: true })
for (const [name, text] of Object.entries(plan.files)) fs.writeFileSync('public/' + name, text)
if (plan.restores) fs.writeFileSync('config/cms.yaml', 'new')
`

describe('expectSameBuildWithout', () => {
    const FILE = 'config/cms.yaml'
    const same = { files: { 'index.html': '<h1>', 'b.css': 'a{}' } }
    const site = (plan) => writeFiles(tempDir('nera-cms-site-'), {
        [FILE]: CMS,
        'plan.json': JSON.stringify({ with: same, without: same, ...plan }),
        'node_modules/@nera-static/nera/package.json': JSON.stringify({ type: 'module', bin: { nera: 'nera.js' } }),
        'node_modules/@nera-static/nera/nera.js': FAKE_CLI,
    })
    const readSite = (root, file) => fs.readFileSync(path.join(root, file), 'utf-8')

    it('builds with and without the file, returns what was published and puts the file back', async () => {
        const root = site()
        await expect(expectSameBuildWithout(root, FILE)).resolves.toEqual(['b.css', 'index.html'])
        expect(readSite(root, 'runs.txt')).toBe('with without ')
        expect(readSite(root, FILE)).toBe(CMS)
    })

    it.each([
        ['a changed file', { without: { files: { ...same.files, 'b.css': 'b{}' } } }, /Published differently without config\/cms\.yaml[\s\S]*b\.css/],
        ['a missing file', { without: { files: { 'index.html': '<h1>' } } }, /Published differently[\s\S]*b\.css/],
        ['an added file', { without: { files: { ...same.files, 'c.txt': '' } } }, /Published differently[\s\S]*c\.txt/],
        ['a published copy', Object.fromEntries(['with', 'without'].map((key) => [key, { files: { 'config/cms.yaml': 'x' } }])), /A file named like config\/cms\.yaml is published/],
        ['a build that writes the file', { without: { ...same, restores: true } }, /wrote config\/cms\.yaml itself/],
        ['a build that breaks without it', { without: null }, /exited 1\.[\s\S]*build broke/],
        ['a build that breaks with it', { with: null }, /exited 1\.[\s\S]*build broke/],
        ['a build that publishes nothing', { with: { files: {} } }, /published no file/],
    ])('fails on %s and puts the file back', async (_what, plan, message) => {
        const root = site(plan)
        await expect(expectSameBuildWithout(root, FILE)).rejects.toThrow(message)
        expect(readSite(root, FILE)).toBe(CMS)
    })

    it('runs the CLI of the given root', async () => {
        const root = site()
        const repo = tempDir('nera-cms-repo-')
        fs.renameSync(path.join(root, 'node_modules'), path.join(repo, 'node_modules'))
        await expect(expectSameBuildWithout(root, FILE, { root: repo })).resolves.toContain('index.html')
    })

    it.each([
        ['a relative site', 'site', FILE],
        ['a missing file', import.meta.dirname, 'config/none.yaml'],
        ['a path outside the site', import.meta.dirname, '../package.json'],
        ['a folder', path.resolve(import.meta.dirname, '..'), 'src'],
    ])('refuses %s', async (_what, root, file) => {
        await expect(expectSameBuildWithout(root, file)).rejects
            .toThrow(/^expectSameBuildWithout\(site, file\) expects/)
    })
})
