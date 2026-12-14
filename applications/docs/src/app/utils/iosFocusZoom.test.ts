import { preventIosFocusZoom } from './iosFocusZoom'

function makeDocument(content?: string): Document {
  const doc = document.implementation.createHTMLDocument()
  if (content !== undefined) {
    const meta = doc.createElement('meta')
    meta.name = 'viewport'
    meta.content = content
    doc.head.appendChild(meta)
  }
  return doc
}

const viewportOf = (doc: Document) => doc.querySelector<HTMLMetaElement>('meta[name="viewport"]')?.content

describe('preventIosFocusZoom', () => {
  it('adds maximum-scale=1 to the viewport on iOS', () => {
    const doc = makeDocument('width=device-width, initial-scale=1')
    preventIosFocusZoom(doc, () => true)
    expect(viewportOf(doc)).toBe('width=device-width, initial-scale=1, maximum-scale=1')
  })

  it('leaves the viewport alone elsewhere, so pinch-zoom keeps working there', () => {
    const doc = makeDocument('width=device-width, initial-scale=1')
    preventIosFocusZoom(doc, () => false)
    expect(viewportOf(doc)).toBe('width=device-width, initial-scale=1')
  })

  it('adds it once', () => {
    const doc = makeDocument('width=device-width, initial-scale=1')
    preventIosFocusZoom(doc, () => true)
    preventIosFocusZoom(doc, () => true)
    expect(viewportOf(doc)).toBe('width=device-width, initial-scale=1, maximum-scale=1')
  })

  it('does nothing without a viewport', () => {
    const doc = makeDocument()
    expect(() => preventIosFocusZoom(doc, () => true)).not.toThrow()
  })
})
