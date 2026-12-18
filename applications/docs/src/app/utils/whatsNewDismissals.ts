import type {
  EditorRequiresClientMethods,
  WhatsNewProduct,
} from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { getItem, setItem } from '@proton/shared/lib/helpers/storage'

// Bounds what the editor's iframe can make this page store: a feature's id, and the few features What's new announces
const FEATURE_ID = /^[a-z0-9-]{1,64}$/
const MAX_DISMISSED = 100

/** `product` comes from the editor's iframe */
function storageKey(product: WhatsNewProduct): string {
  if (product !== 'docs' && product !== 'sheets') {
    throw new Error(`Unknown What's new product: ${String(product)}`)
  }
  return `${product}-whats-new-dismissed`
}

function isFeatureId(id: unknown): id is string {
  return typeof id === 'string' && FEATURE_ID.test(id)
}

function read(product: WhatsNewProduct): string[] {
  try {
    const stored: unknown = JSON.parse(getItem(storageKey(product)) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isFeatureId) : []
  } catch {
    return []
  }
}

/**
 * Keeps the What's new features dismissed in each editor, one list for Docs and one for Sheets, in this page's
 * storage: WebKit can keep the editor iframe's, on another site, in memory only. For /doc's bridge and doc2's.
 */
export const whatsNewDismissals: Pick<EditorRequiresClientMethods, 'getWhatsNewDismissed' | 'dismissWhatsNew'> = {
  async getWhatsNewDismissed(product) {
    return read(product)
  },
  async dismissWhatsNew(product, ids) {
    const dismissed = new Set([...read(product), ...ids.filter(isFeatureId)])
    setItem(storageKey(product), JSON.stringify([...dismissed].slice(-MAX_DISMISSED)))
  },
}
