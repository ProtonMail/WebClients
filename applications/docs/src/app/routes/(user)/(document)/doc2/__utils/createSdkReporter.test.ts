import type * as sentry from '@proton/shared/lib/helpers/sentry'
import { setSentryEnabled } from '@proton/shared/lib/helpers/sentry'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import type { SessionDiagnostics } from '@proton-docs/realtime-sdk'

import { createSdkReporter } from './createSdkReporter'

// The app's host, as on production: the test page's own is localhost, where the app sends nothing
vi.mock('@proton/shared/lib/helpers/sentry', async (importOriginal) => {
  const actual = await importOriginal<typeof sentry>()
  return {
    ...actual,
    getSentryTunnelOptions: (config: ProtonConfig, projectDSN: string) =>
      actual.getSentryTunnelOptions(config, projectDSN, {
        host: 'docs.proton.me',
        environment: 'proton.me',
        release: config.APP_VERSION,
      }),
  }
})

const production = {
  APP_NAME: 'proton-docs',
  APP_VERSION: '5.0.99',
  SENTRY_DSN: 'https://310cf7370b1242e8b06b9e67422975f8@sentry/62',
} as ProtonConfig

const diagnostics: SessionDiagnostics = {
  sdkVersion: '0.24.2',
  entries: [{ at: 1250, what: 'transport.disconnected', closeCode: 1006 }],
  error: undefined,
}
const tags = { condition: 'internalError', retryable: false, mode: 'private' } as const

describe('createSdkReporter', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()

  beforeEach(() => {
    fetch.mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    setSentryEnabled(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function sent() {
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
    const [url, init] = fetch.mock.calls[0]
    const [, , event] = String(init?.body).split('\n')
    return { url: String(url), headers: new Headers(init?.headers), event: JSON.parse(event) }
  }

  test("sends a stop to the SDK's project through the app's tunnel, redacted, with the app as host", async () => {
    const error = new Error('Failed on https://docs.proton.me/doc?mode=open&token=secret#password')

    createSdkReporter(production)?.report(error, { ...diagnostics, error }, tags)

    const { url, headers, event } = await sent()
    expect(url).toMatch(/^https:\/\/docs\.proton\.me\/api\/core\/v4\/reports\/sentry\/api\/111\/envelope\//)
    expect(headers.get('content-type')).toBe('application/x-sentry-envelope')
    expect(event.environment).toBe('proton.me')
    expect(event.tags).toMatchObject({ condition: 'internalError', hostProduct: 'proton-docs', hostVersion: '5.0.99' })
    expect(event.exception.values[0].value).toBe(
      'Failed on https://docs.proton.me/doc?mode=[Filtered]&token=[Filtered]#[Filtered]',
    )
  })

  test('sends nothing while the user does not allow crash reports', async () => {
    setSentryEnabled(false)

    createSdkReporter(production)?.report(undefined, diagnostics, { ...tags, condition: 'clientRejected' })

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetch).not.toHaveBeenCalled()
  })

  test("is off in a build without the app's DSN: anything but production", () => {
    expect(createSdkReporter({ ...production, SENTRY_DSN: undefined } as unknown as ProtonConfig)).toBeUndefined()
  })
})
