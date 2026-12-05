import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { subdirectoryCases, subdirectorySuite } from '../src/theme/subdirectory.js'
import { tempDir, writeFiles } from '../src/files.js'

// A page built with `base_path: /sub`: every link and asset under /sub/.
const html = ({ head = '<link rel="stylesheet" href="/sub/css/theme.css">', brand = '/sub/index.html', body = '' } = {}) => `<!DOCTYPE html>
<html lang="en">
  <head>
    ${head}
    <link rel="icon" href="/sub/favicon.svg">
  </head>
  <body>
    <header><a class="site-header__brand" href="${brand}">Home</a></header>
    <main>
      <img src="/sub/img/a.jpg" srcset="/sub/img/a-400.jpg 400w, /sub/img/a-800.jpg 800w" alt="">
      <a href="https://example.org/">External</a> <a href="mailto:a@example.org">Mail</a> <a href="tel:+49">Call</a> <a href="#top">Top</a> <a href="//cdn.example.org/">CDN</a> <img src="data:image/gif;base64,R0lGOD" alt="">
      ${body}
    </main>
    <footer>
      <nav class="site-footer__legal">
        <a href="/sub/imprint.html">Imprint</a><a href="/sub/privacy.html">Privacy</a>
      </nav>
    </footer>
  </body>
</html>
`
const CSS = `@font-face { src: url('../fonts/demo/a.woff2') format('woff2'); }
@font-face { src: url("../fonts/demo/b.woff2?v=1") format('woff2'); }
.hero { background: url(../img/hero.jpg); }
`
const FONTS = { 'fonts/demo/a.woff2': 'a', 'fonts/demo/b.woff2': 'b' }

// A public/ dir with two pages, the stylesheet and its fonts.
const build = (files = {}) => writeFiles(tempDir('nera-subdirectory-'), {
    'index.html': html(),
    'de/index.html': html({ brand: '/sub/de/index.html' }),
    'css/theme.css': CSS,
    ...FONTS,
    ...files,
})

const LEGAL = { tag: 'nav', className: 'site-footer__legal', links: 2 }
const options = (extra = {}) => ({ publicDir: build(), basePath: '/sub', minUrls: 10, groups: [LEGAL], fonts: { dir: 'fonts/demo', count: 2 }, ...extra })
const problemsOf = (opts) => Object.fromEntries(subdirectoryCases(opts).map(({ name, check }) => [name, check()]))
const PREFIXES = 'prefixes every root-absolute href, src and srcset with /sub/'
const LINKS = 'links the theme\'s stylesheet and the theme\'s own links under /sub/'
const FONTS_CASE = 'writes every font the stylesheet names under public/fonts/demo/'

// The suite itself, on a build that passes every case.
subdirectorySuite(options())

