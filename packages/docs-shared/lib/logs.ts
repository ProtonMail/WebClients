/* eslint-disable no-console */
import { Availability, AvailabilityTypes } from '@proton/utils/availability'

import { getIsIframe } from '@proton/shared/lib/helpers/browser'
import { BridgeOriginProvider } from './Bridge/BridgeOriginProvider'
import { traceError } from '@proton/shared/lib/helpers/sentry'

type DebugLogDetail = {
  type: string
  times: Date[]
}

// This is to be safe and to avoid [object Object] appearing, forces the consumer to make the necessary changes for compatibility
interface HasToString {
  toString: () => string
}

type Args = (string | number | boolean | HasToString | object | undefined | null)[]
type LogTypes = 'error' | 'warn' | 'debug' | 'info'

const toString = (args: Args): string => {
  return args
    .map((arg: any) => {
      if (typeof arg === 'object' && arg.toString() === '[object Object]') {
        return Object.keys(arg)
          .map((key) => {
            if (['string', 'number', 'boolean'].includes(typeof arg[key])) {
              return `${key}:${arg[key]}`
            }
          })
          .join(' ')
      }
      return arg?.toString()
    })
    .join(' ')
}

type ReportTags = Record<string, string | number | boolean>

/** What an editor frame's report carries to Sentry besides its error */
type ErrorReportContext = {
  tags?: ReportTags
  extra?: Record<string, unknown>
}

/** An error as it crosses from the editor frame to its parent: what Sentry needs to group it and symbolicate its stack */
type SerializedError = {
  name: string
  message: string
  stack?: string
}

/** An editor frame's report, which its parent sends to Sentry */
const FRAME_REPORT_MESSAGE = '@proton/docs-shared/logs:frameReport'

type FrameReportMessage = {
  type: typeof FRAME_REPORT_MESSAGE
  error: SerializedError
  tags: ReportTags
  extra: Record<string, unknown>
}

/** What an editor frame from before `FRAME_REPORT_MESSAGE` posts for its `Logger.error` */
const LEGACY_FRAME_REPORT_MESSAGE = '@proton/utils/logs:report'

/** The `normalizeDepth` of `@proton/shared`'s Sentry setup: anything deeper in `extra` is dropped there anyway */
const MAX_EXTRA_DEPTH = 5

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/**
 * What a value is, such as `[object Event]` or `[object String]`, without anything it holds. A class instance gives its
 * class's name; a plain object's own `constructor` property, which parsed JSON can set to any text, is never read.
 */
export const typeOf = (value: unknown): string => {
  try {
    const constructor =
      typeof value === 'object' && value !== null ? Object.getPrototypeOf(value)?.constructor : undefined
    const name = typeof constructor === 'function' ? constructor.name : undefined
    return name && /^[\w$]{1,64}$/.test(name) ? `[object ${name}]` : Object.prototype.toString.call(value)
  } catch {
    // A proxy's trap may throw
    return '[object Unknown]'
  }
}

/** Whether a value is an Error, also one made in another frame */
export const isError = (value: unknown): value is Error =>
  value instanceof Error || Object.prototype.toString.call(value) === '[object Error]'

/**
 * An Error keeps its message. Any other value sends only its type: its text could be anything, document text included.
 */
const serializeError = (error: unknown): SerializedError => {
  if (isError(error)) {
    return { name: error.name, message: error.message, stack: error.stack }
  }
  return { name: 'Error', message: `Non-Error reported: ${typeOf(error)}` }
}

/** A copy of `value` that `postMessage` can clone: functions and class instances would throw a `DataCloneError` */
const toCloneable = (value: unknown, depth = 0): unknown => {
  if (value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value)) {
    return value
  }
  if (isError(value)) {
    return serializeError(value)
  }
  if (depth < MAX_EXTRA_DEPTH && Array.isArray(value)) {
    return value.map((item) => toCloneable(item, depth + 1))
  }
  if (depth < MAX_EXTRA_DEPTH && isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toCloneable(item, depth + 1)]))
  }
  return typeOf(value)
}

const deserializeError = ({ name, message, stack }: SerializedError): Error => {
  const error = new Error(message)
  error.name = name
  // Sentry reads the frames from the stack, so the editor's own lines still symbolicate
  error.stack = stack
  return error
}

