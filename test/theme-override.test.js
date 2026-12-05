import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { overrideCases, overrideSuite } from '../src/theme/override.js'
import { tempDir, writeFiles } from '../src/files.js'

const MARKER = '<!-- fixture: footer-extra override-->'

// A built page whose footer holds `inner`.
const html = (inner) => `<!DOCTYPE html>
<html lang="en">
  <body>
    <main><p>Text</p></main>
    <footer class="site-footer site-footer--wide">${inner}</footer>
  </body>
</html>
`
const FOOTER = (marker = MARKER) => `
      <p class="address">Street 1</p>
      ${marker}
      <nav class="site-footer__legal"><a href="/imprint.html">Imprint</a></nav>
      <p class="site-footer__copy">© 2026</p>
`

// A public/ dir with `index.html` and `de/index.html`, each with `footer`.
const build = (pages = {}) => writeFiles(tempDir('nera-override-'), { 'index.html': html(FOOTER()), 'de/index.html': html(FOOTER()), ...pages })
const fallbackBuild = (pages = {}) => build({ 'index.html': html(FOOTER('')), 'de/index.html': html(FOOTER('')), ...pages })

const options = (extra = {}) => ({ overridden: build(), fallback: fallbackBuild(), marker: MARKER, before: ['address'], minPages: 2, ...extra })
const problemsOf = (opts) => Object.fromEntries(overrideCases(opts).map(({ name, check }) => [name, check()]))
const RENDERS = 'renders the site\'s override inside footer.site-footer on every page'
const FALLS_BACK = 'falls back to the theme\'s own partial without the override'

// The suite itself, on builds that pass every case.
overrideSuite(options())

describe('overrideCases', () => {
    it('generates the override case, and the fallback case with { fallback }', () => {
        expect(overrideCases(options()).map(({ name }) => name)).toEqual([RENDERS, FALLS_BACK])
        expect(overrideCases(options({ fallback: undefined })).map(({ name }) => name)).toEqual([RENDERS])
        expect(overrideCases(options({ footerClass: 'site-footer--wide' }))[0].name).toBe('renders the site\'s override inside footer.site-footer--wide on every page')
    })

    it('finds no problem in builds with the override and without it', () => {
        expect(problemsOf(options())).toEqual({ [RENDERS]: [], [FALLS_BACK]: [] })
    })

    it('reports a page without the footer, without the marker or with it twice', () => {
        const problems = problemsOf(options({
            overridden: build({ 'a.html': '<main></main>', 'b.html': html(FOOTER('')), 'c.html': html(FOOTER()) + MARKER }),
        }))[RENDERS]
        expect(problems).toEqual([
            'a.html: no <footer class="site-footer">. The theme\'s layout must render the footer the override goes into.',
            expect.stringMatching(
                '^b\\.html: footer\\.site-footer does not contain the marker ' +
                    '<!-- fixture: footer-extra override-->\\. Include the overridable partial',
            ),
            'c.html: the marker <!-- fixture: footer-extra override--> appears 2 times, expected once. Include the overridable partial exactly once.',
        ])
    })

    it('reports a class on the wrong side of the marker, or missing', () => {
        const swapped = html(`<nav class="site-footer__legal"></nav>${MARKER}<p class="address"></p>`)
        const problems = problemsOf(options({ overridden: build({ 'index.html': swapped }) }))[RENDERS]
        expect(problems).toEqual([
            'index.html: .address comes after the marker in footer.site-footer; it must render before the override.',
            'index.html: .site-footer__legal comes before the marker in footer.site-footer; it must render after the override.',
            'index.html: .site-footer__copy is missing from footer.site-footer; it must render after the override.',
        ])
    })

    it('reports fewer pages than minPages, and a build without public/', () => {
        expect(problemsOf(options({ minPages: 3 }))[RENDERS]).toEqual([
            expect.stringMatching(/ holds 2 pages, expected at least 3\. A page lost its layout/),
        ])
        const missing = path.join(tempDir('nera-override-'), 'public')
        expect(problemsOf(options({ overridden: missing }))[RENDERS]).toEqual([
            `${missing} does not exist: the build with the override wrote no public/ dir. ` +
                'Read its build.stdout/build.stderr from inject(\'builds\') for the reason.',
        ])
        expect(problemsOf(options({ overridden: tempDir('nera-override-') }))[RENDERS]).toEqual([
            expect.stringMatching(/ holds no \.html page: the build with the override rendered nothing\./),
        ])
    })

    it('reports a fallback build that keeps the marker or loses the theme\'s footer', () => {
        const problems = problemsOf(options({
            fallback: fallbackBuild({ 'index.html': html(FOOTER()), 'de/index.html': html('<p class="site-footer__copy"></p>'), 'x.html': '<main></main>' }),
        }))[FALLS_BACK]
        expect(problems).toEqual([
            'de/index.html: .site-footer__legal is missing from footer.site-footer without the override. The theme\'s footer must render it on its own.',
            expect.stringMatching(
                '^index\\.html: holds the marker <!-- fixture: footer-extra override--> ' +
                    'in the build without the override\\.',
            ),
            'x.html: no <footer class="site-footer"> without the override. The theme\'s partial must be a working default.',
        ])
    })

    it('checks only the classes it is given', () => {
        const bare = html(MARKER)
        const opts = options({ overridden: build({ 'index.html': bare, 'de/index.html': bare }), fallback: undefined, before: [], after: [] })
        expect(problemsOf(opts)).toEqual({ [RENDERS]: [] })
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => overrideCases(options({ overridden: 'public' }))).toThrow(/overrideSuite\(\{ overridden \}\) expects the absolute public\/ dir of a build, e\.g\. builds\.default\.public/)
        expect(() => overrideCases(options({ fallback: null })))
            .toThrow(/overrideSuite\(\{ fallback \}\) expects .*builds\.noplugins\.public/)
        expect(() => overrideCases(options({ marker: ' ' }))).toThrow(/overrideSuite\(\{ marker \}\) expects the exact text/)
        expect(() => overrideCases(options({ footerClass: 'site footer' }))).toThrow(/overrideSuite\(\{ footerClass \}\) expects one class name/)
        expect(() => overrideCases(options({ before: 'address' }))).toThrow(/overrideSuite\(\{ before \}\) expects class names/)
        expect(() => overrideCases(options({ after: ['a b'] }))).toThrow(/overrideSuite\(\{ after \}\) expects class names/)
        expect(() => overrideCases(options({ minPages: 0 })))
            .toThrow(/overrideSuite\(\{ minPages \}\) expects the least number of pages/)
        expect(() => overrideCases()).toThrow(/overrideSuite\(\{ overridden \}\)/)
    })
})
