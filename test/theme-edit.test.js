import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { tempDir, writeFiles } from '../src/files.js'
import { loadYaml } from '../src/yaml.js'
import { afterSlug, editFile, replaceOnce, withoutBusiness } from '../src/theme/index.js'

const PAGE = '---\ntitle: About\nslug: about\nlayout: pages/default.pug\n---\n\n# About\n'

const site = (files) => writeFiles(tempDir('nera-edit-'), files)
const read = (file) => fs.readFileSync(file, 'utf-8')

describe('editFile', () => {
    it('writes back what change makes of the old text', () => {
        const root = site({ 'a.txt': 'one\n' })

        editFile(path.join(root, 'a.txt'), (text) => text.toUpperCase())

        expect(read(path.join(root, 'a.txt'))).toBe('ONE\n')
    })

    it('throws on a change that is not a function, and leaves the file', () => {
        const root = site({ 'a.txt': 'one\n' })

        expect(() => editFile(path.join(root, 'a.txt'), 'two')).toThrow(/change as a function/)
        expect(read(path.join(root, 'a.txt'))).toBe('one\n')
    })

    it('throws on a missing file', () => {
        expect(() => editFile(path.join(tempDir('nera-edit-'), 'gone.txt'), (text) => text)).toThrow(/ENOENT/)
    })
})

describe('replaceOnce', () => {
    it('replaces the one match, with groups', () => {
        expect(replaceOnce('a: 1\nb: 2\n', /^(b: )\d\n/m, '$13\n')).toBe('a: 1\nb: 3\n')
    })

    it('throws when the pattern matches nothing', () => {
        expect(() => replaceOnce('a: 1\n', /^b: /m, '')).toThrow(/matches nothing, not once; the fixture changed/)
    })

    it('throws when the pattern matches more than once, also with the g flag', () => {
        expect(() => replaceOnce('x\nx\n', /^x$/m, 'y')).toThrow(/matches 2 times, not once/)
        expect(() => replaceOnce('x\nx\n', /^x$/gm, 'y')).toThrow(/matches 2 times, not once/)
    })

    it('leaves a global pattern usable for the next call', () => {
        const pattern = /^x$/gm

        expect(replaceOnce('x\n', pattern, 'y')).toBe('y\n')
        expect(replaceOnce('x\n', pattern, 'z')).toBe('z\n')
    })

    it('throws on a pattern that is not a RegExp', () => {
        expect(() => replaceOnce('a', 'a', 'b')).toThrow(/pattern as a RegExp/)
    })
})

describe('afterSlug', () => {
    it('adds the lines right after the slug line of the page below pages/', () => {
        const root = site({ 'pages/about.md': PAGE })

        afterSlug(root, 'about.md', ['facts:', '    - label: Rooms', "      value: '4'"])

        expect(read(path.join(root, 'pages/about.md'))).toBe(
            "---\ntitle: About\nslug: about\nfacts:\n    - label: Rooms\n      value: '4'\nlayout: pages/default.pug\n---\n\n# About\n",
        )
    })

    it('throws on a page without a slug line', () => {
        const root = site({ 'pages/about.md': '---\ntitle: About\n---\n' })

        expect(() => afterSlug(root, 'about.md', ['facts: []'])).toThrow(/matches nothing/)
    })

    it('throws on lines that are not an array', () => {
        const root = site({ 'pages/about.md': PAGE })

        expect(() => afterSlug(root, 'about.md', 'facts: []')).toThrow(/lines as an array/)
        expect(read(path.join(root, 'pages/about.md'))).toBe(PAGE)
    })
})

describe('withoutBusiness', () => {
    it('removes the keys of business and keeps everything else', () => {
        const root = site({
            'config/app.yaml': '# comment\nname: Probe\nbusiness:\n    phone: 1\n    email: a@b.c\n    city: X\n',
        })

        withoutBusiness(root, ['phone', 'email', 'missing'])

        expect(loadYaml(path.join(root, 'config/app.yaml'))).toEqual({ name: 'Probe', business: { city: 'X' } })
    })

    it('throws when app.yaml has no business map', () => {
        const root = site({ 'config/app.yaml': 'name: Probe\n' })

        expect(() => withoutBusiness(root, ['phone'])).toThrow(/has no business map/)
    })
})
