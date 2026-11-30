import type { DocumentType } from '@proton/docs-shared/BasicTypes'

/**
 * The type of document the Loader opens, whose product its Loading Screen shows: the node step refuses any other.
 * Fixed, because the type is only known once the node is read, after the invite steps the screen already shows; a
 * future route opening several types must derive it, from its path or from the node. A module of its own, with no
 * runtime imports: the entry bundle's `PublicAppRootV2` reads it, and importing it from `loadDocument` would pull the
 * Loader, the realtime SDK and xstate into every page's entry bundle.
 */
export const LOADER_DOCUMENT_TYPE = 'doc' satisfies DocumentType
