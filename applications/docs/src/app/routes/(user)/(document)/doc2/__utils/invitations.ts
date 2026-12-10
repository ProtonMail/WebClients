import { generateInvitationUid } from '@proton/drive/sdk'
import { getDrive } from '~/drive-sdk/drive'
import { queryInvitationDetails } from '@proton/shared/lib/api/drive/invitation'
import { queryUserLinkAccess } from '@proton/shared/lib/api/drive/link'
import type { SHARE_MEMBER_PERMISSIONS } from '@proton/shared/lib/drive/permissions'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import type { ShareInvitationDetailsPayload } from '@proton/shared/lib/interfaces/drive/invitation'
import type { PrivateNodeMeta } from '@proton-docs/realtime-sdk'

type PendingInvitation = { ShareID: string; VolumeID: string; InvitationID: string }

type UserLinkAccessResponse = {
  ContextShare?: { ShareID: string; LinkID: string; VolumeID: string } | null
  Invitations?: PendingInvitation[] | null
}

type InvitationDetails = {
  invitation: PendingInvitation
  sharedLinkId: string
  /** A bitfield, and a higher value grants more: viewer < editor < admin editor. */
  permissions: SHARE_MEMBER_PERMISSIONS
}

/** Acceptances in flight by invitation UID, so that a run opening the document again waits on the same one */
const acceptancesInProgress = new Map<string, Promise<void>>()

/**
 * The user's pending invitations to accept for the document, by UID, in the order to accept them: none when they
 * have access already or no invitation. It asks the API about this document only, so an open never waits on the
 * user's other invitations, and rejects when that fails. Adapted from
 * `applications/docs/src/app/components/document/DocumentViewer/PrivateDocumentInviteGate.tsx`, without the component.
 */
export async function findPendingInvitations(
  api: Api,
  { volumeId, linkId }: PrivateNodeMeta,
  signal: AbortSignal,
): Promise<string[]> {
  const access = await api<UserLinkAccessResponse>({
    ...queryUserLinkAccess({ volumeId, linkId }),
    signal,
    silence: true,
  })
  const invitations = access.Invitations ?? []
  if (access.ContextShare || invitations.length === 0) {
    return []
  }
  const chosen = invitations.length === 1 ? invitations : await chooseInvitations(api, invitations, linkId, signal)
  return chosen.map((invitation) => generateInvitationUid(invitation.ShareID, invitation.InvitationID))
}

/**
 * user-link-access also returns invitations to the folders above the document, in no set order, and without the
 * shared link or the permissions, so look each one up. The document's own invitation is always accepted, and a
 * folder's too when it grants more, so an editor of the folder who is a viewer of the document can edit it. Copied from
 * `applications/docs/src/app/components/document/DocumentViewer/PrivateDocumentInviteGate.tsx`, its `chooseInvitations`
 * (web/clients !31673 at 1210e6ab580), with `fetchInvitationDetails` and `grantingMost`.
 */
async function chooseInvitations(api: Api, invitations: PendingInvitation[], linkId: string, signal: AbortSignal) {
  const lookups = await Promise.allSettled(
    invitations.map((invitation) => fetchInvitationDetails(api, invitation, signal)),
  )
  // A failed lookup is skipped: acting on the others beats no access, and those not accepted stay pending in Drive
  const found = lookups.flatMap((lookup) => (lookup.status === 'fulfilled' ? [lookup.value] : []))
  if (found.length === 0) {
    throw (lookups[0] as PromiseRejectedResult).reason
  }

  const ownInvitation = found.find((details) => details.sharedLinkId === linkId)
  const folderInvitations = found.filter((details) => details !== ownInvitation)
  if (!ownInvitation) {
    return [grantingMost(folderInvitations).invitation]
  }
  if (folderInvitations.length === 0) {
    return [ownInvitation.invitation]
  }
  const bestFolderInvitation = grantingMost(folderInvitations)
  return bestFolderInvitation.permissions > ownInvitation.permissions
    ? [ownInvitation.invitation, bestFolderInvitation.invitation]
    : [ownInvitation.invitation]
}

