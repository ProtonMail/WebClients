import type { PublicSession, Session } from '@proton-docs/realtime-sdk'

/**
 * A member's session, or a visitor's at a share link, which has no squash. Here, not in `loadDocument.ts`, so what the
 * shell loads before the document's page (the engine fallback's boundary) can read a session without loading the
 * loader and the realtime SDK with it.
 */
export type DocumentSession = Session | PublicSession

/** The session's comments, when on: a member's as an admin or editor, a visitor's as a public editor */
export function commentsOf(session: DocumentSession | undefined): Session['comments'] | undefined {
  return session && 'comments' in session ? session.comments : undefined
}
