import { describe, expect, it } from 'vitest'
import { contractCases, contractSuite } from '../src/theme/contract.js'
import { tempDir, writeFiles } from '../src/files.js'

const LAYOUT = `doctype html
html(lang=pageLang(meta, app))
  head
    block head
  body
    a.skip-link(href='#main')= t('Skip to content')
    block main
      main.site-main
        != content
`
const HELPERS = `-
    function pageLang(meta, app) { return meta.lang || app.lang }
    function hrefFor(page) { return page.meta.href }
- const themeDemo = { tones: ['red', 'blue'] }
`
const HOME = `extends ../layouts/layout.pug

block main
  main.site-main
    h1.page__title= meta.title
    each tone in themeDemo.tones
      div(class=\`card__cover--\${tone}\`)
    if String(content || '').trim()
      != content
`
const SEAM = '//- head-extra: a site overrides this file to add to <head>.\n'
const CONFIG = `label: Demo
extra_css: []
tokens:
    color:
        bg: '#ffffff'
        text: '#111111'
    size:
        base: 1rem
`
const CSS = '.skip-link { color: red; }\n.page__title { margin: 0; }\n'

const theme = (files = {}) => writeFiles(tempDir('nera-contract-'), {
    'views/layouts/layout.pug': LAYOUT,
    'views/partials/helpers.pug': HELPERS,
    'views/partials/head-extra.pug': SEAM,
    'views/partials/tag-overview.pug': 'ul.tag-overview\n',
    'views/pages/home.pug': HOME,
    'config/theme.yaml': CONFIG,
    'assets/css/theme.css': CSS,
    ...files,
})

const options = (extra = {}) => ({
    root: theme(),
    views: ['layouts/layout.pug', 'partials/helpers.pug'],
    seams: ['partials/head-extra.pug', 'partials/tag-overview.pug'],
    filledSeams: ['partials/tag-overview.pug'],
    withdrawnSeams: ['partials/hero-media.pug'],
    pageTypes: ['pages/home.pug'],
    blocks: ['head', 'main'],
    helpers: ['pageLang', 'hrefFor'],
    globals: ['themeDemo'],
    keys: ['label', 'extra_css', 'tokens'],
    tokens: { color: ['bg', 'text'], size: ['base'] },
    values: { label: 'Demo', extra_css: [], 'tokens.color': { bg: '#ffffff', text: '#111111' }, 'tokens.size.base': /rem$/ },
    tKeys: ['Skip to content'],
    classes: ['skip-link', 'site-main', 'page__title', 'card__cover--red', 'card__cover--blue'],
    computedClasses: { 'card__cover--red': ['card__cover--${', '\'red\''], 'card__cover--blue': ['card__cover--${', /'blue'/] },
    absentClasses: ['post-nav'],
    pluginData: ['tagLinks', 'nav'],
    contentOutputOnly: true,
    ...extra,
})
const problemsOf = (opts) => Object.fromEntries(contractCases(opts).map(({ name, check }) => [name, check()]))
const VIEWS = 'ships every view and partial'
const SEAMS = 'ships every seam empty, and no withdrawn seam'
const PAGES = 'ships every page type, each extending the layout and filling block main'
const BLOCKS = 'defines every block in views/layouts/layout.pug'
const HELPERS_CASE = 'defines the helpers and no other top-level name than themeDemo'
const VENDOR = 'ships no views/vendor/'
const KEYS = 'declares every key and token in config/theme.yaml'
const VALUES = 'keeps the defaults of config/theme.yaml'
const CLASSES = 'uses every public class in views/'
const ABSENT = 'uses no class it leaves out, in views/ or assets/css/theme.css'
const DATA = 'reads no plugin data'
const CONTENT = 'outputs content without parsing it'
const T_KEYS = 'passes every UI string through t()'

// The suite itself, on a theme that passes every case.
contractSuite(options())

