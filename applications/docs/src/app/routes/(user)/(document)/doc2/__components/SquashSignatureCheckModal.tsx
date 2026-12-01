import { useState } from 'react'

import noop from '@proton/utils/noop'
import type { SquashSignatureCheck } from '@proton-docs/realtime-sdk'

import { SignatureCheckFailedModal } from './SignatureCheckFailedModal'

export type SquashSignatureCheckModalProps = {
  /** The session snapshot's `squashSignatureCheck`: a squash waiting for the user's answer, or undefined */
  check: SquashSignatureCheck | undefined
  /** The session's `answerSquashSignatureCheck` */
  onAnswer: (answer: 'continue' | 'abort') => void
}

/**
 * Asks the user about a squash whose signature check failed (ADR-0022), as /doc does: open while the snapshot holds the
 * question, closed once it's answered, expired or withdrawn. Mark as verified answers `continue`; Ignore, or closing the
 * modal, `abort`.
 */
export function SquashSignatureCheckModal({ check, onAnswer }: SquashSignatureCheckModalProps) {
  // The question answered here, by its deadline, so the modal closes before the snapshot clears it
  const [answeredExpiresAt, setAnsweredExpiresAt] = useState<number>()

  if (!check) {
    return null
  }
  return (
    <SignatureCheckFailedModal
      // A new question starts from the default answer
      key={check.expiresAt}
      open={answeredExpiresAt !== check.expiresAt}
      onClose={() => setAnsweredExpiresAt(check.expiresAt)}
      onExit={noop}
      accept={() => onAnswer('continue')}
      ignore={() => onAnswer('abort')}
    />
  )
}