describe('subdirectoryCases', () => {
    it('generates the URL and link cases, and the font case with { fonts }', () => {
        expect(subdirectoryCases(options()).map(({ name }) => name)).toEqual([PREFIXES, LINKS, FONTS_CASE])
        expect(subdirectoryCases(options({ fonts: undefined, basePath: '/docs/v2' })).map(({ name }) => name)).toEqual([
            'prefixes every root-absolute href, src and srcset with /docs/v2/',
            'links the theme\'s stylesheet and the theme\'s own links under /docs/v2/',
        ])
    })

    it('finds no problem in a build under the base path', () => {
        expect(problemsOf(options())).toEqual({ [PREFIXES]: [], [LINKS]: [], [FONTS_CASE]: [] })
    })

    it('reports an href, src or srcset candidate outside the base path, and too few URLs', () => {
        const page = html({ body: '<a href="/about.html">About</a><script src="js/app.js"></script><img src="/sub/b.jpg" srcset="/img/b-400.jpg 400w">' })
        const problems = problemsOf(options({ publicDir: build({ 'de/index.html': page }), minUrls: 100 }))[PREFIXES]
        expect(problems).toEqual([
            'de/index.html: href="/about.html" does not start with /sub/. Build the URL with app.base_path (or a helper that adds it), never as a literal root path.',
            expect.stringMatching(/^de\/index\.html: src="js\/app\.js" does not start with \/sub\//),
            'de/index.html: srcset candidate "/img/b-400.jpg 400w" does not start with /sub/. Build every candidate with app.base_path.',
            expect.stringMatching(
                ': 15 local href/src values \\(not http\\(s\\):, //, data:, mailto:, tel: or #\\) over all pages, ' +
                    'expected at least 100\\.',
            ),
        ])
    })

    it('reports the wrong first stylesheet, a brand link off the home page or missing, and a group\'s links', () => {
        const page = html({ head: '<link rel="stylesheet" href="/sub/css/site.css">', brand: '/sub/about.html' })
            .replace('<a href="/sub/privacy.html">Privacy</a>', '<a href="/privacy.html">Privacy</a><a href="/sub/x.html">X</a>')
        const problems = problemsOf(options({
            publicDir: build({ 'de/index.html': page, 'x.html': '<main><a href="/sub/">x</a></main>' }),
            groups: [LEGAL, { tag: 'ul', className: 'lang-switch__list', optional: true }],
        }))[LINKS]
        expect(problems).toEqual([
            'de/index.html: the first stylesheet is "/sub/css/site.css", expected "/sub/css/theme.css". Link the theme\'s stylesheet first, through app.base_path.',
            'de/index.html: a.site-header__brand links "/sub/about.html", expected /sub/index.html or /sub/<lang>/index.html.',
            'de/index.html: nav.site-footer__legal holds 3 links, expected 2.',
            'de/index.html: nav.site-footer__legal links "/privacy.html", which does not start with /sub/.',
            'x.html: the first stylesheet is undefined, expected "/sub/css/theme.css". Link the theme\'s stylesheet first, through app.base_path.',
            'x.html: no <a class="site-header__brand">. The theme\'s header must link the home page.',
            'x.html: no <nav class="site-footer__legal">. Render it, or mark the group { optional: true } when not every page has it.',
        ])
    })

    it('reports a font that is missing, outside the font dir or not relative, and a wrong count', () => {
        const css = `${CSS}@font-face { src: url('../fonts/demo/c.woff2'); }
@font-face { src: url('../other/d.woff'); }
@font-face { src: url('/fonts/demo/a.woff2'); }
`
        const problems = problemsOf(options({ publicDir: build({ 'css/theme.css': css, 'other/d.woff': 'd' }) }))[FONTS_CASE]
        expect(problems).toEqual([
            expect.stringMatching(/^css\/theme\.css names 5 font files, expected 2\. Update \{ fonts: \{ count \} \}/),
            'css/theme.css: url(../fonts/demo/c.woff2) names fonts/demo/c.woff2, which the build did not write. Ship the font in the theme\'s assets.',
            'css/theme.css: url(../other/d.woff) points outside public/fonts/demo/. Ship the theme\'s fonts there.',
            expect.stringMatching(/^css\/theme\.css: url\(\/fonts\/demo\/a\.woff2\) is not relative\./),
        ])
        const noCss = build({ 'css/theme.css': null })
        expect(problemsOf(options({ publicDir: noCss }))[FONTS_CASE]).toEqual([
            `${path.join(noCss, 'css/theme.css')} does not exist. The build must copy the theme's stylesheet to public/css/theme.css.`,
        ])
    })

    it('reports a build without public/ in the page cases', () => {
        const missing = path.join(tempDir('nera-subdirectory-'), 'public')
        const problems = problemsOf(options({ publicDir: missing, fonts: undefined }))
        expect(problems[PREFIXES]).toEqual([
            expect.stringMatching(/does not exist: the build with base_path wrote no public\/ dir/),
        ])
        expect(problems[LINKS]).toEqual(problems[PREFIXES])
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => subdirectoryCases(options({ publicDir: 'public' }))).toThrow(/subdirectorySuite\(\{ publicDir \}\) expects .*builds\.sub\.public/)
        for (const basePath of [undefined, 'sub', '/sub/', '/']) {
            expect(() => subdirectoryCases(options({ basePath })))
                .toThrow(/subdirectorySuite\(\{ basePath \}\) expects the base_path the variant sets/)
        }
        expect(() => subdirectoryCases(options({ minUrls: 0 }))).toThrow(/subdirectorySuite\(\{ minUrls \}\)/)
        expect(() => subdirectoryCases(options({ stylesheet: '/css/theme.css' }))).toThrow(/subdirectorySuite\(\{ stylesheet \}\) expects the theme's stylesheet relative to public\//)
        expect(() => subdirectoryCases(options({ brandClass: '' }))).toThrow(/subdirectorySuite\(\{ brandClass \}\) expects one class name/)
        expect(() => subdirectoryCases(options({ groups: [{ className: 'x' }] }))).toThrow(/subdirectorySuite\(\{ groups \}\) expects an array of \{ tag, className, links\?, optional\? \}/)
        expect(() => subdirectoryCases(options({ groups: [{ tag: 'nav', className: 'a b' }] }))).toThrow(/groups\[\]\.className/)
        expect(() => subdirectoryCases(options({ groups: [{ tag: 'nav', className: 'x', links: -1 }] }))).toThrow(/groups\[\]\.links/)
        expect(() => subdirectoryCases(options({ fonts: { dir: '../fonts' } }))).toThrow(/subdirectorySuite\(\{ fonts \}\) expects \{ dir, count\? \}/)
        expect(() => subdirectoryCases(options({ fonts: { dir: 'fonts/demo', count: 0 } }))).toThrow(/subdirectorySuite\(\{ fonts \}\)/)
    })
})
