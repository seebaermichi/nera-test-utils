import { describe, expect, it } from 'vitest'
import { $ } from '../src/html.js'

const HTML = `<!doctype html><html lang="en"><body>
<ul id="list"><li class="a first">One</li>text<li class="b">Two <b>bold</b></li><!-- no --><li class="a">Three</li></ul>
<input disabled value=""><p title="a &amp; b">&lt;x&gt; &nbsp;</p>
</body></html>`
const doc = $(HTML)
const texts = (selection) => selection.toArray().map((node) => doc(node).text())

describe('selecting', () => {
    it.each([
        ['li', ['One', 'Two bold', 'Three']],
        ['ul > li.a', ['One', 'Three']],
        ['li.b, li.first', ['One', 'Two bold']],
        ['li:not(.a) b', ['bold']],
        ['li:last-child', ['Three']],
        ['li + li', ['Two bold', 'Three']],
        ['.none', []],
    ])('finds %s in document order', (selector, expected) => {
        expect(texts(doc(selector))).toEqual(expected)
    })

    it('selects below a node or a selection', () => {
        expect(texts(doc('b', doc('li').get(1)))).toEqual(['bold'])
        expect(texts(doc('ul').find('> li.b'))).toEqual(['Two bold'])
        expect(doc('li').first().find('li')).toHaveLength(0)
    })

    it('narrows and walks', () => {
        const items = doc('li')
        expect(texts(items.eq(1))).toEqual(['Two bold'])
        expect(texts(items.eq(-1))).toEqual(['Three'])
        expect(texts(items.last())).toEqual(['Three'])
        expect(texts(items.slice(0, 2))).toEqual(['One', 'Two bold'])
        expect(texts(items.filter('.a'))).toEqual(['One', 'Three'])
        expect(texts(items.filter((index) => index === 1))).toEqual(['Two bold'])
        expect(texts(items.not('.a'))).toEqual(['Two bold'])
        expect(texts(doc('#list').children('.a'))).toEqual(['One', 'Three'])
        expect(texts(items.eq(1).prev())).toEqual(['One'])
        expect(texts(items.eq(1).next('.a'))).toEqual(['Three'])
        expect(items.parent().attr('id')).toBe('list')
        expect(items.parent()).toHaveLength(1)
        expect(doc('b').closest('li').attr('class')).toBe('b')
        expect(texts(items.last().add(items.first()))).toEqual(['One', 'Three'])
        expect(items.is('.b')).toBe(true)
        expect(items.first().is('.b')).toBe(false)
    })

    it('collects values, without null and undefined, arrays flattened', () => {
        expect(doc('li').map((index) => [index, [null, undefined, 'x'][index]]).get()).toEqual([0, 1, 2, 'x'])
    })

    it('stops each at false', () => {
        const seen = []
        doc('li').each((index) => {
            seen.push(index)
            return index < 1
        })
        expect(seen).toEqual([0, 1])
    })
})

describe('reading', () => {
    it('reads attributes', () => {
        expect(doc('p').attr('title')).toBe('a & b')
        expect(doc('p').attr('id')).toBeUndefined()
        expect(doc('.none').attr('id')).toBeUndefined()
        expect(doc('input').attr('disabled')).toBe('disabled')
        expect(doc('input').attr('value')).toBe('')
        expect(doc('p').attr()).toEqual({ title: 'a & b' })
        expect(doc('li').hasClass('first')).toBe(true)
        expect(doc('li').hasClass('fir')).toBe(false)
    })

    it('reads text and HTML', () => {
        expect(doc('p').text()).toBe('<x> \u00a0')
        expect(doc('li.b').html()).toBe('Two <b>bold</b>')
        expect(doc('.none').html()).toBeNull()
        expect(doc('.none').text()).toBe('')
        expect(doc.html(doc('li.b'))).toBe('<li class="b">Two <b>bold</b></li>')
        expect($('<p>x</p>').html()).toBe('<html><head></head><body><p>x</p></body></html>')
        expect(doc.root().find('html').attr('lang')).toBe('en')
    })

    it('looks into a node of another page', () => {
        expect($(doc('li').get(1)).text()).toBe('Two bold')
        expect($(doc('li').get(1))('b').text()).toBe('bold')
    })
})

describe('changing', () => {
    it('replaces the content by text and removes an attribute', () => {
        const page = $('<p class="x">a<b>c</b></p>')
        page('p').text('<i>').removeAttr('class')
        expect(page('body').html()).toBe('<p>&lt;i&gt;</p>')
    })
})
