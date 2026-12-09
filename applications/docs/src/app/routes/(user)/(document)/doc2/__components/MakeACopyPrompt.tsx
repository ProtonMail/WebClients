import { useState } from 'react'

import { Button } from '@proton/atoms/Button/Button'
import Checkbox from '@proton/components/components/input/Checkbox'
import ModalTwo from '@proton/components/components/modalTwo/Modal'
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent'
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter'
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader'
import { c } from 'ttag'

export type MakeACopyPromptProps = {
  open: boolean
  /** Called from the button's click, so the copy's window opens on it */
  onConfirm: (withComments: boolean) => void
  onCancel: () => void
}

/**
 * Make a copy's question for a document with open comments or suggestions (R-536): whether the copy brings them along.
 * Off by default, as comments can be a private discussion and a copy is often made to share.
 */
export function MakeACopyPrompt({ open, onConfirm, onCancel }: MakeACopyPromptProps) {
  const [withComments, setWithComments] = useState(false)
  return (
    <ModalTwo open={open} onClose={onCancel} size="small" data-testid="make-a-copy-prompt">
      <ModalTwoHeader title={c('Title').t`Make a copy`} />
      <ModalTwoContent>
        <label className="flex flex-nowrap items-center gap-2" htmlFor="make-a-copy-with-comments">
          <Checkbox
            id="make-a-copy-with-comments"
            checked={withComments}
            onChange={(event) => setWithComments(event.target.checked)}
            data-testid="make-a-copy-with-comments"
          />
          {c('Label').t`Copy comments and suggestions`}
        </label>
        <p className="color-weak mb-0 mt-2 text-sm">
          {c('Info')
            .t`Open comments and suggestions are copied in your name, each showing its original author, who can't be verified.`}
        </p>
      </ModalTwoContent>
      <ModalTwoFooter>
        <Button onClick={onCancel}>{c('Action').t`Cancel`}</Button>
        <Button color="norm" onClick={() => onConfirm(withComments)} data-testid="make-a-copy-confirm">
          {c('Action').t`Make a copy`}
        </Button>
      </ModalTwoFooter>
    </ModalTwo>
  )
}
