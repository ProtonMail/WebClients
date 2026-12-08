import metrics from '@proton/metrics/metricsInstance'

import { LOADER_DOCUMENT_TYPE } from './loaderDocumentType'

type UpdatesBucket = Parameters<(typeof metrics.docs_time_load_document_histogram)['observe']>[0]['Labels']['updates']

/** Mirrors `packages/docs-core/lib/Util/bucketNumberForUpdateCount.ts`, its `metricsBucketNumberForUpdateCount` */
export function bucketForUpdateCount(count: number): UpdatesBucket {
  if (count < 100) {
    return '10s'
  }
  if (count < 1000) {
    return '100s'
  }
  return '1000s'
}

/**
 * Observes a member's load of the document in `docs_time_load_document_histogram`, as `engine: v1`: from the Loader's
 * node step's start to its bootstrap step's end, in seconds, by the base state's number of updates. Only a private load
 * that opened its session sends it, as v0's `DocLoader` does, whose `PublicDocLoader` sends none.
 *
 * v0's window (`DocLoader.initialize`) is the same work: the node, keys, meta, realtime token and commit fetched in
 * parallel, then decrypted, the socket started but not awaited. v1's node step also reads the node's hierarchy, for
 * the node and the user's role: extra work, which counts here.
 */
export function reportLoadTime(startMs: number, endMs: number, updates: number) {
  metrics.docs_time_load_document_histogram.observe({
    Labels: { updates: bucketForUpdateCount(updates), engine: 'v1', docType: LOADER_DOCUMENT_TYPE },
    Value: Math.max(0, endMs - startMs) / 1000,
  })
}
