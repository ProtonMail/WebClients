import { CryptoProxy, type PrivateKeyReference, type PublicKeyReference } from '@protontech/crypto'

import { signRealtimeDocumentUpdate } from './signRealtimeDocumentUpdate'
import { createVerifySignature } from './verifySignature'

beforeAll(async () => {
  const { Api: CryptoApi } = await import('@protontech/crypto/proxy/endpoint/api.ts')
  CryptoApi.init({})
  CryptoProxy.setEndpoint(new CryptoApi(), (endpoint) => endpoint.clearKeyStore())
})

afterAll(() => CryptoProxy.releaseEndpoint())

const AUTHOR = 'author@example.com'
const CONTEXT = 'docs.rts.aad-of-the-update'
const plaintext = new TextEncoder().encode('A document update')

async function generateKey() {
  const privateKey = await CryptoProxy.generateKey({ userIDs: [{ email: AUTHOR }] })
  const publicKey = await CryptoProxy.importPublicKey({
    armoredKey: await CryptoProxy.exportPublicKey({ key: privateKey }),
  })
  return { privateKey, publicKey }
}

/** Signed as doc2 signs a document update, which is as /doc does */
function sign(signingKey: PrivateKeyReference, context = CONTEXT) {
  return signRealtimeDocumentUpdate({ plaintext, signatureContext: context, signingKey })
}

function verify(
  signature: Uint8Array<ArrayBuffer>,
  getVerificationKey: (email: string) => Promise<PublicKeyReference[]>,
) {
  const logger = { error: vi.fn(), info: vi.fn() }
  const verifySignature = createVerifySignature(getVerificationKey, logger)
  const verdict = verifySignature({ plaintext, signature, signatureContext: CONTEXT, authorAddress: AUTHOR })
  return { verdict, logger }
}

describe('createVerifySignature', () => {
  test("verifies a signature by the author's key, looked up by the author's address", async () => {
    const { privateKey, publicKey } = await generateKey()
    const getVerificationKey = vi.fn(async () => [publicKey])

    expect(await verify(await sign(privateKey), getVerificationKey).verdict).toBe('verified')
    expect(getVerificationKey).toHaveBeenCalledWith(AUTHOR)
  })

  test('answers invalid for a signature by another key: a forged update', async () => {
    const { publicKey } = await generateKey()
    const forger = await generateKey()

    expect(await verify(await sign(forger.privateKey), async () => [publicKey]).verdict).toBe('invalid')
  })

  test("answers invalid when none of the author's keys are found", async () => {
    const { privateKey } = await generateKey()

    expect(await verify(await sign(privateKey), async () => []).verdict).toBe('invalid')
  })

  test('answers invalid for a signature under another context', async () => {
    const { privateKey, publicKey } = await generateKey()

    expect(await verify(await sign(privateKey, 'docs.rts.another-aad'), async () => [publicKey]).verdict).toBe(
      'invalid',
    )
  })

  test("answers invalid for a signature that doesn't parse, where /doc drops the squash without asking", async () => {
    const { publicKey } = await generateKey()
    const { verdict, logger } = verify(new Uint8Array([1, 2, 3]), async () => [publicKey])

    expect(await verdict).toBe('invalid')
    expect(logger.error).toHaveBeenCalled()
  })

  test("answers unavailable when the key lookup throws, so the SDK doesn't ask", async () => {
    const { privateKey } = await generateKey()
    const { verdict, logger } = verify(await sign(privateKey), async () => {
      throw new Error('offline')
    })

    expect(await verdict).toBe('unavailable')
    expect(logger.error).toHaveBeenCalled()
  })

  test("never logs the author's address", async () => {
    const { privateKey, publicKey } = await generateKey()
    const { verdict, logger } = verify(await sign(privateKey, 'docs.rts.another-aad'), async () => [publicKey])
    await verdict

    expect(JSON.stringify([logger.info.mock.calls, logger.error.mock.calls])).not.toContain(AUTHOR)
  })
})
