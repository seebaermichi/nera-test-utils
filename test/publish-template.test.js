import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { publishTemplateCases, publishTemplateSuite } from '../src/publish-template.js'
import { tempDir, writeFiles } from '../src/files.js'

const ROOT = path.resolve(import.meta.dirname, '..')

const TEMPLATES = ['a.pug', 'partials/b.pug']
const ASSET = { from: 'views/client.js', to: 'js/client.js' }

// The bin of a well-behaved plugin, as the fleet writes it. `force` and the
// published templates are swapped out by the failing variants below.
const goodBin = ({ force = 'process.argv.includes(\'--force\')', templateFiles = TEMPLATES } = {}) => `
import path from 'node:path'
import { publishAsset, publishTemplates } from '@nera-static/plugin-utils'

const sourceDir = path.resolve(import.meta.dirname, '../views')
const force = ${force}
const ok = publishTemplates({
    pluginName: 'plugin-probe',
    sourceDir,
    templateFiles: ${JSON.stringify(templateFiles)},
    force,
})
    && publishAsset({ sourceFile: path.join(sourceDir, 'client.js'), targetPath: 'js/client.js', force })
process.exit(ok ? 0 : 1)
`

// A hand-rolled bin that copies into the root views/ and assets/ without
// checking the project or honouring an existing copy.
const NAIVE_BIN = `
import fs from 'node:fs'
import path from 'node:path'

const views = path.resolve(import.meta.dirname, '../views')
const copies = [
    ['a.pug', 'views/vendor/plugin-probe/a.pug'],
    ['partials/b.pug', 'views/vendor/plugin-probe/partials/b.pug'],
    ['client.js', 'assets/js/client.js'],
]
for (const [from, to] of copies) {
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(path.join(views, from), to)
}
`

// A temp plugin repo with two templates, a client script and the given bin,
// linked to this package's node_modules for @nera-static/plugin-utils.
function plugin(bin = goodBin()) {
    const root = writeFiles(tempDir('nera-publish-plugin-'), {
        'package.json': JSON.stringify({ name: '@nera-static/plugin-probe', type: 'module' }),
        'views/a.pug': 'p a\n',
        'views/partials/b.pug': 'p b\n',
        'views/client.js': 'console.log(\'client\')\n',
        'bin/publish-template.js': bin,
    })
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir')
    return root
}

const options = (root, extra = {}) => ({ root, pluginName: 'plugin-probe', templates: TEMPLATES, assets: [ASSET], ...extra })

// Every case's problems, by case name.
const problemsOf = (opts) => Object.fromEntries(publishTemplateCases(opts).map(({ name, check }) => [name, check()]))

// The suite itself, on a plugin that passes every case.
publishTemplateSuite(options(plugin()))

