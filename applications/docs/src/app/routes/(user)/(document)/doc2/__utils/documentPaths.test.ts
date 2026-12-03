import { readFileSync } from 'fs'
import { join } from 'path'

import { isDocumentPagePath, isSheetPath } from './documentPaths'

describe('isDocumentPagePath', () => {
  it.each([
    ['/doc', true],
    ['/u/1/doc', true],
    ['/doc/', true],
    ['/new', true],
    ['/u/1/new', true],
    ['/doc2', false],
    ['/u/1/doc2', false],
    ['/new2', false],
    ['/u/1/new2/', false],
    ['/sheet', false],
    ['/u/1/sheet', false],
    ['/doc22', false],
    ['/new22', false],
    ['/docs', false],
    ['/recents', false],
    ['/', false],
  ])('%s: %s', (pathname, expected) => {
    expect(isDocumentPagePath(pathname)).toBe(expected)
  })
})

describe('isSheetPath', () => {
  it.each([
    ['/sheet', true],
    ['/u/1/sheet', true],
    ['/sheet/', true],
    ['/sheets', false],
    ['/doc', false],
    ['/', false],
  ])('%s: %s', (pathname, expected) => {
    expect(isSheetPath(pathname)).toBe(expected)
  })
})

// app.ejs's boot curtain script can't import isDocumentPagePath, so it repeats the rule: it must read every path the
// same way
describe("the boot curtain script's copy of the rule", () => {
  const script = readFileSync(join(__dirname, '../../../../../../../public/assets/doc2-boot.js'), 'utf8')
  // The path rule, the one naming the document's pages, not the fork key's
  const rule = new RegExp(script.match(/\/(\^[^\n]*\(doc\|new\)[^\n]*\$)\/\.test/)![1].replaceAll('\\\\/', '/'))

  it.each([
    '/doc2',
    '/u/1/doc2',
    '/doc2/',
    '/new2',
    '/u/1/new2',
    '/new2/',
    '/doc',
    '/new',
    '/doc/',
    '/sheet',
    '/doc22',
    '/new22',
    '/',
    '/u/1/doc',
    '/u/1/sheet',
    '/recents',
  ])('%s', (pathname) => {
    expect(rule.test(pathname)).toBe(isDocumentPagePath(pathname))
  })
})
