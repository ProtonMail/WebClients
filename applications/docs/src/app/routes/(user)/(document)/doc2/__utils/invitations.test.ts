import { generateInvitationUid, getDrive } from '@proton/drive/sdk'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import {
  acceptInvitation,
  findPendingInvitations,
  hasInviteAccepted,
  markInviteAccepted,
  peekAcceptedInviteType,
  takeInviteAccepted,
} from './invitations'

vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))

const NODE_META = { volumeId: 'VOLUME', linkId: 'LINK' }
const INVITATION = { ShareID: 'SHARE', VolumeID: 'VOLUME', InvitationID: 'INVITATION' }
const acceptInvitationInDrive = vi.fn(async (_uid: string) => {})

function answering(access: object) {
  return vi.fn(async () => access) as unknown as Api & ReturnType<typeof vi.fn>
}

describe('findPendingInvitations', () => {
  test("asks the API about this document only, and answers its one invitation's UID, looking nothing up", async () => {
    const api = answering({ Invitations: [INVITATION] })

    await expect(findPendingInvitations(api, NODE_META, new AbortController().signal)).resolves.toEqual([
      generateInvitationUid('SHARE', 'INVITATION'),
    ])
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'drive/v2/user-link-access',
        params: { VolumeID: 'VOLUME', ShareID: undefined, LinkID: 'LINK' },
        silence: true,
      }),
    )
  })

  test.each([
    {
      user: 'with access already',
      access: { ContextShare: { ShareID: 'S', LinkID: 'L', VolumeID: 'V' }, Invitations: [INVITATION] },
    },
    { user: 'without an invite', access: { Invitations: [] } },
    { user: 'whose answer lists nothing', access: {} },
  ])('answers none for a user $user', async ({ access }) => {
    await expect(findPendingInvitations(answering(access), NODE_META, new AbortController().signal)).resolves.toEqual(
      [],
    )
  })

  test('rejects when the check fails', async () => {
    const api = vi.fn(() => Promise.reject(new Error('Offline'))) as unknown as Api

    await expect(findPendingInvitations(api, NODE_META, new AbortController().signal)).rejects.toThrow('Offline')
  })
})

describe('findPendingInvitations with several invitations, the document and the folders above it', () => {
  const VIEWER = 4
  const EDITOR = 6
  /** Each invitation's details, by its id: the link it shares, and what it grants */
  const DETAILS: Record<string, { Link: { LinkID: string }; Invitation: { Permissions: number } }> = {
    DOC_VIEWER: { Link: { LinkID: 'LINK' }, Invitation: { Permissions: VIEWER } },
    DOC_EDITOR: { Link: { LinkID: 'LINK' }, Invitation: { Permissions: EDITOR } },
    FOLDER_VIEWER: { Link: { LinkID: 'FOLDER' }, Invitation: { Permissions: VIEWER } },
    FOLDER_EDITOR: { Link: { LinkID: 'FOLDER' }, Invitation: { Permissions: EDITOR } },
    OTHER_FOLDER_VIEWER: { Link: { LinkID: 'OTHER_FOLDER' }, Invitation: { Permissions: VIEWER } },
  }
  const invitation = (id: string) => ({ ShareID: `${id}_SHARE`, VolumeID: 'VOLUME', InvitationID: id })
  const uid = (id: string) => generateInvitationUid(`${id}_SHARE`, id)

  /** user-link-access answers these invitations; each one's details answer as DETAILS has them, or `failing` fail */
  function answeringDetails(ids: string[], failing: string[] = []) {
    return vi.fn(async ({ url }: { url: string }) => {
      if (url === 'drive/v2/user-link-access') {
        return { Invitations: ids.map(invitation) }
      }
      const id = url.split('/').at(-1)!
      if (failing.includes(id)) {
        throw new Error(`No details for ${id}`)
      }
      return DETAILS[id]
    }) as unknown as Api & ReturnType<typeof vi.fn>
  }

  test.each([
    {
      case: "the document's own, a folder's granting no more",
      ids: ['FOLDER_VIEWER', 'DOC_EDITOR'],
      answer: ['DOC_EDITOR'],
    },
    { case: "the document's own first, in any order", ids: ['DOC_EDITOR', 'FOLDER_VIEWER'], answer: ['DOC_EDITOR'] },
    {
      case: "the document's own, then a folder's granting more",
      ids: ['FOLDER_EDITOR', 'DOC_VIEWER'],
      answer: ['DOC_VIEWER', 'FOLDER_EDITOR'],
    },
    {
      case: "with none the document's own, the folder's granting most",
      ids: ['OTHER_FOLDER_VIEWER', 'FOLDER_EDITOR'],
      answer: ['FOLDER_EDITOR'],
    },
  ])('answers $case', async ({ ids, answer }) => {
    const api = answeringDetails(ids)

    await expect(findPendingInvitations(api, NODE_META, new AbortController().signal)).resolves.toEqual(answer.map(uid))
    for (const id of ids) {
      expect(api).toHaveBeenCalledWith(expect.objectContaining({ url: `drive/v2/shares/invitations/${id}` }))
    }
  })

  test('skips a lookup that fails, and acts on the others', async () => {
    const api = answeringDetails(['DOC_VIEWER', 'FOLDER_EDITOR'], ['FOLDER_EDITOR'])

    await expect(findPendingInvitations(api, NODE_META, new AbortController().signal)).resolves.toEqual([
      uid('DOC_VIEWER'),
    ])
  })

  test('rejects only when every lookup fails, so nothing is accepted', async () => {
    const api = answeringDetails(['DOC_VIEWER', 'FOLDER_EDITOR'], ['DOC_VIEWER', 'FOLDER_EDITOR'])

    await expect(findPendingInvitations(api, NODE_META, new AbortController().signal)).rejects.toThrow(
      'No details for DOC_VIEWER',
    )
  })
})