const isFrameReportMessage = (data: unknown): data is FrameReportMessage =>
  isPlainObject(data) &&
  data.type === FRAME_REPORT_MESSAGE &&
  isPlainObject(data.error) &&
  typeof data.error.name === 'string' &&
  typeof data.error.message === 'string' &&
  (data.error.stack === undefined || typeof data.error.stack === 'string') &&
  isPlainObject(data.tags) &&
  Object.values(data.tags).every((tag) => ['string', 'number', 'boolean'].includes(typeof tag)) &&
  isPlainObject(data.extra)

/**
 * Reports an error to Sentry. The main frame sends it with its own client. An editor frame has no Sentry client of its
 * own: it posts the error to its parent, which sends it with its client, so that the user's crash report setting and
 * the parent's tags (such as `engine`) apply.
 */
export const reportError = (error: unknown, context: ErrorReportContext = {}) => {
  if (!getIsIframe()) {
    traceError(error, context)
    return
  }
  const message: FrameReportMessage = {
    type: FRAME_REPORT_MESSAGE,
    error: serializeError(error),
    tags: context.tags ?? {},
    extra: toCloneable(context.extra ?? {}) as Record<string, unknown>,
  }
  window.parent.postMessage(message, BridgeOriginProvider.GetClientOrigin())
}

/** A `Logger.error`'s arguments besides its Error, as Sentry's `extra`: an object, as Sentry discards one that isn't */
const toExtra = (args: Args): Record<string, unknown> => (args.length > 0 ? { args } : {})

const report = (tag: string, ...args: Args) => {
  const error = args.find((arg) => arg instanceof Error)
  reportError(error || new Error(toString(args)), {
    tags: { tag },
    ...(error && { extra: toExtra(args.filter((arg) => arg !== error)) }),
  })
}

/** Whether a message comes from an editor frame, the only frames whose reports the parent sends */
const isFromEditorFrame = (event: MessageEvent) =>
  event.origin === new URL(BridgeOriginProvider.GetEditorOrigin()).origin

let isListeningForFrameReports = false

/** The editor frames' reports a page sends at most, so that an editor failing in a loop can't flood Sentry */
const MAX_FRAME_REPORTS = 50
let frameReportCount = 0

/**
 * Sends the editor frames' reports to Sentry, once for the page however many loggers it has. Done by every main frame
 * `Logger`.
 */
const listenForFrameReports = () => {
  if (isListeningForFrameReports) {
    return
  }
  isListeningForFrameReports = true

  window.addEventListener('message', (event) => {
    const { data } = event
    const isReport =
      isPlainObject(data) && (data.type === FRAME_REPORT_MESSAGE || data.type === LEGACY_FRAME_REPORT_MESSAGE)
    if (!isReport || !isFromEditorFrame(event) || frameReportCount >= MAX_FRAME_REPORTS) {
      return
    }
    frameReportCount += 1
    if (data.type === FRAME_REPORT_MESSAGE) {
      if (isFrameReportMessage(data)) {
        // Every report from the editor frame is tagged as the editor's, its Logger's included
        traceError(deserializeError(data.error), { tags: { ...data.tags, editor: true }, extra: data.extra })
      } else {
        traceError(new Error(`${FRAME_REPORT_MESSAGE} message is malformed`), { tags: { tag: 'docs-shared' } })
      }
      return
    }
    if (typeof data.tag === 'string' && Array.isArray(data.args)) {
      report(data.tag, ...data.args)
    } else {
      report(
        'docs-shared',
        new Error(`${LEGACY_FRAME_REPORT_MESSAGE} message does not contain args or is not spreadable`),
      )
    }
  })
}

/**
 * Interface for a logger system that supports different levels of logging.
 * The logger can work within iframes.
 * All logs are kept in memory and can be sent to customer support at the choice of the customer.
 * No private or sensitive information should be ever logged using any of these methods.
 * PII is what that ties back to the user. Eg: account information, keys, media metadata (filename, size, etc..), network setup, browser setup and so on.
 */
export interface LoggerInterface {
  /**
   * Logs debug-level messages, useful for development and troubleshooting.
   * @param args - The messages or objects to log. Do not include private or sensitive information.
   */
  debug(...args: Args): void

  /**
   * Logs informational messages, typically used for general logging of application flow.
   * @param args - The messages or objects to log. Do not include private or sensitive information.
   */
  info(...args: Args): void

