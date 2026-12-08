import type { ErrorInfo } from 'react'
import { isError, reportError, typeOf } from '@proton/docs-shared/logs'

/** Reports an editor error to Sentry, which the client sends: the editor frame has no Sentry client of its own */
export const reportErrorToSentry = (error: unknown, errorInfo?: ErrorInfo, extra: Record<string, unknown> = {}) => {
  console.error(error, errorInfo)

  reportError(error, {
    tags: {
      editor: true,
    },
    extra: {
      ...extra,
      errorInfo: errorInfo ?? {},
    },
  })
}

/** What the editor reports for an uncaught error or an unhandled rejection whose value isn't an Error */
const NON_ERROR_MESSAGES = {
  error: 'Non-Error uncaught error',
  unhandledrejection: 'Non-Error promise rejection',
} as const

/**
 * Reports what nothing caught: an `error` event's error, or an `unhandledrejection` event's reason. An Error keeps its
 * message and stack. Any other value, such as a string, could hold document text: it's reported with a fixed message
 * and its type only.
 */
export const reportUncaughtToSentry = (value: unknown, source: keyof typeof NON_ERROR_MESSAGES) => {
  if (isError(value)) {
    reportErrorToSentry(value, undefined, { source })
    return
  }
  reportErrorToSentry(new Error(NON_ERROR_MESSAGES[source]), undefined, { source, valueType: typeOf(value) })
}
