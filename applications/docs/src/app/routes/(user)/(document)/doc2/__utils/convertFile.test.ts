import { MemberRole, type NodeEntity, generateNodeUid } from '@proton/drive/sdk'
import { SupportedProtonDocsMimeTypes } from '@proton/shared/lib/drive/constants'
import { DocsApiError, SeedError } from '@proton-docs/realtime-sdk'

import { type ConversionDeps, ConversionFailure, convertFile, getNameWithoutExtension } from './convertFile'

const SOURCE = { volumeId: 'VOLUME', linkId: 'FILE' }
const SOURCE_UID = generateNodeUid('VOLUME', 'FILE')
const FOLDER_UID = generateNodeUid('VOLUME', 'FOLDER')
const DOCUMENT = { volumeId: 'VOLUME', linkId: 'NEW_DOC' }
const BYTES = new Uint8Array([1, 2, 3])
const STATE = new Uint8Array([9, 9])

function file(mediaType: string, name = 'Report.docx', role = MemberRole.Editor): NodeEntity[] {
  return [
    { uid: FOLDER_UID, directRole: role } as NodeEntity,
    {
      uid: SOURCE_UID,
      parentUid: FOLDER_UID,
      name,
      mediaType,
      directRole: MemberRole.Inherited,
    } as unknown as NodeEntity,
  ]
}

function setup(overrides: Partial<ConversionDeps> = {}) {
  const steps: string[] = []
  const deps: ConversionDeps = {
    getNodeHierarchy: vi.fn(async () => file(SupportedProtonDocsMimeTypes.docx)),
    download: vi.fn(async () => {
      steps.push('download')
      return BYTES
    }),
    convert: vi.fn(async () => {
      steps.push('convert')
      return STATE
    }),
    createDocument: vi.fn(async () => {
      steps.push('create')
      return DOCUMENT
    }),
    client: {
      seedInitialCommit: vi.fn(async () => {
        steps.push('seed')
        return { commitId: 'COMMIT' }
      }),
    },
    trash: vi.fn(async () => {
      steps.push('trash')
    }),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as unknown as ConversionDeps['logger'],
    ...overrides,
  }
  return { deps, steps, run: () => convertFile(SOURCE, deps, new AbortController().signal) }
}

async function failure(promise: Promise<unknown>): Promise<ConversionFailure> {
  const error = await promise.catch((error: unknown) => error)
  expect(error).toBeInstanceOf(ConversionFailure)
  return error as ConversionFailure
}

