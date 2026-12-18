import { c, msgid } from 'ttag'
import type { DocsMessages } from '@proton-docs/docs-editor'

export function createWordCountMessages(): Pick<DocsMessages, 'wordCount'> {
  return {
    wordCount: {
      wordLabel: (count) => c('Label').ngettext(msgid`word`, `words`, count),
      characterLabel: (count) => c('Label').ngettext(msgid`character`, `characters`, count),
      wordOutOfLabel: (count) => c('Label').ngettext(msgid`word out of`, `words out of`, count),
      characterOutOfLabel: (count) => c('Label').ngettext(msgid`character out of`, `characters out of`, count),
    },
  }
}
