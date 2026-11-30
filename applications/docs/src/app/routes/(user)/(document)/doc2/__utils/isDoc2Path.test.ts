import { readFileSync } from 'fs'
import { join } from 'path'

import { isDoc2PagePath, isDoc2Path } from './isDoc2Path'

describe('isDoc2Path', () => {
  it.each([
    ['/doc2', true],
    ['/u/1/doc2', true],
    ['/doc2/', true],
    ['/doc', false],
    ['/doc22', false],
    ['/new2', false],
    ['/', false],
  ])('%s: %s', (pathname, expected) => {
    expect(isDoc2Path(pathname)).toBe(expected)
  })
})

describe('isDoc2PagePath', () => {
  it.each([
    ['/doc2', true],
    ['/u/1/doc2', true],
    ['/doc2/', true],
    ['/new2', true],
    ['/u/1/new2', true],
    ['/new2/', true],
    ['/doc', false],
    ['/new', false],
    ['/doc22', false],
    ['/new22', false],
    ['/u/1/new', false],
    ['/recents', false],
    ['/', false],
  ])('%s: %s', (pathname, expected) => {
    expect(isDoc2PagePath(pathname)).toBe(expected)
  })
})

// app.ejs's boot curtain script can't import isDoc2PagePath, so it repeats the rule: it must read every path the same way
describe("the boot curtain script's copy of the rule", () => {
  const script = readFileSync(join(__dirname, '../../../../../../../public/assets/doc2-boot.js'), 'utf8')
  // The path rule, the one naming doc2's pages, not the fork key's
  const rule = new RegExp(script.match(/\/(\^[^\n]*doc2[^\n]*\$)\/\.test/)![1].replaceAll('\\\\/', '/'))

  it.each([
    '/doc2',
    '/u/1/doc2',
    '/doc2/',
    '/new2',
    '/u/1/new2',
    '/new2/',
    '/doc',
    '/new',
    '/doc22',
    '/new22',
    '/',
    '/u/1/doc',
    '/recents',
  ])('%s', (pathname) => {
    expect(rule.test(pathname)).toBe(isDoc2PagePath(pathname))
  })
})
