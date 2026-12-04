import { Button } from '@proton/atoms/Button/Button'
import ModalTwo from '@proton/components/components/modalTwo/Modal'
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent'
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter'
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader'
import { c } from 'ttag'

import { getCollapseAttributionText } from '../__utils/collapseTexts'

export type DeleteOlderRevisionsPromptProps = {
  open: boolean
  /** From the confirmation until the collapse ends without a reload, or until the page reloads */
  collapsing: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Version history's confirmation before Delete older revisions (the realtime SDK's escape-size-locked spec, _From
 * version history_), with `/doc2`'s own texts. While the collapse runs it can't be dismissed: its button spins and
 * Cancel, the close button and Escape do nothing, so it stays up until the reload (E3).
 */
export function DeleteOlderRevisionsPrompt({ open, collapsing, onConfirm, onCancel }: DeleteOlderRevisionsPromptProps) {
  return (
    <ModalTwo
      open={open}
      onClose={collapsing ? undefined : onCancel}
      disableCloseOnEscape={collapsing}
      size="large"
      data-testid="delete-older-revisions-prompt"
    >
      <ModalTwoHeader title={c('Title').t`Delete older revisions?`} hasClose={!collapsing} />
      <ModalTwoContent data-testid="delete-older-revisions-prompt-content">
        {c('Info').t`Every earlier version of this document will be removed, and can’t be restored.`}{' '}
        {getCollapseAttributionText()}
      </ModalTwoContent>
      <ModalTwoFooter>
        <Button onClick={onCancel} disabled={collapsing}>
          {c('Action').t`Cancel`}
        </Button>
        <Button color="danger" loading={collapsing} onClick={onConfirm} data-testid="delete-older-revisions-confirm">
          {c('Action').t`Delete older revisions`}
        </Button>
      </ModalTwoFooter>
    </ModalTwo>
  )
}