describe('acceptInvitation', () => {
  beforeEach(() => {
    vi.mocked(getDrive).mockReturnValue({ acceptInvitation: acceptInvitationInDrive } as unknown as ReturnType<
      typeof getDrive
    >)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test("accepts through Drive's client, once for two runs at once, as a retry or StrictMode's second run would ask", async () => {
    let finish: () => void = () => {}
    acceptInvitationInDrive.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)))

    const first = acceptInvitation('INVITATION_UID')
    const second = acceptInvitation('INVITATION_UID')
    finish()

    await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined])
    expect(acceptInvitationInDrive).toHaveBeenCalledTimes(1)
    expect(acceptInvitationInDrive).toHaveBeenCalledWith('INVITATION_UID')
  })

  test('rejects when the acceptance fails, and a later call tries again', async () => {
    acceptInvitationInDrive.mockRejectedValueOnce(new Error('Refused'))

    await expect(acceptInvitation('INVITATION_UID')).rejects.toThrow('Refused')
    await acceptInvitation('INVITATION_UID')
    expect(acceptInvitationInDrive).toHaveBeenCalledTimes(2)
  })
})

describe('the one-shot marker of an invite a public link accepted', () => {
  afterEach(() => sessionStorage.clear())

  test("is taken once by the document's private open, so a reload or a retry checks again", () => {
    markInviteAccepted(NODE_META, 'doc')

    expect(takeInviteAccepted(NODE_META)).toBe(true)
    expect(takeInviteAccepted(NODE_META)).toBe(false)
  })

  test("is no other document's, and an open of another document drops it", () => {
    markInviteAccepted(NODE_META, 'doc')

    expect(takeInviteAccepted({ volumeId: 'VOLUME', linkId: 'OTHER' })).toBe(false)
    expect(takeInviteAccepted(NODE_META)).toBe(false)
  })

  test('names the document type, for the boot screens of the URL that opens its document, and leaves it in place', () => {
    markInviteAccepted(NODE_META, 'sheet')

    expect(peekAcceptedInviteType('?mode=open&volumeId=VOLUME&linkId=LINK')).toBe('sheet')
    expect(peekAcceptedInviteType('?mode=open&volumeId=VOLUME&linkId=OTHER')).toBeUndefined()
    expect(peekAcceptedInviteType('')).toBeUndefined()
    expect(takeInviteAccepted(NODE_META)).toBe(true)
    expect(peekAcceptedInviteType('?mode=open&volumeId=VOLUME&linkId=LINK')).toBeUndefined()
  })

  test("is dropped, and answers false, when it can't be read, such as an earlier version's", () => {
    sessionStorage.setItem('doc2-invite-accepted', 'VOLUME/LINK')

    expect(peekAcceptedInviteType('?volumeId=VOLUME&linkId=LINK')).toBeUndefined()
    expect(hasInviteAccepted(NODE_META)).toBe(false)
    expect(takeInviteAccepted(NODE_META)).toBe(false)
    expect(sessionStorage.getItem('doc2-invite-accepted')).toBeNull()
  })

  test('is absent on a normal open', () => {
    expect(takeInviteAccepted(NODE_META)).toBe(false)
    expect(hasInviteAccepted(NODE_META)).toBe(false)
  })

  test("is read, for the Loading Screen's first status, without being taken, and for its document only", () => {
    markInviteAccepted(NODE_META, 'doc')

    expect(hasInviteAccepted({ volumeId: 'VOLUME', linkId: 'OTHER' })).toBe(false)
    expect(hasInviteAccepted(NODE_META)).toBe(true)
    expect(hasInviteAccepted(NODE_META)).toBe(true)
    expect(takeInviteAccepted(NODE_META)).toBe(true)
    expect(hasInviteAccepted(NODE_META)).toBe(false)
  })
})