describe('publishTemplateCases', () => {
    it('generates the five template cases and three per asset, in order', () => {
        expect(publishTemplateCases(options(plugin())).map(({ name }) => name)).toEqual([
            'publishes every template to views/vendor/plugin-probe',
            'skips existing templates without --force',
            'overwrites existing templates with --force',
            'refuses to publish outside a Nera project',
            'publishes into theme/ on a themed site',
            'copies views/client.js to assets/js/client.js',
            'skips an existing assets/js/client.js',
            'overwrites assets/js/client.js with --force',
        ])
        expect(publishTemplateCases(options(plugin(), { assets: undefined }))).toHaveLength(5)
    })

    it('finds no problem in a plugin that publishes through plugin-utils', () => {
        for (const problems of Object.values(problemsOf(options(plugin())))) expect(problems).toEqual([])
    })

    it('reports a bin that ignores --force in both --force cases', () => {
        const problems = problemsOf(options(plugin(goodBin({ force: 'false' }))))

        expect(problems['overwrites existing templates with --force']).toEqual([
            'views/vendor/plugin-probe/a.pug does not hold views/a.pug with --force over an edited copy. ' +
                'bin/publish-template.js must copy the file unchanged.',
            expect.stringMatching(/^views\/vendor\/plugin-probe\/partials\/b\.pug does not hold/),
        ])
        expect(problems['overwrites assets/js/client.js with --force']).toEqual([
            expect.stringMatching(/^assets\/js\/client\.js does not hold views\/client\.js/),
        ])
        expect(problems['skips existing templates without --force']).toEqual([])
    })

    it('reports a bin that always overwrites in both skip cases', () => {
        const problems = problemsOf(options(plugin(goodBin({ force: 'true' }))))

        expect(problems['skips existing templates without --force']).toEqual([
            expect.stringMatching(
                '^views/vendor/plugin-probe/a\\.pug was overwritten or removed without --force, ' +
                    'so the site\'s edits are lost\\. Publish over an existing copy only when --force is given',
            ),
            expect.stringMatching(/^views\/vendor\/plugin-probe\/partials\/b\.pug was overwritten or removed/),
        ])
        expect(problems['skips an existing assets/js/client.js']).toEqual([
            expect.stringMatching(/^assets\/js\/client\.js was overwritten or removed without --force.*publishAsset/),
        ])
        expect(problems['overwrites existing templates with --force']).toEqual([])
    })

    it('reports a hand-rolled bin outside a project and on a themed site', () => {
        const problems = problemsOf(options(plugin(NAIVE_BIN)))

        expect(problems['refuses to publish outside a Nera project']).toEqual([
            expect.stringMatching(/exited 0\.[\s\S]*Expected a non-zero exit outside a Nera project/),
            'bin/publish-template.js wrote assets/js/client.js, views/vendor/plugin-probe/a.pug, views/vendor/plugin-probe/partials/b.pug outside a Nera project. Check the project before copying anything.',
        ])
        const themed = problems['publishes into theme/ on a themed site']
        expect(themed).toContainEqual(expect.stringMatching(
            '^theme/views/vendor/plugin-probe/a\\.pug was not published on a themed site \\(a theme/ folder\\); ' +
                'resolve the folder with plugin-utils >= 1\\.5\\.0',
        ))
        expect(themed).toContainEqual(expect.stringMatching(/^theme\/assets\/js\/client\.js was not published/))
        expect(themed.at(-1)).toMatch(new RegExp(
            '^bin/publish-template\\.js wrote assets/js/client\\.js, views/vendor/plugin-probe/a\\.pug, ' +
                'views/vendor/plugin-probe/partials/b\\.pug into the root folders on a themed site',
        ))
        expect(problems['publishes every template to views/vendor/plugin-probe']).toEqual([])
    })

    it('reports a template the bin does not publish, and a listed one that does not exist', () => {
        const missing = problemsOf(options(plugin(goodBin({ templateFiles: ['a.pug'] }))))
        expect(missing['publishes every template to views/vendor/plugin-probe']).toEqual([
            'views/vendor/plugin-probe/partials/b.pug was not published in a Nera project. bin/publish-template.js must copy views/partials/b.pug there.',
        ])

        const root = plugin()
        const unknown = problemsOf(options(root, { templates: ['a.pug', 'c.pug'] }))
        expect(unknown['publishes every template to views/vendor/plugin-probe']).toEqual([
            `${path.join(root, 'views/c.pug')} does not exist, yet the suite lists it. Ship the file in the package, or remove it from the suite's templates/assets.`,
        ])
    })

    it('reports a failing bin with its exit code and output', () => {
        const problems = problemsOf(options(plugin('console.error(\'boom\')\nprocess.exit(2)\n')))

        expect(problems['publishes every template to views/vendor/plugin-probe'][0]).toMatch(/^node bin\/publish-template\.js in .+ exited 2\.\n--- stdout\n\n--- stderr\nboom\n\nExpected exit 0 in a Nera project; fix what the output names\.$/)
        expect(problems['refuses to publish outside a Nera project']).toEqual([])
    })

    it('runs another bin when { bin } names it', () => {
        const root = plugin()
        fs.renameSync(path.join(root, 'bin/publish-template.js'), path.join(root, 'bin/publish.js'))

        for (const problems of Object.values(problemsOf(options(root, { bin: 'bin/publish.js' })))) expect(problems).toEqual([])
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        const root = plugin()

        expect(() => publishTemplateCases(options('plugin'))).toThrow(/expects the absolute path of the plugin repo.*import\.meta\.dirname/)
        expect(() => publishTemplateCases(options(root, { pluginName: 'vendor/plugin-probe' })))
            .toThrow(/expects the vendor folder name, e\.g\. 'plugin-search'/)
        expect(() => publishTemplateCases(options(root, { templates: [] })))
            .toThrow(/non-empty array of paths relative to views\//)
        expect(() => publishTemplateCases(options(root, { templates: ['../a.pug'] }))).toThrow(/non-empty array of paths relative to views\//)
        expect(() => publishTemplateCases(options(root, { assets: [{ from: 'views/client.js' }] }))).toThrow(/expects an array of \{ from, to \}/)
        expect(() => publishTemplateCases(options(root, { bin: 'bin/missing.js' }))).toThrow(`the bin ${path.join(root, 'bin/missing.js')} does not exist`)
    })
})
