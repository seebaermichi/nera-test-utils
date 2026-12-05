import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { getPagesData } from '@nera-static/core'
import { captureConsole } from '../src/console.js'
import { tempDir, writeFiles } from '../src/files.js'
import { frontmatter, loadCoreYaml, loadYaml, parseYaml } from '../src/yaml.js'

// What core adds to a page's frontmatter on its own (src/core.js getPagesData).
const DERIVED = ['createdAt', 'href', 'fullPath', 'dirname', 'filename']

// The frontmatter core's own build parses from `source`.
function coreFrontmatter(source) {
    const dir = writeFiles(tempDir('nera-yaml-core-'), { 'page.md': source })
    captureConsole('log')
    const [page] = getPagesData(['page.md'], dir)
    return Object.fromEntries(Object.entries(page.meta).filter(([key]) => !DERIVED.includes(key)))
}

const page = (source) => path.join(writeFiles(tempDir('nera-yaml-'), { 'page.md': source }), 'page.md')

describe('loadCoreYaml', () => {
    it('is the yaml package core itself depends on', () => {
        const core = createRequire(import.meta.url).resolve('@nera-static/core')

        expect(loadCoreYaml()).toBe(createRequire(core)('yaml'))
    })

    it('says to install core when it cannot be found', () => {
        const nowhere = path.join(tempDir('nera-yaml-'), 'index.js')

        expect(() => loadCoreYaml(nowhere)).toThrow(new RegExp(
            'yaml package of @nera-static/core, which is not installed.*' +
                'npm install --save-dev @nera-static/core',
        ))
    })
})

describe('parseYaml', () => {
    it('parses with yaml\'s defaults, as core reads config files', () => {
        expect(parseYaml('name: Test\nlang: en\nlist:\n  - a\n  - b\ndate: 2026-11-27\n')).toEqual({
            name: 'Test',
            lang: 'en',
            list: ['a', 'b'],
            date: '2026-11-27',
        })
        expect(parseYaml('')).toBeNull()
    })

    it('rejects anything but a string, pointing to loadYaml', () => {
        expect(() => parseYaml(Buffer.from('a: 1'))).toThrow(/expects a string, got object.*loadYaml\(file\)/)
    })
})

describe('loadYaml', () => {
    it('reads and parses a file', () => {
        const root = writeFiles(tempDir('nera-yaml-'), { 'config/app.yaml': 'name: Test\n' })

        expect(loadYaml(path.join(root, 'config/app.yaml'))).toEqual({ name: 'Test' })
    })

    it('names the file in a parse error', () => {
        const root = writeFiles(tempDir('nera-yaml-'), { 'broken.yaml': 'a: [1, 2\n' })
        const file = path.join(root, 'broken.yaml')

        expect(() => loadYaml(file)).toThrow(`loadYaml: ${file} is not valid YAML: `)
    })
})

describe('frontmatter', () => {
    it('parses with core\'s options: dates, merge keys, a repeated key', () => {
        const source = [
            '---',
            'layout: pages/default.pug',
            'date: 2026-11-27',
            'base: &base',
            '  lang: en',
            'other:',
            '  <<: *base',
            '  title: Merged',
            'title: First',
            'title: Last',
            '---',
            '# Body',
        ].join('\n')

        const meta = frontmatter(page(source))

        expect(meta.date).toBeInstanceOf(Date)
        expect(meta.date.toISOString()).toBe('2026-11-27T00:00:00.000Z')
        expect(meta.other).toEqual({ lang: 'en', title: 'Merged' })
        expect(meta.title).toBe('Last')
        expect(meta).toEqual(coreFrontmatter(source))
    })

    it('finds the block as core does: CRLF, a lone CR, a BOM, no frontmatter, an empty or unclosed block', () => {
        const sources = [
            '---\r\ntitle: Windows\r\n---\r\n# Body\r\n',
            '---\rtitle: Old Mac\r---\r# Body\r',
            '# No frontmatter\n\ntitle: not meta\n',
            ' ---\ntitle: indented\n---\n',
            '---\n---\n# Empty\n',
            '---\ntitle: Unclosed\nlang: de\n',
            '---\ntitle: Body rule\n---\n\n---\n\nafter: rule\n',
            '\uFEFF---\ntitle: BOM\n---\n',
        ]

        for (const source of sources) {
            expect(frontmatter(page(source)), JSON.stringify(source)).toEqual(coreFrontmatter(source))
        }
        expect(frontmatter(page(sources[0]))).toEqual({ title: 'Windows' })
        expect(frontmatter(page(sources[1]))).toEqual({ title: 'Old Mac' })
        expect(frontmatter(page(sources[2]))).toEqual({})
        expect(frontmatter(page(sources[5]))).toEqual({ title: 'Unclosed', lang: 'de' })
        expect(frontmatter(page(sources[7]))).toEqual({})
    })

    it('names the page in a parse error', () => {
        const file = page('---\ntitle: [broken\n---\n')

        expect(() => frontmatter(file)).toThrow(`frontmatter: the frontmatter of ${file} is not valid YAML: `)
    })

    it('reads the page from disk each time', () => {
        const file = page('---\ntitle: One\n---\n')
        expect(frontmatter(file)).toEqual({ title: 'One' })

        fs.writeFileSync(file, '---\ntitle: Two\n---\n')
        expect(frontmatter(file)).toEqual({ title: 'Two' })
    })
})
