import { c } from 'ttag'
import type { DocsMessages } from '@proton-docs/docs-editor'

export function createWhatsNewMessages(): Pick<DocsMessages, 'whatsNew'> {
  return {
    whatsNew: {
      eyebrow: c('Info').t`New in Docs`,
      gotIt: c('Action').t`Got it`,
      close: c('Action').t`Close`,
      scriptAndPageBreakTitle: c('Title').t`Superscript, subscript, and page breaks`,
      scriptAndPageBreakDescription: c('Info')
        .t`Write x² and H₂O, or start a new page anywhere. Find them under ⋮ in the toolbar.`,
    },
  }
}
