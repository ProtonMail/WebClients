import type { HistoryEntry } from '@proton-docs/realtime-sdk'
import { Item, decodeUpdate } from 'yjs'

import { getSha1Hex } from './debugDownloads'

// Adapted from `packages/docs-core/lib/utils/create-update-timeline.ts`, which doc2 must not import. It reads the
// session's History Log, whose updates are already decompressed, and leaves out the spreadsheet info: doc2 opens
// documents only. It holds no document content: authors, sizes, struct types and ids, hashes and the names of the
// shared types an update touches.

export type UpdateTimelineEntry = {
  timestamp: number
  authorAddress: string
  size: number
  structCount: number
  structClientIds: number[]
  structTypes: string[]
  deleteSet: Record<number, number>
  hash: string
  affectedParents: string[]
}

type TimelineUpdate = Pick<HistoryEntry, 'timestamp' | 'authorAddress' | 'content'>

/** One entry per update, in order, as /doc's Download Update Metadata writes them in `update-timeline.json` */
export async function getUpdateTimeline(updates: TimelineUpdate[]): Promise<Blob> {
  const entries: UpdateTimelineEntry[] = []
  for (const update of updates) {
    entries.push(await createUpdateTimelineEntry(update))
  }
  return new Blob([JSON.stringify({ entries }, null, 2)], { type: 'application/json' })
}

async function createUpdateTimelineEntry({ timestamp, authorAddress, content }: TimelineUpdate) {
  const decoded = decodeUpdate(content)
  const structClientIds = new Set<number>()
  const structTypes = new Set<string>()
  const affectedParents = new Set<string>()
  let structCount = 0
  for (const struct of decoded.structs) {
    structClientIds.add(struct.id.client)
    structTypes.add(struct.constructor.name)
    if (struct instanceof Item) {
      if (struct.parentSub) {
        affectedParents.add(struct.parentSub)
      }
      if (typeof struct.parent === 'string') {
        affectedParents.add(struct.parent)
      }
    }
    structCount++
  }
  const deleteSet: Record<number, number> = {}
  for (const [clientId, items] of decoded.ds.clients) {
    deleteSet[clientId] = items.length
  }
  return {
    timestamp,
    authorAddress,
    size: content.byteLength,
    structCount,
    structClientIds: Array.from(structClientIds),
    structTypes: Array.from(structTypes),
    deleteSet,
    hash: await getSha1Hex(content),
    affectedParents: Array.from(affectedParents),
  }
}
