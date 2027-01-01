import { describe, expect, it } from 'vitest'
import { tempDir, writeFiles } from '../src/files.js'
import { $, attr, countTags, elementByClass, jsonLd, page, pages, stripTags, tags } from '../src/html.js'

const HTML = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '    <script type="application/ld+json">{"@graph":[{"@type":"WebSite"}]}</script>',
    '    <script src="/app.js"></script>',
    '    <script type="application/ld+json">',
    '        {"@type": "BlogPosting", "headline": "A \\u003c/script\\u003e & B"}',
    '    </script>',
    '</head>',
    '<body>',
    '    <h1>Title</h1>',
    '    <h1 class="sub">Second</h1>',
    '    <h1x>not a heading</h1x>',
    '    <div class="card card--wide" id="first">',
    '        <div class="card__body">',
    '            <p>Inner <a href="/a" title="A">link</a></p>',
    '        </div>',
    '    </div>',
    '    <div class="other">x</div>',
    '    <a href="/b">b</a>',
    '    <a>bare</a>',
    '</body>',
    '</html>',
].join('\n')

describe('pages and page', () => {
    it('reads every built page sorted by path, and one page', () => {
        const dist = writeFiles(tempDir('nera-html-'), {
            'index.html': '<p>home</p>',
            'de/index.html': '<p>de</p>',
            'style.css': 'p {}',
        })

        expect(pages(dist)).toEqual([
            { file: 'de/index.html', html: '<p>de</p>' },
            { file: 'index.html', html: '<p>home</p>' },
        ])
        expect(page(dist, 'de/index.html')).toBe('<p>de</p>')
    })
})

describe('countTags', () => {
    it('counts opening tags with and without attributes, not longer names', () => {
        expect(countTags(HTML, 'h1')).toBe(2)
        expect(countTags(HTML, 'main')).toBe(0)
    })
})

describe('tags and attr', () => {
    it('returns each opening tag\'s attribute string, empty for a bare tag', () => {
        expect(tags(HTML, 'a')).toEqual([' href="/a" title="A"', ' href="/b"', ''])
    })

    it('reads one attribute, undefined when missing, never a suffix match', () => {
        const [first, , bare] = tags(HTML, 'a')

        expect(attr(first, 'href')).toBe('/a')
        expect(attr(first, 'title')).toBe('A')
        expect(attr(bare, 'href')).toBeUndefined()
        expect(attr(' data-href="/x"', 'href')).toBeUndefined()
    })
})

describe('elementByClass', () => {
    it('returns the inner HTML of the first match, nested tags of the same name included', () => {
        expect(elementByClass(HTML, 'div', 'card')).toBe(
            '\n        <div class="card__body">\n            <p>Inner <a href="/a" title="A">link</a></p>\n        </div>\n    ',
        )
    })

    it('matches one class among several, not a class that only starts with it', () => {
        expect(elementByClass(HTML, 'div', 'card--wide')).toBe(elementByClass(HTML, 'div', 'card'))
        expect(stripTags(elementByClass(HTML, 'div', 'card__body'))).toBe('Inner link')
        expect(elementByClass(HTML, 'div', 'car')).toBeUndefined()
    })

    it('returns undefined for no match and for an unclosed element', () => {
        expect(elementByClass(HTML, 'section', 'card')).toBeUndefined()
        expect(elementByClass('<div class="open"><div>', 'div', 'open')).toBeUndefined()
    })
})

describe('stripTags', () => {
    it('removes tags and collapses whitespace', () => {
        expect(stripTags('<p>\n  Inner  <a href="/a">link</a>\n</p>')).toBe('Inner link')
    })
})

describe('$', () => {
    it('parses HTML, selects with CSS and reads', () => {
        const doc = $(HTML)

        expect(doc('html').attr('lang')).toBe('en')
        expect(doc('.card__body a').attr('href')).toBe('/a')
        expect(doc('h1').map((_, el) => doc(el).text()).get()).toEqual(['Title', 'Second'])
    })
})

describe('jsonLd', () => {
    it('parses every JSON-LD block in document order, skipping other scripts', () => {
        expect(jsonLd(HTML)).toEqual([
            { '@graph': [{ '@type': 'WebSite' }] },
            { '@type': 'BlogPosting', headline: 'A </script> & B' },
        ])
    })

    it('returns an empty list for a page without JSON-LD', () => {
        expect(jsonLd('<p>none</p>')).toEqual([])
    })

    it('names the block that is not valid JSON', () => {
        const html = '<script type="application/ld+json">{}</script><script type="application/ld+json">{"a": 1,}</script>'

        expect(() => jsonLd(html)).toThrow(/^jsonLd: JSON-LD block 2 is not valid JSON \(.+\): \{"a": 1,\}$/)
    })
})
