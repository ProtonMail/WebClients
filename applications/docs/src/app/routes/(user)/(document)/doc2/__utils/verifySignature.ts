import { CryptoProxy, type PublicKeyReference, VERIFICATION_STATUS } from '@protontech/crypto'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { VerifySignature } from '@proton-docs/realtime-sdk'

/**
 * The SDK's check of a document update's signature before a squash (ADR-0022): the author's keys, looked up as /doc
 * does, verify the detached signature with its context required.
 *
 * Adapted from `packages/docs-core/lib/UseCase/VerifyMessages.ts`, which doc2 must not import. Where /doc's check
 * throws and drops the squash without asking, this answers:
 * - a key lookup that throws: `unavailable`, so the SDK skips this squash without asking;
 * - no keys, or any status but `SIGNED_AND_VALID`: `invalid`, so the SDK asks the user;
 * - verification that throws, such as a signature that doesn't parse: `invalid` too, since a broken signature is what
 *   the check is for.
 * Logs never name the author.
 */
export function createVerifySignature(
  getVerificationKey: (email: string) => Promise<PublicKeyReference[]>,
  logger: Pick<LoggerInterface, 'error' | 'info'>,
): VerifySignature {
  return async ({ plaintext, signature, signatureContext, authorAddress }) => {
    let verificationKeys: PublicKeyReference[]
    try {
      verificationKeys = await getVerificationKey(authorAddress)
    } catch (error) {
      logger.error('Failed to get document update verification key', error as Error)
      return 'unavailable'
    }
    if (verificationKeys.length === 0) {
      logger.info('Document update verification failed: no verification keys')
      return 'invalid'
    }

    try {
      // Adapted from `packages/docs-core/lib/Services/Encryption/EncryptionService.ts`, its `verifyData`, which takes
      // the context's suffix where the SDK gives the whole context.
      const { verificationStatus } = await CryptoProxy.verifyMessage({
        binaryData: plaintext,
        binarySignature: signature,
        verificationKeys,
        signatureContext: { value: signatureContext, required: true },
        format: 'binary',
      })
      if (verificationStatus !== VERIFICATION_STATUS.SIGNED_AND_VALID) {
        logger.info('Document update verification failed', { verificationStatus })
        return 'invalid'
      }
      return 'verified'
    } catch (error) {
      logger.error('Document update verification failed to execute', error as Error)
      return 'invalid'
    }
  }
}
