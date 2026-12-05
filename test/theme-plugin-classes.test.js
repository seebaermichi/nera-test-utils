import { describe, expect, it } from 'vitest'
import { pluginClassesCases, pluginClassesSuite } from '../src/theme/plugin-classes.js'
import { tempDir, writeFiles } from '../src/files.js'

const NAV_INDEX = `export function getAppData({ app }) {
    const navBlock = (app.nav && app.nav.navClass) || 'nav'
    return { ...app, items: [\`\${navBlock}__item\`] }
}
`
const pkg = (name, version) => JSON.stringify({ name, version })

// A theme repo whose node_modules holds two plugins, as npm installs them.
const theme = (files = {}) => writeFiles(tempDir('nera-plugin-classes-'), {
    'package.json': pkg('demo-theme', '1.0.0'),
    'node_modules/@nera-static/plugin-tags/package.json': pkg('@nera-static/plugin-tags', '3.4.2'),
    'node_modules/@nera-static/plugin-tags/views/tag-cloud.pug': 'ul.tag-cloud\n  li.tag-cloud__item\n',
    'node_modules/@nera-static/plugin-tags/node_modules/dep/index.js': 'export const x = \'tag-cloud__hidden\'\n',
    'node_modules/@nera-static/plugin-navigation/package.json': pkg('@nera-static/plugin-navigation', '3.1.0'),
    'node_modules/@nera-static/plugin-navigation/index.js': NAV_INDEX,
    'node_modules/@nera-static/plugin-navigation/README.md': 'nav__readme-only\n',
    ...files,
})

const PLUGINS = {
    '@nera-static/plugin-tags': { range: '^3.4.1', classes: ['tag-cloud', 'tag-cloud__item'] },
    '@nera-static/plugin-navigation': { range: '^3.1.0', classes: ['nav', 'nav__item'] },
}
const COMPUTED = {
    nav: /navBlock = \(app\.nav && app\.nav\.navClass\) \|\| 'nav'/,
    nav__item: /`\$\{navBlock\}__item`/,
}
const options = (extra = {}) => ({ root: theme(), plugins: PLUGINS, computed: COMPUTED, ...extra })
const problemsOf = (opts) => Object.fromEntries(pluginClassesCases(opts).map(({ name, check }) => [name, check()]))
const TAGS_FLOOR = '@nera-static/plugin-tags: installed at the peer floor 3.4.1'
const TAGS_CLASSES = '@nera-static/plugin-tags: every class the theme styles is in the package'
const NAV_FLOOR = '@nera-static/plugin-navigation: installed at the peer floor 3.1.0'
const NAV_CLASSES = '@nera-static/plugin-navigation: every class the theme styles is in the package'

// The suite itself, on installed plugins that pass every case.
pluginClassesSuite(options())