async function fetchInvitationDetails(
  api: Api,
  invitation: PendingInvitation,
  signal: AbortSignal,
): Promise<InvitationDetails> {
  const details = await api<ShareInvitationDetailsPayload>({
    ...queryInvitationDetails(invitation.InvitationID),
    signal,
    silence: true,
  })
  return { invitation, sharedLinkId: details.Link.LinkID, permissions: details.Invitation.Permissions }
}

function grantingMost(candidates: InvitationDetails[]) {
  return candidates.reduce((most, candidate) => (candidate.permissions > most.permissions ? candidate : most))
}

/** Accepts the invitation through Drive's client, once however many runs ask; rejects when that fails */
export function acceptInvitation(invitationUid: string): Promise<void> {
  let acceptance = acceptancesInProgress.get(invitationUid)
  if (!acceptance) {
    acceptance = getDrive()
      .acceptInvitation(invitationUid)
      .finally(() => acceptancesInProgress.delete(invitationUid))
    acceptancesInProgress.set(invitationUid, acceptance)
  }
  return acceptance
}

/**
 * The sessionStorage key of the one-shot marker a public link leaves when it accepted an invite and redirects:
 * `{ node: "<volumeId>/<linkId>", type: <document type> }`. `public/assets/doc2-boot.js` reads it too, before the app
 * runs, to paint that type's Loading Screen.
 */
const ACCEPTED_KEY = 'doc2-invite-accepted'

type AcceptedInviteMarker = { node: string; type: string }

function nodeKey({ volumeId, linkId }: PrivateNodeMeta): string {
  return `${volumeId}/${linkId}`
}

function readMarker(): AcceptedInviteMarker | undefined {
  const marker: unknown = JSON.parse(sessionStorage.getItem(ACCEPTED_KEY) ?? 'null')
  return marker && typeof marker === 'object' && 'node' in marker && typeof marker.node === 'string'
    ? { node: marker.node, type: 'type' in marker && typeof marker.type === 'string' ? marker.type : '' }
    : undefined
}

/**
 * Leaves the one-shot marker for the private open the public link redirects to, after accepting an invite to the
 * document of `documentType`: that open then skips its own invite check, and its boot screens show the type's Loading
 * Screen from the first paint. In this tab's sessionStorage, which the redirect keeps.
 */
export function markInviteAccepted(nodeMeta: PrivateNodeMeta, documentType: string): void {
  try {
    sessionStorage.setItem(ACCEPTED_KEY, JSON.stringify({ node: nodeKey(nodeMeta), type: documentType }))
  } catch {
    // No storage: the private open checks for an invite, and finds none
  }
}

/**
 * The document type the marker names for the document a private `/doc` URL's `search` opens, leaving it in place:
 * for the boot screens, which render before the run takes it. As `public/assets/doc2-boot.js` reads it.
 */
export function peekAcceptedInviteType(search: string): string | undefined {
  try {
    const params = new URLSearchParams(search)
    const marker = readMarker()
    return marker && marker.node === `${params.get('volumeId')}/${params.get('linkId')}` ? marker.type : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether the marker names this document, leaving it in place: for the Loading Screen's first status, which a render
 * reads, so it says "Opening document…", not "Checking invitations…", while the run takes the marker.
 */
export function hasInviteAccepted(nodeMeta: PrivateNodeMeta): boolean {
  try {
    return readMarker()?.node === nodeKey(nodeMeta)
  } catch {
    return false
  }
}

/**
 * Whether a public link just accepted an invite to this document and redirected here. Takes the marker, whichever
 * document it names, so it answers true once at most: a reload, a retry or another open checks as usual.
 */
export function takeInviteAccepted(nodeMeta: PrivateNodeMeta): boolean {
  try {
    return readMarker()?.node === nodeKey(nodeMeta)
  } catch {
    return false
  } finally {
    try {
      sessionStorage.removeItem(ACCEPTED_KEY)
    } catch {
      // No storage, so no marker
    }
  }
}
