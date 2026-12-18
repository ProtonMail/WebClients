import type { WhatsNewProduct } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'

import { whatsNewDismissals } from './whatsNewDismissals'

const { getWhatsNewDismissed, dismissWhatsNew } = whatsNewDismissals

afterEach(() => {
  localStorage.clear()
})

it('keeps each editor its own', async () => {
  await dismissWhatsNew('docs', ['dark-mode', 'script-and-page-break'])
  await dismissWhatsNew('docs', ['dark-mode'])

  expect(await getWhatsNewDismissed('docs')).toEqual(['dark-mode', 'script-and-page-break'])
  expect(await getWhatsNewDismissed('sheets')).toEqual([])
  expect(localStorage.getItem('docs-whats-new-dismissed')).toBe('["dark-mode","script-and-page-break"]')
})

it("reads none from storage it cannot parse, and only features' ids from a list", async () => {
  localStorage.setItem('docs-whats-new-dismissed', '{')
  expect(await getWhatsNewDismissed('docs')).toEqual([])

  localStorage.setItem('sheets-whats-new-dismissed', '["tables", 1, null, "<b>"]')
  expect(await getWhatsNewDismissed('sheets')).toEqual(['tables'])
})

it("keeps only features' ids, and the latest 100, whatever the editor's iframe sends", async () => {
  const many = Array.from({ length: 120 }, (_, index) => `feature-${index}`)
  await dismissWhatsNew('docs', ['tables', 'x'.repeat(65), 'Dark Mode', ...many])

  expect(await getWhatsNewDismissed('docs')).toEqual(many.slice(-100))
})

it('writes no key for a product other than Docs and Sheets', async () => {
  const product = 'other' as WhatsNewProduct

  await expect(dismissWhatsNew(product, ['dark-mode'])).rejects.toThrow()
  expect(await getWhatsNewDismissed(product)).toEqual([])
  expect(localStorage.length).toBe(0)
})
