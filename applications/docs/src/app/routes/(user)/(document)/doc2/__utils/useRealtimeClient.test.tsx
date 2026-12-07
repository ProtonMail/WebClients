import { useGetAddresses } from '@proton/account/addresses/hooks'
import { useGetAddressKeys } from '@proton/account/addressKeys/hooks'
import { ApiContext } from '@proton/app-context/apiContext'
import { ConfigContext } from '@proton/app-context/configContext'
import AuthenticationContext from '@proton/components/containers/authentication/authenticationContext'
import { generateNodeUid, getDrive } from '@proton/drive/sdk'
import { ADDRESS_STATUS } from '@proton/shared/lib/constants'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'

import { ApplicationProvider } from '~/utils/application-context'

import { createSdkReporter } from './createSdkReporter'
import { useRealtimeClient } from './useRealtimeClient'

vi.mock('@proton/account/addresses/hooks')
vi.mock('@proton/account/addressKeys/hooks')
const { sdkReporter } = vi.hoisted(() => ({ sdkReporter: { report: () => {} } }))
vi.mock('./createSdkReporter', () => ({ createSdkReporter: vi.fn(() => sdkReporter) }))
vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))

const api = vi.fn()
const getNodeHierarchy = vi.fn()
const getDocsKey = vi.fn()
const getAddresses = vi.fn()
const getAddressKeys = vi.fn()

const config = { API_URL: '/api', APP_NAME: 'proton-docs', APP_VERSION: '0.0.2.89' } as ProtonConfig
const application = { logger: { info: vi.fn() } } as unknown as ComponentProps<
  typeof ApplicationProvider
>['application']

const wrapper = ({ children }: { children: ReactNode }) => (
  <ConfigContext.Provider value={config}>
    <ApiContext.Provider value={api}>
      <AuthenticationContext.Provider value={{ UID: 'session-uid' } as any}>
        <ApplicationProvider application={application}>{children}</ApplicationProvider>
      </AuthenticationContext.Provider>
    </ApiContext.Provider>
  </ConfigContext.Provider>
)

const nodeMeta = { volumeId: 'volume-1', linkId: 'link-1' }
const memberPrivateKey = { getFingerprint: () => 'member-key' }

beforeEach(() => {
  vi.mocked(getDrive).mockReturnValue({
    getNodeHierarchy,
    experimental: { getDocsKey },
  } as unknown as ReturnType<typeof getDrive>)
  vi.mocked(useGetAddresses).mockReturnValue(getAddresses)
  vi.mocked(useGetAddressKeys).mockReturnValue(getAddressKeys)
  getNodeHierarchy.mockResolvedValue([
    { uid: generateNodeUid('volume-1', 'shared-folder'), deprecatedShareId: 'root-share-id' },
    { uid: generateNodeUid('volume-1', 'link-1') },
  ])
  api.mockResolvedValue({ AddressID: 'member-address-id' })
  getAddresses.mockResolvedValue([
    { ID: 'primary-address-id', Email: 'primary@example.com', Status: ADDRESS_STATUS.STATUS_ENABLED },
    { ID: 'member-address-id', Email: 'member@example.com', Status: ADDRESS_STATUS.STATUS_ENABLED },
  ])
  getAddressKeys.mockResolvedValue([{ privateKey: memberPrivateKey }])
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('useRealtimeClient', () => {
  test('creates the client once per mount, not per render', () => {
    const { result, rerender } = renderHook(() => useRealtimeClient(), { wrapper })
    const client = result.current

    rerender()

    expect(result.current).toBe(client)
  })

  test('passes the same docs API and RTS values as the /doc page', () => {
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    expect(result.current.config.api).toEqual({
      baseUrl: '/api',
      appVersion: 'web-docs@0.0.2.89-dev',
      uid: 'session-uid',
      fetch: expect.any(Function),
    })
    expect(result.current.config.rts).toMatchObject({
      appVersion: 'web-docs@0.0.2.89-dev',
      subProtocol: '0.0.2.89',
    })
  })

  test("reports its sessions' stops on a bug with the app's reporter for the SDK's project", () => {
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    expect(createSdkReporter).toHaveBeenCalledWith(config)
    expect(result.current.config.reporter).toBe(sdkReporter)
  })

  test('verifies comment signatures, so a session can turn comments on', () => {
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    expect(result.current.config.comments?.verifySignature).toEqual(expect.any(Function))
    expect(() =>
      result.current.createSession({
        documentType: 'doc',
        nodeMeta,
        comments: { getDocumentNameForEmails: () => 'Plans' },
      }),
    ).not.toThrow()
  })

  test('sends Docs API requests through the app API', async () => {
    const response = new Response('{}')
    api.mockResolvedValue(response)
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    const fetched = await result.current.config.api.fetch?.('/api/docs/volumes/volume-1/documents/link-1/meta', {
      method: 'GET',
    })

    expect(fetched).toBe(response)
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'docs/volumes/volume-1/documents/link-1/meta', method: 'GET', output: 'raw' }),
    )
  })

  test("prefetches a document's bootstrap reads with the client's Docs API config, through the app API", async () => {
    api.mockImplementation(async () => Response.json({ Code: 1000, Document: { CommitIDs: [] } }))
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    const prefetch = result.current.prefetchBootstrap(nodeMeta)

    expect(prefetch.nodeMeta).toEqual(nodeMeta)
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'docs/volumes/volume-1/documents/link-1/meta', method: 'GET' }),
      ),
    )
    prefetch.end()
  })

  test('getDocumentKeys signs with the member address of the given node, not the primary one', async () => {
    const documentContentKey = { data: new Uint8Array(32), algorithm: 'aes256' }
    getDocsKey.mockResolvedValue(documentContentKey)
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    const documentKeys = await result.current.config.bootstrap.getDocumentKeys(nodeMeta)

    expect(getNodeHierarchy).toHaveBeenCalledWith(generateNodeUid('volume-1', 'link-1'))
    expect(api).toHaveBeenCalledWith(expect.objectContaining({ url: 'drive/shares/root-share-id' }))
    expect(getAddressKeys).toHaveBeenCalledWith('member-address-id')
    expect(getDocsKey).toHaveBeenCalledWith(generateNodeUid('volume-1', 'link-1'))
    expect(documentKeys).toEqual({
      documentContentKey,
      userAddressPrivateKey: memberPrivateKey,
      userOwnAddress: 'member@example.com',
    })
  })

  test('getDocumentKeys fails when the member address is disabled', async () => {
    getAddresses.mockResolvedValue([
      { ID: 'member-address-id', Email: 'member@example.com', Status: ADDRESS_STATUS.STATUS_DISABLED },
    ])
    const { result } = renderHook(() => useRealtimeClient(), { wrapper })

    await expect(result.current.config.bootstrap.getDocumentKeys(nodeMeta)).rejects.toThrow('Address is not available')
  })
})
