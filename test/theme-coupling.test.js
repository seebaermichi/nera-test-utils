import { describe, expect, it } from 'vitest'
import { couplingCases, couplingSuite } from '../src/theme/coupling.js'
import { tempDir, writeFiles } from '../src/files.js'

const CSS = `/* .unlisted in a comment is no selector */
.site-header__nav .nav__link { color: red; }
.site-footer .social-media-links__item,
.site-footer .social-media-links--wide { gap: 0; }
@media (min-width: 37.5rem) {
    .site-header { display: flex; }
}
.contact-form > .contact-form__field { margin: 0; }
.contact-form__input:focus-visible { outline: 3px solid; }
`
const theme = (css = CSS) => writeFiles(tempDir('nera-coupling-'), { 'assets/css/theme.css': css })

const PLUGINS = {
    '@nera-static/plugin-navigation': { range: '^3.1.0', classes: ['nav', 'nav__link'] },
    '@nera-static/plugin-social-media-links': { range: '^2.3.0', classes: ['social-media-links__item', 'social-media-links--wide'] },
    '@nera-static/plugin-contact-form': { range: '^1.1.1', classes: ['contact-form', 'contact-form__field', 'contact-form__input'] },
}
const options = (extra = {}) => ({
    root: theme(),
    classes: ['site-header', 'site-header__nav', 'site-footer'],
    plugins: PLUGINS,
    minClasses: 8,
    scopes: { nav: '.site-header__nav', 'social-media-links': '.site-footer' },
    unstyled: ['contact-form__decoy', 'contact-form__recipient'],
    ...extra,
})
const problemsOf = (opts) => Object.fromEntries(couplingCases(opts).map(({ name, check }) => [name, check()]))
const LISTED = 'uses only public classes and listed plugin classes'
const SCOPES = 'styles nav only under .site-header__nav and social-media-links only under .site-footer'
const UNSTYLED = 'never styles contact-form__decoy or contact-form__recipient'

// The suite itself, on a stylesheet that passes every case.
couplingSuite(options())

describe('couplingCases', () => {
    it('generates the listed-classes case, and the scope and unstyled cases with their options', () => {
        expect(couplingCases(options()).map(({ name }) => name)).toEqual([LISTED, SCOPES, UNSTYLED])
        expect(couplingCases(options({ scopes: undefined, unstyled: undefined })).map(({ name }) => name))
            .toEqual([LISTED])
    })

    it('finds no problem in a stylesheet that keeps to its classes', () => {
        for (const problems of Object.values(problemsOf(options()))) expect(problems).toEqual([])
    })

    it('takes the plugin classes as a plain list too', () => {
        const plugins = Object.values(PLUGINS).flatMap((p) => p.classes)
        expect(problemsOf(options({ plugins }))[LISTED]).toEqual([])
    })

    it('reports an unlisted class and a stylesheet that selects fewer classes than the floor', () => {
        const css = `${CSS}.tag-cloud__item, .site-footer { gap: 0; }\n`
        const problems = problemsOf(options({ root: theme(css), minClasses: 20 }))[LISTED]
        expect(problems).toEqual([
            'assets/css/theme.css selects 10 classes, fewer than { minClasses: 20 }. Check that the stylesheet is the theme\'s, or lower the floor.',
            'assets/css/theme.css styles .tag-cloud__item, which is neither a public class nor a listed plugin class. Use a public class, or list the plugin class with its package.',
        ])
    })

    it('reports a plugin block styled outside its theme class', () => {
        const css = `${CSS}.nav { margin: 0; }\n` +
            '.site-header .nav--list, .site-footer .nav-extra { gap: 0; }\n' +
            'main .social-media-links { gap: 0; }\n'
        expect(problemsOf(options({ root: theme(css), plugins: [...Object.values(PLUGINS).flatMap((p) => p.classes), 'nav--list', 'nav-extra', 'social-media-links'] }))[SCOPES]).toEqual([
            'assets/css/theme.css: ".nav" styles the plugin block nav outside .site-header__nav. Start the selector with ".site-header__nav ", where the theme places the plugin\'s markup.',
            'assets/css/theme.css: ".site-header .nav--list" styles the plugin block nav outside .site-header__nav. Start the selector with ".site-header__nav ", where the theme places the plugin\'s markup.',
            'assets/css/theme.css: "main .social-media-links" styles the plugin block social-media-links outside .site-footer. Start the selector with ".site-footer ", where the theme places the plugin\'s markup.',
        ])
    })

    it('reports an unstyled class in the stylesheet and a classless subject below its block', () => {
        const css = `${CSS}.contact-form__decoy { display: block; }\n` +
            '.contact-form > div, .contact-form span { color: red; }\n'
        expect(problemsOf(options({ root: theme(css) }))[UNSTYLED]).toEqual([
            'assets/css/theme.css names contact-form__decoy, which must stay unstyled (the plugin hides it). Remove the rule.',
            'assets/css/theme.css: ".contact-form > div" reaches below .contact-form with the subject "div", which could style contact-form__decoy or contact-form__recipient. Name the .contact-form__… class the rule styles.',
            'assets/css/theme.css: ".contact-form span" reaches below .contact-form with the subject "span", which could style contact-form__decoy or contact-form__recipient. Name the .contact-form__… class the rule styles.',
        ])
    })

    it('reports a missing stylesheet in every case', () => {
        const root = writeFiles(tempDir('nera-coupling-'), { 'README.md': 'x' })
        for (const problems of Object.values(problemsOf(options({ root })))) {
            expect(problems).toEqual([
                expect.stringMatching(
                    'assets/css/theme\\.css does not exist\\. Pass the theme\'s stylesheet as \\{ css \\}',
                ),
            ])
        }
        expect(problemsOf(options({ root: writeFiles(tempDir('nera-coupling-'), { 'css/site.css': CSS }), css: 'css/site.css' }))[LISTED]).toEqual([])
    })

    it('refuses options it cannot run with, saying what to pass', () => {
        expect(() => couplingCases(options({ root: undefined })))
            .toThrow(/couplingSuite\(\{ root \}\) expects the absolute path of the theme repo/)
        expect(() => couplingCases(options({ classes: [] })))
            .toThrow(/couplingSuite\(\{ classes \}\) expects a non-empty array of class names/)
        expect(() => couplingCases(options({ plugins: { x: { range: '^1.0.0' } } }))).toThrow(/couplingSuite\(\{ plugins \}\) expects the plugin classes the theme styles/)
        expect(() => couplingCases(options({ plugins: ['.nav'] }))).toThrow(/couplingSuite\(\{ plugins \}\) expects an array of class names/)
        expect(() => couplingCases(options({ minClasses: 0 })))
            .toThrow(/couplingSuite\(\{ minClasses \}\) expects a positive integer/)
        expect(() => couplingCases(options({ scopes: { nav: 'site-header__nav' } }))).toThrow(/couplingSuite\(\{ scopes \}\) expects plugin blocks and the theme class/)
        expect(() => couplingCases(options({ unstyled: ['contact-form'] }))).toThrow(/couplingSuite\(\{ unstyled \}\) expects BEM elements such as 'contact-form__decoy', got contact-form/)
        expect(() => couplingCases(options({ css: '../theme.css' }))).toThrow(/couplingSuite\(\{ css \}\) expects the theme's stylesheet relative to root/)
    })
})