  /**
   * Logs warning messages, indicating a potential issue or important situation to monitor.
   * @param args - The messages or objects to log. Do not include private or sensitive information.
   */
  warn(...args: Args): void

  /**
   * Logs error messages, typically used for logging errors and exceptions.
   * @param args - The messages or objects to log. Do not include private or sensitive information.
   */
  error(...args: Args): void

  getLogs(): string

  /**
   * Initiates the download of the logged messages in memory.
   */
  downloadLogs(): void

  /**
   * Clears all logged messages from the logger.
   */
  clearLogs(): void

  setEnabled(enabled: boolean): void
}

export class Logger implements LoggerInterface {
  private identifier: string

  private stack: [string, DebugLogDetail][] = []

  private verbose: boolean = false

  private enabled: boolean = true

  constructor(
    identifier: string,
    debugKey?: string,
    private limit = 10_000,
  ) {
    this.identifier = identifier
    this.verbose = typeof debugKey !== 'undefined' && localStorage.getItem(debugKey) === 'true'
    this.listen()
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
  }

  public debug(...args: Args): void {
    if (this.verbose) {
      console.log(...this.logWithColorParams(), ...args)
      this.save(toString(args), 'warn')
    }
  }

  public info(...args: Args): void {
    if (this.enabled) {
      console.log(...this.logWithColorParams(), ...args)
      this.save(toString(args), 'info')
    }
  }

  public warn(...args: Args): void {
    if (this.enabled) {
      console.warn(...args)
      this.save(toString(args), 'warn')
    }
  }

  public error(...args: Args): void {
    if (this.enabled) {
      console.error(...args)
      this.save(toString(args), 'error')
      report(this.identifier, ...args)
      Availability.mark(AvailabilityTypes.ERROR)
    }
  }

  public downloadLogs(): void {
    const logData = this.getLogs()
    if (!logData) {
      return
    }

    const elm = document.createElement('a')
    elm.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(logData))
    elm.setAttribute('download', `proton-${this.identifier}-debug.log`)
    elm.style.display = 'none'
    document.body.appendChild(elm)
    elm.click()
    document.body.removeChild(elm)
  }

  public clearLogs(): void {
    this.stack.splice(0, this.stack.length)
  }

  public getLogs(): string {
    let buffer = ''
    for (const [message, details] of this.stack) {
      buffer += `${JSON.stringify(Object.assign(details, { message }))}\n`
    }
    return buffer
  }

  private save(message: string, type: LogTypes, time = new Date()): void {
    const [lastMessage, lastDetails] = this.stack.at(this.stack.length - 1) || []
    // To avoid logging a lot of the same message we log a timer if previous message is exactly the same
    if (lastMessage === message && lastDetails) {
      this.stack.splice(this.stack.length - 1, 1, [
        message,
        {
          type,
          times: [...lastDetails.times, time],
        },
      ])
    } else {
      this.stack.push([
        message,
        {
          type,
          times: [time],
        },
      ])
    }

    if (this.stack.length > this.limit) {
      this.stack.shift()
    }
  }

  private logWithColorParams(): string[] {
    const date = new Date()
    const timeString = `${date.toLocaleTimeString().replace(' PM', '').replace(' AM', '')}.${date.getMilliseconds()}`
    return [`%c${this.identifier}%c${timeString}`, 'color: font-weight: bold; margin-right: 4px', 'color: gray']
  }

  private listen(): void {
    const isMainFrame = !getIsIframe()

    window.addEventListener('keydown', (event) => {
      // Mac/Windows/Linux: Press Ctrl + Shift + H (uppercase)
      if (event.ctrlKey && event.shiftKey && event.key === 'H') {
        // Download logs from current frame
        this.downloadLogs()

        // If we're in a child frame, we postMessage to the parent
        if (!isMainFrame) {
          window.parent.postMessage({ type: '@proton/utils/logs:downloadLogs' }, '*')
        }
      }
    })

    // For main frame, we listen to child frames padding over the keyboard event
    if (isMainFrame) {
      window.addEventListener('message', (event) => {
        if (event.data?.type === '@proton/utils/logs:downloadLogs' && isFromEditorFrame(event)) {
          this.downloadLogs()
        }
      })
      listenForFrameReports()
    }
  }
}
