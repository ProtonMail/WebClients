import { c } from 'ttag'
import type { DocsMessages } from '@proton-docs/docs-editor'

export function createWordCountMessages(): Pick<DocsMessages, 'wordCount'> {
  return {
    wordCount: {
      words: c('Action').t`words`,
      characters: c('Action').t`characters`,
      wordsOutOf: c('Action').t`words out of`,
      charactersOutOf: c('Action').t`characters out of`,
    },
  }
}
