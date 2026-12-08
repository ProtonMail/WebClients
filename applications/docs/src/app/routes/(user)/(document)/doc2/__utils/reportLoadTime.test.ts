import metrics from '@proton/metrics/metricsInstance'

import { bucketForUpdateCount, reportLoadTime } from './reportLoadTime'

vi.mock('@proton/metrics/metricsInstance', () => ({
  default: { docs_time_load_document_histogram: { observe: vi.fn() } },
}))

describe('reportLoadTime', () => {
  test("observes the load in seconds, as v1's, for a text document, by its number of updates", () => {
    reportLoadTime(1_000, 3_500, 120)

    expect(metrics.docs_time_load_document_histogram.observe).toHaveBeenCalledExactlyOnceWith({
      Labels: { updates: '100s', engine: 'v1', docType: 'doc' },
      Value: 2.5,
    })
  })
})

describe('bucketForUpdateCount', () => {
  test.each([
    [0, '10s'],
    [99, '10s'],
    [100, '100s'],
    [999, '100s'],
    [1000, '1000s'],
  ])('%i updates are in %s, as v0 buckets them', (count, bucket) => {
    expect(bucketForUpdateCount(count)).toBe(bucket)
  })
})
