import { useConfig } from '@proton/app-context/useConfig'
import { useMemo } from 'react'
import { Application } from '@proton/docs-core/Application/Application'
import { useUnleashClient } from '@unleash/proxy-client-react'
import { getDrive } from '~/drive-sdk/drive'
import { APPS } from '@proton/shared/lib/constants'
import config from '~/config'
import { loggerForSDK } from '~/drive-sdk/logger'
import { useDocsSession } from '~/session/docsSession'
import { engineForMetrics } from '~/utils/engine'

export function useInitializeApplication() {
  const { api, uid, useInitializeDrive, useV0Dependencies } = useDocsSession()
  const { API_URL } = useConfig()
  const initializeDriveSDK = useInitializeDrive()
  const unleashClient = useUnleashClient()
  const { getCacheConfig, getVerificationKey, createDocumentNode } = useV0Dependencies()

  const application = useMemo(() => {
    // This is private application, public one is in PublicApplicationContent
    const application = new Application(
      api,
      undefined,
      {
        apiUrl: API_URL,
        uid,
      },
      'private',
      config.APP_NAME,
      config.APP_VERSION,
      unleashClient,
      {
        cacheConfig: getCacheConfig?.(),
        getVerificationKey,
        createDocumentNode,
        engineForMetrics,
      },
    )

    const drive = getDrive()
    // Only initialize if not already initialized
    if (!drive) {
      initializeDriveSDK({
        appName: APPS.PROTONDOCS,
        appVersion: config.APP_VERSION,
        logging: loggerForSDK(application.logger),
      })
    }

    return application
    // Ensure only one application instance is created
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return application
}
