import { getSentryTunnelOptions } from '@proton/shared/lib/helpers/sentry'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import type { SdkReporter } from '@proton-docs/realtime-sdk'
import { createSentryReporter } from '@proton-docs/realtime-sdk/sentry'

/**
 * The realtime SDK's own Sentry project, `docs-realtime-sdk` (111), in the form of the app's DSN in `appConfig.ts`:
 * public, and rewritten to the API's Sentry tunnel as that one is.
 */
const REALTIME_SDK_SENTRY_DSN = 'https://a7b3f931de674cf39ebd73e63aa8b9bf@sentry/111'

/**
 * Where a realtime client reports its sessions' stops on a bug (`internalError`, `encryptionFailed`, `clientRejected`):
 * the SDK's own Sentry project, through the app's tunnel, while the user allows crash reports, with the app's redaction.
 * Those stops go there only, not also to the app's project (`useSessionTelemetry`). Undefined where the app sends
 * nothing to Sentry either: a build that isn't production's, or localhost.
 */
export function createSdkReporter(config: ProtonConfig): SdkReporter | undefined {
  const options = getSentryTunnelOptions(config, REALTIME_SDK_SENTRY_DSN)
  return (
    options && createSentryReporter({ ...options, host: { product: config.APP_NAME, version: config.APP_VERSION } })
  )
}
