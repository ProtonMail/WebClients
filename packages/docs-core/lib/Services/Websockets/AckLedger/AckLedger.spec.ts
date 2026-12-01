import type { LoggerInterface } from '@proton/docs-shared/logs'
import { AckLedger } from './AckLedger'
import type { ClientMessageWithDocumentUpdates } from '@proton/docs-proto/Generated/ClientMessage'
import type { ServerMessageWithMessageAcks } from '@proton/docs-proto/Generated/ServerMessage'
import metrics from '@proton/metrics/metricsInstance'

const mockMetric = vi.mocked(metrics.docs_document_updates_ack_error_total.increment)

describe('AckLedger', () => {
  let ledger: AckLedger

  const createService = (callback: () => void) =>
    new AckLedger(
      {
        info: vi.fn(),
      } as unknown as LoggerInterface,
      callback,
    )

  beforeEach(() => {
    ledger = createService(() => {})
  })

  afterEach(() => {
    ledger.destroy()
    mockMetric.mockClear()
  })

  describe('messagePosted', () => {
    it('should add to unconfirmed messages', () => {
      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }, { uuid: '2' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      expect(ledger.unconfirmedMessages.size).toBe(2)
    })
  })

  describe('getUnacknowledgedUpdates', () => {
    it('should return unconfirmed messages', () => {
      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }, { uuid: '2' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      expect(ledger.getUnacknowledgedUpdates().length).toBe(2)
    })
  })

  describe('hasUnacknowledgedMessages', () => {
    it('should be true as soon as an update is sent, before any threshold passes', () => {
      expect(ledger.hasUnacknowledgedMessages()).toBe(false)

      ledger.messagePosted({
        updates: { documentUpdates: [{ uuid: '1' }] },
      } as ClientMessageWithDocumentUpdates)

      expect(ledger.hasUnacknowledgedMessages()).toBe(true)
      expect(ledger.hasConcerningMessages()).toBe(false)
    })

    it('should be false once every update is acknowledged', () => {
      ledger.messagePosted({
        updates: { documentUpdates: [{ uuid: '1' }, { uuid: '2' }] },
      } as ClientMessageWithDocumentUpdates)

      ledger.messageAcknowledgementReceived({ acks: [{ uuid: '1' }] } as ServerMessageWithMessageAcks)
      expect(ledger.hasUnacknowledgedMessages()).toBe(true)

      ledger.messageAcknowledgementReceived({ acks: [{ uuid: '2' }] } as ServerMessageWithMessageAcks)
      expect(ledger.hasUnacknowledgedMessages()).toBe(false)
    })
  })

  describe('messageAcknowledgementReceived', () => {
    it('should remove from unconfirmed messages', () => {
      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }, { uuid: '2' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      const ackMessage = {
        acks: [{ uuid: '1' }],
      } as ServerMessageWithMessageAcks
      ledger.messageAcknowledgementReceived(ackMessage)

      expect(ledger.unconfirmedMessages.size).toBe(1)
    })

    it('should remove from concerning messages', () => {
      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }, { uuid: '2' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)
      ledger.concerningMessages.add('1')

      const ackMessage = {
        acks: [{ uuid: '1' }],
      } as ServerMessageWithMessageAcks
      ledger.messageAcknowledgementReceived(ackMessage)

      expect(ledger.concerningMessages.size).toBe(0)
    })

    it('should remove from errored messages', () => {
      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }, { uuid: '2' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)
      ledger.erroredMessages.add('1')

      const ackMessage = {
        acks: [{ uuid: '1' }],
      } as ServerMessageWithMessageAcks
      ledger.messageAcknowledgementReceived(ackMessage)

      expect(ledger.erroredMessages.size).toBe(0)
    })
  })

  describe('checkForUnackedMessages', () => {
    it('should add to concerning messages if concern threshold is passed', () => {
      vi.useFakeTimers()

      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      ledger.thresholdForConcern = () => 10

      vi.advanceTimersByTime(11)

      ledger.checkForUnackedMessages()

      expect(ledger.concerningMessages.size).toBe(1)
      expect(mockMetric).toHaveBeenCalledTimes(1)
      expect(mockMetric).toHaveBeenCalledWith(
        {
          type: 'concern_threshold',
        },
        1,
      )
    })

    it('should add to erorred messages if error threshold is passed', () => {
      vi.useFakeTimers()

      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      ledger.thresholdForError = () => 10

      vi.advanceTimersByTime(11)

      ledger.checkForUnackedMessages()

      expect(ledger.erroredMessages.size).toBe(1)
      expect(ledger.concerningMessages.size).toBe(0)
      expect(mockMetric).toHaveBeenCalledTimes(1)
      expect(mockMetric).toHaveBeenCalledWith(
        {
          type: 'error_threshold',
        },
        1,
      )
    })

    it('should notify of status change if messages are added', () => {
      vi.useFakeTimers()

      const mock = (ledger.notifyOfStatusChange = vi.fn())

      const message = {
        updates: {
          documentUpdates: [{ uuid: '1' }],
        },
      } as ClientMessageWithDocumentUpdates

      ledger.messagePosted(message)

      ledger.thresholdForConcern = () => 10

      vi.advanceTimersByTime(11)

      ledger.checkForUnackedMessages()

      expect(mock).toHaveBeenCalled()
    })
  })
})
