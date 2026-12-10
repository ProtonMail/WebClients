import { getDrive } from '~/drive-sdk/drive'
import { traceErrorSDK } from '@proton/docs-core/DriveSDK/traceErrorSDK'
import type { CoreApiEvent, ProtonDriveClient } from '@protontech/drive-sdk'
import { useEffect } from 'react'

import { type DocsSession, useDocsSession } from '~/session/docsSession'

type CoreEventListener = () => void

/**
 * Passes core events to Drive SDK and calls listeners.
 * There is only one CoreEventSubscriber instance per app. Each re-initialization requires a reset first.
 */
class CoreEventSubscriber {
  private drive: ProtonDriveClient
  // Registered by mounted components
  private listeners: Set<CoreEventListener>
  private unsubscribe: (() => void) | undefined

  constructor() {
    this.drive = getDrive()
    this.listeners = new Set()
  }

  initialize(subscribeToCoreEvents: DocsSession['subscribeToCoreEvents']) {
    if (this.unsubscribe) {
      throw new Error('Already subscribed. Reset the subscription first!')
    }

    this.unsubscribe = subscribeToCoreEvents(this.handleEvent.bind(this))
  }

  reset() {
    this.unsubscribe?.()
    this.unsubscribe = undefined
  }

  /**
   * @returns function that removes the listener
   */
  addListener(listener: CoreEventListener) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private async handleEvent(rawEvent: unknown) {
    try {
      const events = await this.drive.experimental.processCoreEvent(rawEvent as CoreApiEvent)
      if (events.some((event) => event.type === 'shared_with_me_updated')) {
        this.listeners.forEach((listener) => listener())
      }
    } catch (error) {
      CoreEventSubscriber.trace(error)
    }
  }

  private static trace(error: any) {
    traceErrorSDK(error, 'CoreEventsSubscription')
  }
}

let subscriber: CoreEventSubscriber
export function getCoreEventSubscriber() {
  if (!subscriber) {
    subscriber = new CoreEventSubscriber()
  }
  return subscriber
}

/**
 * Mount ONCE in the app.
 */
export function useCoreEventSubscription() {
  const { subscribeToCoreEvents } = useDocsSession()

  useEffect(() => {
    const coreEventSubscriber = getCoreEventSubscriber()
    coreEventSubscriber.initialize(subscribeToCoreEvents)
    return () => coreEventSubscriber.reset()
  }, [subscribeToCoreEvents])
}