describe('contractCases', () => {
    it('generates every case, the optional ones only with their option', () => {
        expect(contractCases(options()).map(({ name }) => name)).toEqual([
            VIEWS, SEAMS, PAGES, BLOCKS, HELPERS_CASE, VENDOR, KEYS, VALUES, CLASSES, ABSENT, DATA, CONTENT, T_KEYS,
        ])
        const bare = options({ filledSeams: undefined, withdrawnSeams: undefined, globals: undefined, values: undefined, computedClasses: undefined, absentClasses: undefined, pluginData: undefined, contentOutputOnly: undefined, classes: ['skip-link'] })
        expect(contractCases(bare).map(({ name }) => name)).toEqual([VIEWS, 'ships every seam empty', PAGES, BLOCKS, 'defines the helpers and no other top-level name than them', VENDOR, KEYS, CLASSES, T_KEYS])
    })

    it('finds no problem in a theme that keeps its contract', () => {
        for (const problems of Object.values(problemsOf(options()))) expect(problems).toEqual([])
    })

    it('reports a missing view, a seam with markup, a missing seam and a withdrawn one', () => {
        const root = theme({ 'views/partials/helpers.pug': null, 'views/partials/head-extra.pug': `${SEAM}  link(rel='x')\n`, 'views/partials/hero-media.pug': SEAM })
        const problems = problemsOf(options({ root, seams: ['partials/head-extra.pug', 'partials/tag-overview.pug', 'partials/nav-main.pug'] }))
        expect(problems[VIEWS]).toEqual(['views/partials/helpers.pug does not exist. Ship it, or drop it from the contractSuite options.'])
        expect(problems[SEAMS]).toEqual([
            'views/partials/nav-main.pug does not exist. Ship it, or drop it from the contractSuite options.',
            'views/partials/head-extra.pug holds markup ("link(rel=\'x\')"). A seam ships empty, with //- comments only; list it under { filledSeams } if its default is contract.',
            'views/partials/hero-media.pug exists, but the seam was withdrawn. Remove it.',
        ])
        expect(problemsOf(options({ filledSeams: [] }))[SEAMS]).toEqual([
            expect.stringMatching(/^views\/partials\/tag-overview\.pug holds markup \("ul\.tag-overview"\)/),
        ])
    })

    it('reports a page type that is missing, does not extend the layout or does not fill block main, and accepts a root-absolute extends', () => {
        const root = theme({ 'views/pages/post.pug': 'extends ../layouts/other.pug\n\nblock content\n', 'views/pages/tag.pug': HOME.replace('extends ../layouts/layout.pug', 'extends /layouts/layout.pug') })
        expect(problemsOf(options({ root, pageTypes: ['pages/home.pug', 'pages/post.pug', 'pages/tag.pug', 'pages/archive.pug'] }))[PAGES]).toEqual([
            'views/pages/archive.pug does not exist. Ship it, or drop it from the contractSuite options.',
            'views/pages/post.pug does not extend the layout. Start it with: extends ../layouts/layout.pug',
            'views/pages/post.pug does not fill block main. Put the page\'s markup under: block main',
        ])
    })

    it('reports a block the layout lacks, and a missing layout', () => {
        expect(problemsOf(options({ blocks: ['head', 'main', 'footer'] }))[BLOCKS]).toEqual(['views/layouts/layout.pug does not define block footer. Add a line: block footer'])
        expect(problemsOf(options({ root: theme({ 'views/layouts/layout.pug': null }) }))[BLOCKS]).toEqual([expect.stringMatching(/layouts\/layout\.pug does not exist\. Ship it in views\//)])
    })

    it('reports a missing helper and a top-level name that is neither helper nor global', () => {
        const root = theme({ 'views/partials/header.pug': '- const stray = 1\nheader\n' })
        expect(problemsOf(options({ root, helpers: ['pageLang', 'hrefFor', 'isoDate'] }))[HELPERS_CASE]).toEqual([
            'views/partials/helpers.pug does not define function isoDate(…). Define it there.',
            'views/ declares the top-level name stray, which is neither a helper nor one of { globals } (themeDemo). Scope it inside the theme\'s global object, or list it.',
        ])
        expect(problemsOf(options({ globals: [] }))['defines the helpers and no other top-level name than them']).toEqual([expect.stringMatching(/top-level name themeDemo, .*\(none\)/)])
    })

    it('reports views/vendor/', () => {
        expect(problemsOf(options({ root: theme({ 'views/vendor/plugin-tags/x.pug': 'p\n' }) }))[VENDOR]).toEqual([expect.stringMatching(/^views\/vendor\/ exists\. A theme ships no plugin views/)])
    })

    it('reports a missing key, a missing or extra token, and a token default that is no clean scalar', () => {
        const config = 'label: Demo\ntokens:\n    color:\n        bg: "#fff}"\n        link: blue\n        text: ""\n'
        expect(problemsOf(options({ root: theme({ 'config/theme.yaml': config }) }))[KEYS]).toEqual([
            'config/theme.yaml has no key extra_css. Declare it with its default.',
            'config/theme.yaml declares tokens.color.link, which the contract does not list. Remove it, or add it to { tokens }.',
            'config/theme.yaml: tokens.color.bg is "#fff}". A token\'s default is a non-empty string or number without < > { } ;.',
            'config/theme.yaml: tokens.color.text is "". A token\'s default is a non-empty string or number without < > { } ;.',
            'config/theme.yaml has no token group tokens.size. Declare base under it.',
        ])
        expect(problemsOf(options({ tokens: { color: ['bg', 'text', 'focus'], size: ['base'] } }))[KEYS]).toEqual(['config/theme.yaml has no token tokens.color.focus. Declare it with its default.'])
        expect(problemsOf(options({ root: theme({ 'config/theme.yaml': null }) }))[KEYS]).toEqual([expect.stringMatching(/config\/theme\.yaml does not exist\. Pass the theme's config file as \{ config \}/)])
        expect(problemsOf(options({ root: theme({ 'config/theme.yaml': '- a\n' }) }))[KEYS]).toEqual(['config/theme.yaml is not a mapping. Declare the theme\'s keys and tokens in it.'])
    })

    it('reports a default that differs from its value or does not match its RegExp', () => {
        const problems = problemsOf(options({ values: { label: 'Stack', extra_css: [], 'tokens.size.base': /px$/, 'blog.home_posts': 6 } }))[VALUES]
        expect(problems).toEqual([
            'config/theme.yaml: label is "Demo", expected "Stack". Restore the theme\'s default.',
            'config/theme.yaml: tokens.size.base is "1rem", expected a value matching /px$/. Restore the theme\'s default.',
            'config/theme.yaml: blog.home_posts is undefined, expected 6. Restore the theme\'s default.',
        ])
    })

    it('reports a public class views/ never uses, and a computed class whose source is gone', () => {
        const root = theme({ 'views/pages/home.pug': HOME.replace('h1.page__title', 'h1.page__titles'), 'views/partials/helpers.pug': HELPERS.replace('\'red\', ', '') })
        expect(problemsOf(options({ root }))[CLASSES]).toEqual([
            'views/ never uses the public class page__title. Render it (.page__title or \'page__title\'), or drop it from { classes } with a major release.',
            'views/ lacks "\'red\'", the source that builds the computed class card__cover--red. Restore it, or update { computedClasses }.',
        ])
    })

    it('reports an absent class rendered in views/ or styled, but not one in a comment', () => {
        const root = theme({ 'views/partials/footer.pug': '//- no .post-nav here\nnav.post-nav\n', 'assets/css/theme.css': `${CSS}.post-nav { gap: 0; }\n` })
        expect(problemsOf(options({ root }))[ABSENT]).toEqual([
            'views/ renders post-nav, a class the theme leaves out. Remove it from the markup.',
            'assets/css/theme.css styles .post-nav, a class the theme leaves out. Remove the rule.',
        ])
        expect(problemsOf(options({ root: theme({ 'views/partials/footer.pug': '// .post-nav was withdrawn\n' }) }))[ABSENT]).toEqual([])
        expect(problemsOf(options({ root: theme({ 'assets/css/theme.css': null }) }))[ABSENT]).toEqual([expect.stringMatching(/theme\.css does not exist\. Pass the theme's stylesheet as \{ css \}/)])
    })

    it('reports plugin data a view reads, comment lines aside', () => {
        const root = theme({ 'views/partials/post-tags.pug': '//- meta.nav is the plugin\'s\neach tag in meta.tagLinks\n  a= tag\n' })
        expect(problemsOf(options({ root }))[DATA]).toEqual(['views/ reads tagLinks, a plugin\'s data. A theme renders plugin output through its seams only; read nothing a plugin writes.'])
    })

    it('reports content that is parsed, and views that never output it', () => {
        const root = theme({ 'views/partials/excerpt.pug': 'p= content.slice(0, 100)\n' })
        expect(problemsOf(options({ root }))[CONTENT]).toEqual(['views/ uses content in "p= content.slice(0, 100)". Only output it (!= content) or test it (if String(content || \'\').trim()); never parse it.'])
        const silent = theme({ 'views/layouts/layout.pug': LAYOUT.replace('        != content\n', ''), 'views/pages/home.pug': 'extends ../layouts/layout.pug\n\nblock main\n  h1.page__title\n' })
        expect(problemsOf(options({ root: silent }))[CONTENT]).toEqual(['views/ never outputs content. The layout or a page type must render it with: != content'])
    })

    it('reports a UI string key never passed through t()', () => {
        expect(problemsOf(options({ tKeys: ['Skip to content', 'Read more'] }))[T_KEYS]).toEqual(['views/ never calls t(\'Read more\'). Pass the UI string through t() with exactly this key.'])
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => contractCases(options({ root: 'theme' }))).toThrow(/contractSuite\(\{ root \}\) expects the absolute path of the theme repo/)
        for (const option of ['views', 'seams', 'pageTypes']) {
            expect(() => contractCases(options({ [option]: [] }))).toThrow(new RegExp(
                `contractSuite\\(\\{ ${option} \\}\\) ` +
                    'expects a non-empty array such as \\[\'partials/header\\.pug\'\\]',
            ))
        }
        expect(() => contractCases(options({ views: ['../x.pug'] }))).toThrow(/contractSuite\(\{ views \}\) expects/)
        expect(() => contractCases(options({ withdrawnSeams: ['hero-media'] }))).toThrow(/contractSuite\(\{ withdrawnSeams \}\) expects an array/)
        expect(() => contractCases(options({ blocks: ['main block'] }))).toThrow(/contractSuite\(\{ blocks \}\) expects a non-empty array/)
        expect(() => contractCases(options({ helpers: undefined }))).toThrow(/contractSuite\(\{ helpers \}\)/)
        expect(() => contractCases(options({ globals: ['theme-demo'] }))).toThrow(/contractSuite\(\{ globals \}\) expects an array/)
        expect(() => contractCases(options({ keys: [] }))).toThrow(/contractSuite\(\{ keys \}\)/)
        expect(() => contractCases(options({ tKeys: [''] }))).toThrow(/contractSuite\(\{ tKeys \}\)/)
        expect(() => contractCases(options({ pluginData: ['meta.nav'] }))).toThrow(/contractSuite\(\{ pluginData \}\)/)
        for (const tokens of [undefined, {}, { color: [] }, { color: 'bg' }]) {
            expect(() => contractCases(options({ tokens })))
                .toThrow(/contractSuite\(\{ tokens \}\) expects the token names per group/)
        }
        expect(() => contractCases(options({ values: { 'tokens..x': 1 } }))).toThrow(/contractSuite\(\{ values \}\) expects config defaults by dotted key/)
        expect(() => contractCases(options({ computedClasses: { 'card__cover--red': [] } }))).toThrow(/contractSuite\(\{ computedClasses \}\) expects the source that builds each class/)
        expect(() => contractCases(options({ classes: [] })))
            .toThrow(/contractSuite\(\{ classes \}\) expects a non-empty array of class names/)
        expect(() => contractCases(options({ absentClasses: ['.post-nav'] }))).toThrow(/contractSuite\(\{ absentClasses \}\) expects an array of class names/)
        expect(() => contractCases(options({ layout: 'layout.html' }))).toThrow(/contractSuite\(\{ layout \}\) expects a \.pug file relative to views\//)
        expect(() => contractCases(options({ css: '/abs.css' }))).toThrow(/contractSuite\(\{ css \}\) expects a file relative to root/)
        expect(() => contractCases(options({ contentOutputOnly: 'yes' }))).toThrow(/contractSuite\(\{ contentOutputOnly \}\) expects true or false/)
        expect(() => contractCases(options({ computedClasses: { 'card__cover--green': 'card__cover--${' } }))).toThrow(/contractSuite\(\{ computedClasses \}\) lists card__cover--green, which \{ classes \} does not/)
        expect(() => contractCases(options({ filledSeams: ['partials/nav-main.pug'] }))).toThrow(/contractSuite\(\{ filledSeams \}\) lists partials\/nav-main\.pug, which \{ seams \} does not/)
    })
})