describe('pluginClassesCases', () => {
    it('generates the floor case and the classes case per plugin', () => {
        expect(pluginClassesCases(options()).map(({ name }) => name)).toEqual([
            TAGS_FLOOR, TAGS_CLASSES, NAV_FLOOR, NAV_CLASSES,
        ])
    })

    it('finds no problem in plugins installed at their floor that render every class', () => {
        for (const problems of Object.values(problemsOf(options()))) expect(problems).toEqual([])
    })

    it('reports a plugin installed off the minor of its floor, or below the floor\'s patch', () => {
        for (const version of ['3.5.0', '4.4.1', '3.4.0', '3.4.1-beta.1']) {
            const root = theme({ 'node_modules/@nera-static/plugin-tags/package.json': pkg('@nera-static/plugin-tags', version) })
            expect(problemsOf(options({ root }))[TAGS_FLOOR], version).toEqual([
                `@nera-static/plugin-tags is installed at ${version}, not at its peer floor 3.4.1 ` +
                    '(any patch from it). Pin the devDependency to the floor, ' +
                    'so the test reads the classes the theme promises to support.',
            ])
        }
    })

    it('reports a plugin that is not installed in both cases', () => {
        const root = theme({ 'node_modules/@nera-static/plugin-tags/package.json': null, 'node_modules/@nera-static/plugin-tags/views/tag-cloud.pug': null, 'node_modules/@nera-static/plugin-tags/node_modules/dep/index.js': null })
        const problems = problemsOf(options({ root }))
        expect(problems[TAGS_FLOOR]).toEqual([
            expect.stringMatching(
                '^@nera-static/plugin-tags is not installed: .*package\\.json does not exist\\. ' +
                    'Add it as a devDependency at its peer floor',
            ),
        ])
        const gone = problemsOf(options({ plugins: { ...PLUGINS, '@nera-static/plugin-search': { range: '^2.4.0', classes: ['search'] } } }))
        expect(gone['@nera-static/plugin-search: every class the theme styles is in the package']).toEqual([expect.stringMatching(/^@nera-static\/plugin-search is not installed: .*plugin-search does not exist\./)])
    })

    it('reports a class the package lacks, one only in its own node_modules or a non-source file, and a part of a longer name', () => {
        const plugins = {
            '@nera-static/plugin-tags': { range: '^3.4.1', classes: ['tag-cloud', 'tag-cloud__hidden', 'tag-cloud__it'] },
            '@nera-static/plugin-navigation': { range: '^3.1.0', classes: ['nav', 'nav__item', 'nav__readme-only'] },
        }
        const problems = problemsOf(options({ plugins }))
        expect(problems[TAGS_CLASSES]).toEqual([
            '@nera-static/plugin-tags has no class tag-cloud__hidden in its .pug/.js/.css files. Stop styling it, or raise the peer floor to a version that renders it.',
            '@nera-static/plugin-tags has no class tag-cloud__it in its .pug/.js/.css files. Stop styling it, or raise the peer floor to a version that renders it.',
        ])
        expect(problems[NAV_CLASSES]).toEqual([expect.stringMatching(/no class nav__readme-only in its/)])
    })

    it('reports a computed class whose source changed', () => {
        const root = theme({ 'node_modules/@nera-static/plugin-navigation/index.js': NAV_INDEX.replace('__item', '-item') })
        expect(problemsOf(options({ root }))[NAV_CLASSES]).toEqual([
            '@nera-static/plugin-navigation: no source matches /`\\$\\{navBlock\\}__item`/, which builds nav__item. The plugin changed how it builds the class; update { computed }, or stop styling it.',
        ])
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => pluginClassesCases(options({ root: './theme' }))).toThrow(/pluginClassesSuite\(\{ root \}\) expects the absolute path of the theme repo/)
        for (const plugins of [undefined, {}, []]) {
            expect(() => pluginClassesCases(options({ plugins })))
                .toThrow(/pluginClassesSuite\(\{ plugins \}\) expects the plugins the theme styles/)
        }
        expect(() => pluginClassesCases(options({ plugins: { 'Plugin Tags': PLUGINS['@nera-static/plugin-tags'] } }))).toThrow(/expects package names as keys/)
        for (const range of ['3.4.1', '>=3.4.1', '^3.4']) {
            expect(() => pluginClassesCases(options({ plugins: { '@nera-static/plugin-tags': { range, classes: ['tag-cloud'] } } }))).toThrow(/@nera-static\/plugin-tags expects \{ range, classes \} with a caret peer floor/)
        }
        expect(() => pluginClassesCases(options({ plugins: { '@nera-static/plugin-tags': { range: '^3.4.1', classes: [] } } }))).toThrow(/plugin-tags\.classes expects a non-empty array of class names/)
        expect(() => pluginClassesCases(options({ computed: { nav: 'nav' } }))).toThrow(/pluginClassesSuite\(\{ computed \}\) expects the classes a plugin builds at render time/)
        expect(() => pluginClassesCases(options({ computed: { ...COMPUTED, 'nav--list': /x/ } }))).toThrow(/pluginClassesSuite\(\{ computed \}\) lists nav--list, which no plugin's classes list/)
    })
})