describe('convertFile', () => {
  test('converts, then creates the document next to the file under its name, then seeds it with the conversion', async () => {
    const { deps, steps, run } = setup()

    await expect(run()).resolves.toEqual({ kind: 'converted', document: DOCUMENT })

    expect(steps).toEqual(['download', 'convert', 'create', 'seed'])
    expect(deps.convert).toHaveBeenCalledWith(BYTES, 'docx', expect.any(AbortSignal))
    expect(deps.createDocument).toHaveBeenCalledWith(expect.objectContaining({ uid: SOURCE_UID }), true, 'Report')
    expect(deps.client.seedInitialCommit).toHaveBeenCalledWith({ nodeMeta: DOCUMENT, state: STATE })
  })

  test('a file the user may not organize converts into My files', async () => {
    const { deps, run } = setup({
      getNodeHierarchy: async () => file(SupportedProtonDocsMimeTypes.md, 'Notes.md', MemberRole.Viewer),
    })

    await run()

    expect(deps.convert).toHaveBeenCalledWith(BYTES, 'md', expect.any(AbortSignal))
    expect(deps.createDocument).toHaveBeenCalledWith(expect.anything(), false, 'Notes')
  })

  test('a spreadsheet is left to legacy sheets, downloading and creating nothing', async () => {
    const { steps, run } = setup({ getNodeHierarchy: async () => file(SupportedProtonDocsMimeTypes.xlsx, 'Sums.xlsx') })

    await expect(run()).resolves.toEqual({ kind: 'spreadsheet' })
    expect(steps).toEqual([])
  })

  test('a file of no convertible type is refused before anything', async () => {
    const { steps, run } = setup({ getNodeHierarchy: async () => file('application/pdf', 'Scan.pdf') })

    expect((await failure(run())).reason).toBe('unsupportedFormat')
    expect(steps).toEqual([])
  })

  test('an empty file opens as a new empty document, neither converted nor seeded', async () => {
    const { steps, run } = setup({ download: async () => new Uint8Array() })

    await expect(run()).resolves.toEqual({ kind: 'converted', document: DOCUMENT })
    expect(steps).toEqual(['create'])
  })

  test.each([
    ['the file', { getNodeHierarchy: async () => Promise.reject(new Error('offline')) }],
    ['its bytes', { download: async () => Promise.reject(new Error('offline')) }],
  ])('%s not loading is sourceLoadFailed', async (_, overrides) => {
    const { steps, run } = setup(overrides)

    expect((await failure(run())).reason).toBe('sourceLoadFailed')
    expect(steps).not.toContain('create')
  })

  test("a failed import keeps the editor's words and creates nothing", async () => {
    const { steps, run } = setup({
      convert: async () =>
        Promise.reject(new ConversionFailure('conversionFailed', { editorMessage: 'Is it locked?' })),
    })

    const error = await failure(run())
    expect(error).toMatchObject({ reason: 'conversionFailed', editorMessage: 'Is it locked?' })
    expect(steps).toEqual(['download'])
  })

  test('a document that cannot be created is creationFailed, with nothing to trash', async () => {
    const { steps, run } = setup({ createDocument: async () => Promise.reject(new Error('quota')) })

    expect((await failure(run())).reason).toBe('creationFailed')
    expect(steps).toEqual(['download', 'convert'])
  })

  test.each([
    ['too large', new SeedError('stateTooLarge', { attemptedBytes: 2, limitBytes: 1 }), 'convertTooLarge'],
    ['refused', new DocsApiError('seedInitialCommit', 500), 'seedFailed'],
  ])('a seed %s trashes the document it left empty', async (_, seedError, reason) => {
    const { deps, steps, run } = setup({ client: { seedInitialCommit: async () => Promise.reject(seedError) } })

    expect((await failure(run())).reason).toBe(reason)
    expect(steps).toEqual(['download', 'convert', 'create', 'trash'])
    expect(deps.trash).toHaveBeenCalledWith(generateNodeUid('VOLUME', 'NEW_DOC'))
  })

  test('a seed answered "already has a commit" leaves the document, which holds someone else\'s', async () => {
    const { steps, run } = setup({
      client: { seedInitialCommit: async () => Promise.reject(new DocsApiError('seedInitialCommit', 422, 250003)) },
    })

    expect((await failure(run())).reason).toBe('seedFailed')
    expect(steps).not.toContain('trash')
  })

  test('a trash that fails still shows the seed failure', async () => {
    const { run } = setup({
      client: { seedInitialCommit: async () => Promise.reject(new DocsApiError('seedInitialCommit', 500)) },
      trash: async () => Promise.reject(new Error('offline')),
    })

    expect((await failure(run())).reason).toBe('seedFailed')
  })

  test('a seed that got no answer seeds again, and "already has a commit" then means the first one went through', async () => {
    const seedInitialCommit = vi
      .fn()
      .mockRejectedValueOnce(new DocsApiError('seedInitialCommit'))
      .mockRejectedValueOnce(new DocsApiError('seedInitialCommit', 422, 250003))
    const { deps, run } = setup({ client: { seedInitialCommit } })

    await expect(run()).resolves.toEqual({ kind: 'converted', document: DOCUMENT })
    expect(seedInitialCommit).toHaveBeenCalledTimes(2)
    expect(deps.trash).not.toHaveBeenCalled()
  })

  test('a seed again after no answer that fails another way leaves the document, which may hold the first', async () => {
    const seedInitialCommit = vi
      .fn()
      .mockRejectedValueOnce(new DocsApiError('seedInitialCommit'))
      .mockRejectedValueOnce(new DocsApiError('seedInitialCommit', 500))
    const { deps, run } = setup({ client: { seedInitialCommit } })

    expect((await failure(run())).reason).toBe('seedFailed')
    expect(deps.trash).not.toHaveBeenCalled()
  })

  test('aborted while converting, it creates nothing', async () => {
    const controller = new AbortController()
    const { deps } = setup()
    deps.convert = async () => {
      controller.abort()
      return STATE
    }

    await expect(convertFile(SOURCE, deps, controller.signal)).rejects.toThrow()
    expect(deps.createDocument).not.toHaveBeenCalled()
  })
})

// Copied from `packages/docs-core/lib/Util/getNodeNameWithoutExtension.spec.ts`, for text files
describe('getNameWithoutExtension', () => {
  test.each([
    ['document.md', SupportedProtonDocsMimeTypes.md, 'document'],
    ['document.docx', SupportedProtonDocsMimeTypes.docx, 'document'],
    ['document.odt', SupportedProtonDocsMimeTypes.odt, 'document'],
    ['document.html', SupportedProtonDocsMimeTypes.html, 'document'],
    ['document.txt', SupportedProtonDocsMimeTypes.txt, 'document'],
    ['document', SupportedProtonDocsMimeTypes.md, 'document'],
    ['document.md', SupportedProtonDocsMimeTypes.docx, 'document.md'],
    ['my.notes.md', SupportedProtonDocsMimeTypes.md, 'my.notes'],
  ])('%s of type %s is %s', (name, mediaType, expected) => {
    expect(getNameWithoutExtension(name, mediaType)).toBe(expected)
  })
})
