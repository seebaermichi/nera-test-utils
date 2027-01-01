// The jQuery-like `$` of the tests: parse a page, select with CSS, read. It
// covers what tests need, mostly reading, on parse5 and css-select. The names and
// results are those of cheerio, which it replaces.
import { is, selectAll } from 'css-select'
import { textContent, uniqueSort } from 'domutils'
import { parse, serialize, serializeOuter } from 'parse5'
import { adapter as treeAdapter } from 'parse5-htmlparser2-tree-adapter'

// As in the DOM, the value of a boolean attribute is its name.
const BOOLEAN = new Set([
    'autofocus', 'autoplay', 'async', 'checked', 'controls', 'defer', 'disabled', 'hidden', 'loop', 'multiple',
    'open', 'readonly', 'required', 'scoped', 'selected',
])

const isElement = (node) => node.type === 'tag' || node.type === 'script' || node.type === 'style'
const elementsOf = (node) => (node.children ?? []).filter(isElement)
const sibling = (node, direction) => {
    let next = node[direction]
    while (next && !isElement(next)) next = next[direction]
    return next ? [next] : []
}
const outerHtml = (node) => (node.type === 'root' ? serialize : serializeOuter)(node, { treeAdapter })
const attributeOf = ({ attribs }, name) => {
    if (!Object.hasOwn(attribs, name)) return undefined
    return BOOLEAN.has(name.toLowerCase()) ? name : attribs[name]
}

/** A list of nodes, or of the values `map` collected. */
class Selection {
    constructor(nodes) {
        this.length = nodes.length
        nodes.forEach((node, index) => { this[index] = node })
    }

    [Symbol.iterator]() {
        return this.toArray()[Symbol.iterator]()
    }

    toArray() {
        return Array.from({ length: this.length }, (_, index) => this[index])
    }

    get(index) {
        return index === undefined ? this.toArray() : this.toArray().at(index)
    }

    eq(index) {
        return new Selection(this.toArray().slice(index, index === -1 ? undefined : index + 1))
    }

    first() {
        return this.eq(0)
    }

    last() {
        return this.eq(-1)
    }

    slice(start, end) {
        return new Selection(this.toArray().slice(start, end))
    }

    /** `fn(index, node)` for each node, until one call returns `false`. */
    each(fn) {
        this.toArray().every((node, index) => fn.call(node, index, node) !== false)
        return this
    }

    /** The values of `fn(index, node)`, arrays flattened, `null` and `undefined` left out. */
    map(fn) {
        const values = this.toArray().flatMap((node, index) => fn.call(node, index, node))
        return new Selection(values.filter((value) => value !== null && value !== undefined))
    }

    #test(test) {
        if (typeof test === 'function') return (node, index) => Boolean(test.call(node, index, node))
        return (node) => isElement(node) && is(node, test)
    }

    filter(test) {
        return new Selection(this.toArray().filter(this.#test(test)))
    }

    not(test) {
        const matches = this.#test(test)
        return new Selection(this.toArray().filter((node, index) => !matches(node, index)))
    }

    is(test) {
        return this.toArray().some(this.#test(test))
    }

    find(selector) {
        const roots = this.toArray()
        const found = selectAll(selector, roots.flatMap((node) => node.children ?? []), { context: roots })
        return new Selection(uniqueSort(found))
    }

    #step(nodesOf, selector) {
        const nodes = new Selection(uniqueSort(this.toArray().flatMap(nodesOf)))
        return selector === undefined ? nodes : nodes.filter(selector)
    }

    children(selector) {
        return this.#step(elementsOf, selector)
    }

    parent(selector) {
        return this.#step(({ parent }) => (parent && isElement(parent) ? [parent] : []), selector)
    }

    prev(selector) {
        return this.#step((node) => sibling(node, 'prev'), selector)
    }

    next(selector) {
        return this.#step((node) => sibling(node, 'next'), selector)
    }

    closest(selector) {
        return this.#step((node) => {
            for (let current = node; current; current = current.parent) {
                if (isElement(current) && is(current, selector)) return [current]
            }
            return []
        })
    }

    add(other) {
        return new Selection(uniqueSort([...this, ...other]))
    }

    /** One attribute of the first element, or all of them as an object. */
    attr(name) {
        const element = this.toArray().find(isElement)
        if (!element) return undefined
        return name === undefined ? { ...element.attribs } : attributeOf(element, name)
    }

    hasClass(name) {
        return this.toArray().some(({ attribs }) => (attribs?.class ?? '').split(/\s+/).includes(name))
    }

    removeAttr(name) {
        for (const node of this) if (isElement(node)) delete node.attribs[name]
        return this
    }

    /** The text of all nodes, without comments; with a value, it becomes the content of each. */
    text(value) {
        if (value === undefined) return textContent(this.toArray())
        for (const node of this) {
            node.children = []
            treeAdapter.insertText(node, String(value))
        }
        return this
    }

    /** The HTML inside the first node, or `null` when nothing was selected. */
    html() {
        return this.length === 0 ? null : serialize(this[0], { treeAdapter })
    }
}

/**
 * Parse `html` as a page and return its `$`: `$('a')` selects, `$(node)` wraps
 * a node, `$('a', context)` selects below a node or selection, `$.html()` is the
 * whole page and `$.html(selection)` the nodes with their own tags.
 *
 * @param {string | object} html a page, or a node of another one to look into
 * @returns {Function}
 */
export function load(html) {
    const root = typeof html === 'string' ? parse(html, { treeAdapter }) : { type: 'root', children: [html] }
    const wrap = (target) => {
        if (target instanceof Selection) return target
        return new Selection(Array.isArray(target) ? target : [target])
    }
    const $ = (target, context = root) => (typeof target === 'string' ? wrap(context).find(target) : wrap(target))
    $.root = () => wrap(root)
    $.text = () => wrap(root).text()
    $.html = (target) => $(target ?? root).toArray().map(outerHtml).join('')
    return $
}
