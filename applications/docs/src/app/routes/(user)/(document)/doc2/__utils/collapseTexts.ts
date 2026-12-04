import type { useNotifications } from '@proton/app-context/useNotifications'
import { c } from 'ttag'

/**
 * The line wherever Delete older revisions shows: the collapse signs every update as the user's (Squash Attribution),
 * which `/doc` never says (the realtime SDK's escape-size-locked spec, E7). `/doc2`'s own text.
 */
export function getCollapseAttributionText(): string {
  return c('Info').t`Everyone’s earlier edits will be saved as yours.`
}

/**
 * The toast for a Delete older revisions that failed. Copied from
 * `applications/docs/src/app/components/document/DocumentSizeLimitModal.tsx`, its `onFail`.
 */
export function notifyCollapseFailed(createNotification: ReturnType<typeof useNotifications>['createNotification']) {
  createNotification({
    type: 'error',
    text: c('Error').t`Failed to remove older revisions`,
  })
}
