import { c } from 'ttag'
import type { DocsMessages } from '@proton-docs/docs-editor'

export function createWhatsNewMessages(): Pick<DocsMessages, 'whatsNew'> {
  return {
    whatsNew: {
      eyebrow: c('Info').t`New in Docs`,
      gotIt: c('Action').t`Got it`,
      next: c('Action').t`Next`,
      back: c('Action').t`Back`,
      close: c('Action').t`Close`,
      // translator: the page of the "New in Docs" carousel on screen and how many it has, as in "2 of 3"
      position: (page: number, pages: number) => c('Info').t`${page} of ${pages}`,
      scriptAndPageBreakTitle: c('Title').t`Superscript, subscript, and page breaks`,
      scriptAndPageBreakDescription: c('Info')
        .t`Write x² and H₂O, or start a new page anywhere. Find them under ⋮ in the toolbar.`,
      darkModeTitle: c('Title').t`Docs now has dark mode`,
      darkModeDescription: c('Info').t`Easier on your eyes at night. Turn it on in the document menu, under Theme.`,
    },
  }
}
