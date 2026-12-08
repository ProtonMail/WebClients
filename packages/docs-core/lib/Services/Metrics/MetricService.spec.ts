import metrics from '@proton/metrics/metricsInstance'
import { MetricService } from './MetricService'
import type { Api } from '@proton/shared/lib/interfaces/Api'

vi.mock('@proton/metrics/metricsInstance')

describe('MetricService', () => {
  let metricService: MetricService

  beforeEach(() => {
    const api = {} as unknown as Api

    metricService = new MetricService(api, 'private')

    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()

    metricService.destroy()
  })

  describe('initialize', () => {
    it('should heartbeat once immediately', () => {
      const spy = vi.spyOn(metricService, 'heartbeat')

      metricService.initialize()

      expect(spy).toHaveBeenCalled()
    })

    it('should heartbeat every 60 seconds', () => {
      const spy = vi.spyOn(metricService, 'heartbeat')

      metricService.initialize()

      expect(spy).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(60_000)

      expect(spy).toHaveBeenCalledTimes(2)
    })
  })

  describe('heartbeat', () => {
    it('should increment the docs_open_documents_heartbeat_total metric', () => {
      metricService.heartbeat()

      expect(metrics.docs_open_documents_heartbeat_total.increment).toHaveBeenCalled()
    })

    it("labels it v0 without the load's engine, as in the public app", () => {
      metricService.heartbeat()

      expect(metrics.docs_open_documents_heartbeat_total.increment).toHaveBeenCalledWith(
        expect.objectContaining({ docType: 'private', engine: 'v0' }),
      )
    })
  })

  describe("with the load's engine", () => {
    let picked: 'v0' | 'v1' | undefined
    let listeners: Set<() => void>
    let engineService: MetricService
    const increment = () => vi.mocked(metrics.docs_open_documents_heartbeat_total.increment)

    const pick = (engine: 'v0' | 'v1') => {
      picked = engine
      listeners.forEach((listener) => listener())
    }

    beforeEach(() => {
      picked = undefined
      listeners = new Set()
      increment().mockClear()
      engineService = new MetricService({} as unknown as Api, 'private', {
        getPicked: () => picked,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
      })
    })

    afterEach(() => {
      engineService.destroy()
    })

    it('sends the first heartbeat once the load picks, with its engine', () => {
      engineService.initialize()
      expect(increment()).not.toHaveBeenCalled()

      pick('v1')

      expect(increment()).toHaveBeenCalledTimes(1)
      expect(increment()).toHaveBeenCalledWith(expect.objectContaining({ engine: 'v1' }))
      expect(listeners.size).toBe(0)

      vi.advanceTimersByTime(10_000)
      expect(increment()).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(50_000)
      expect(increment()).toHaveBeenCalledTimes(2)
      expect(increment()).toHaveBeenLastCalledWith(expect.objectContaining({ engine: 'v1' }))
    })

    it('sends it at once when the load has already picked', () => {
      picked = 'v1'
      engineService.initialize()

      expect(increment()).toHaveBeenCalledTimes(1)
      expect(increment()).toHaveBeenCalledWith(expect.objectContaining({ engine: 'v1' }))
    })

    it("sends it as v0's after 10 seconds when the load picks none, as on the homepage", () => {
      engineService.initialize()
      vi.advanceTimersByTime(9_999)
      expect(increment()).not.toHaveBeenCalled()

      vi.advanceTimersByTime(1)

      expect(increment()).toHaveBeenCalledTimes(1)
      expect(increment()).toHaveBeenCalledWith(expect.objectContaining({ engine: 'v0' }))
      expect(listeners.size).toBe(0)
    })

    it('stops waiting when destroyed', () => {
      engineService.initialize()
      engineService.destroy()
      vi.advanceTimersByTime(60_000)

      expect(increment()).not.toHaveBeenCalled()
      expect(listeners.size).toBe(0)
    })
  })
})
