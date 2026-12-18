import type {
  EditorRequiresClientMethods,
  WhatsNewProduct,
} from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { useCallback, useEffect, useState } from 'react'

import { reportErrorToSentry } from '../../Utils/errorMessage'

/**
 * The editor's What's new dismissals, kept by the client, whose storage lasts where this iframe's may not:
 * `whatsNewDismissed` is null until the client answers, and What's new waits for it.
 */
export function useWhatsNewDismissals(clientInvoker: EditorRequiresClientMethods, product: WhatsNewProduct) {
  const [whatsNewDismissed, setWhatsNewDismissed] = useState<readonly string[] | null>(null)

  useEffect(() => {
    let ignore = false
    clientInvoker
      .getWhatsNewDismissed(product)
      .then((dismissed) => {
        if (!ignore) {
          setWhatsNewDismissed(dismissed)
        }
      })
      .catch((error) => {
        reportErrorToSentry(error)
        // The editor's own storage still keeps them
        if (!ignore) {
          setWhatsNewDismissed([])
        }
      })
    return () => {
      ignore = true
    }
  }, [clientInvoker, product])

  const dismissWhatsNew = useCallback(
    (ids: readonly string[]) => {
      setWhatsNewDismissed((dismissed) => [...(dismissed ?? []), ...ids])
      void clientInvoker.dismissWhatsNew(product, [...ids]).catch(reportErrorToSentry)
    },
    [clientInvoker, product],
  )

  return { whatsNewDismissed, dismissWhatsNew }
}
