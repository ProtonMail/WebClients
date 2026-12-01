import Row from '@proton/components/components/container/Row'
import Form from '@proton/components/components/form/Form'
import Radio from '@proton/components/components/input/Radio'
import ModalTwo from '@proton/components/components/modalTwo/Modal'
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent'
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter'
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader'
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState'
import { useState } from 'react'

import { c } from 'ttag'

import { Button } from '@proton/atoms/Button/Button'

type SignatureFailDecision = 'ignore' | 'accept'

type SignatureCheckFailedModalProps = {
  accept: () => void
  ignore: () => void
}

/**
 * Copied from `applications/docs/src/app/components/document/DocumentViewer/SignatureCheckFailedModal.tsx`, which doc2
 * must not import: the same strings, options and default. Exported as the modal itself instead of a
 * `useModalTwoStatic` hook, so its caller opens and closes it.
 */
export function SignatureCheckFailedModal({
  ignore,
  accept,
  onClose,
  ...modalProps
}: SignatureCheckFailedModalProps & ModalStateProps) {
  const [decision, setDecision] = useState<SignatureFailDecision>('accept')

  const handleClose = () => {
    ignore()
    onClose()
  }

  const handleSubmit = () => {
    if (decision === 'accept') {
      accept()
    } else {
      ignore()
    }
    onClose()
  }

  const reason = c('Info')
    .t`The authorship of edits in the document could not be verified. Do you want to mark this document as verified? You can choose to Ignore to decide later.`

  return (
    <ModalTwo as={Form} onClose={handleClose} onSubmit={handleSubmit} size="small" {...modalProps}>
      <ModalTwoHeader title={c('Title').t`Document verification failed`} />
      <ModalTwoContent>
        <p>{reason}</p>
        &nbsp;
        <p>{c('Info').t`What do you want to do?`}</p>
        &nbsp;
        <Row>
          <Radio
            id={'accept'}
            checked={decision === 'accept'}
            onChange={() => setDecision('accept')}
            name="strategy"
            className="inline-flex flex-nowrap"
          >
            <div>
              <strong>{c('Label').t`Mark as verified`}</strong>
              <br />
              <span className="color-weak">{c('Info').t`Failing signatures will be re-signed by you`}</span>
            </div>
          </Radio>
        </Row>
        <Row>
          <Radio
            id={'ignore'}
            checked={decision === 'ignore'}
            onChange={() => setDecision('ignore')}
            name="strategy"
            className="inline-flex flex-nowrap"
          >
            <div>
              <strong>{c('Label').t`Ignore`}</strong>
              <br />
              <span className="color-weak">{c('Info').jt`This message will be presented again later`}</span>
            </div>
          </Radio>
        </Row>
        <hr />
      </ModalTwoContent>
      <ModalTwoFooter>
        <Button type="submit" color="norm">
          {c('Action').t`Continue`}
        </Button>
      </ModalTwoFooter>
    </ModalTwo>
  )
}
