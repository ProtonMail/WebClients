import { startSharedListening } from '@proton/redux-shared-store/sharedListeners'

import {
  sessionVerificationEventLoopV5Listener,
  sessionVerificationListener,
} from '@proton/account-security/sessionVerification/listener'
import { startAccountSessionsListener } from '@proton/account/accountSessions/listener'
import { startPersistListener } from '@proton/account/persist/listener'
import type { DocsState } from './rootReducer'
import type { AppStartListening } from './store'

export function start({
  startListening,
  persistTransformer,
}: {
  startListening: AppStartListening
  persistTransformer?: (state: DocsState) => any
}) {
  startSharedListening(startListening)
  sessionVerificationListener(startListening)
  sessionVerificationEventLoopV5Listener(startListening)
  if (persistTransformer) {
    startPersistListener(startListening, persistTransformer)
  }
  startAccountSessionsListener(startListening)
}
