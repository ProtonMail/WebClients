import { BroadcastSource } from '@proton/docs-shared/Bridge/BroadcastSource'
import type { LoggerInterface } from '@proton/docs-shared/logs'

import { ConversionFailure } from './convertFile'
import { convertInFrame, createConversionClientHandler } from './convertInFrame'
import type { ClientHandler } from './createClientHandler'
import { EDITOR_EXPORT_TIMEOUT_MS } from './EditorInvoker'
import { EDITOR_FRAME_READY_TIMEOUT_MS } from './loadDocument'

let mockClientHandler: Partial<ClientHandler> = {}
const mockInitializeEditor = vi.fn(async (..._args: unknown[]) => {})
const mockDestroyBridge = vi.fn()
vi.mock('./ClientEditorBridge', () => ({
  ClientEditorBridge: vi.fn().mockImplementation(function (_frame: unknown, clientHandler: Partial<ClientHandler>) {
    mockClientHandler = clientHandler
    return { editorInvoker: { initializeEditor: mockInitializeEditor }, destroy: mockDestroyBridge }
  }),
}))

const FROM_LEXICAL = BroadcastSource.HandleDocBeingUpdatedByLexical
const logger = { warn: vi.fn() } as unknown as LoggerInterface

function setup() {
  const onConverted = vi.fn()
  const onFailed = vi.fn()
  const handler = createConversionClientHandler({ onConverted, onFailed, isFlagEnabled: () => true, logger })
  return { handler, onConverted, onFailed }
}

describe('createConversionClientHandler', () => {
  test("takes the editor's conversion update as the converted document, and ignores its other updates", async () => {
    const { handler, onConverted } = setup()
    const content = new Uint8Array([1])

    await handler.editorRequestsPropagationOfUpdate!(
      { type: { wrapper: 'du' }, content: new Uint8Array([2]) },
      FROM_LEXICAL,
    )
    await handler.editorRequestsPropagationOfUpdate!({ type: { wrapper: 'conversion' }, content }, FROM_LEXICAL)

    expect(onConverted).toHaveBeenCalledTimes(1)
    expect(onConverted).toHaveBeenCalledWith(content)
  })

  test("an irrecoverable error fails the conversion with the editor's words", async () => {
    const { handler, onFailed } = setup()

    await handler.reportUserInterfaceError!(new Error('Failed to import Word document'), { irrecoverable: true })

    expect(onFailed).toHaveBeenCalledWith(expect.any(ConversionFailure))
    expect(onFailed.mock.lastCall![0]).toMatchObject({
      reason: 'conversionFailed',
      editorMessage: 'Failed to import Word document',
    })
  })

  test('a recoverable error does not fail it', async () => {
    const { handler, onFailed } = setup()

    await handler.reportUserInterfaceError!(new Error('A toolbar glitch'), { irrecoverable: false })

    expect(onFailed).not.toHaveBeenCalled()
  })

  test("answers the editor's flags", async () => {
    const { handler } = setup()

    await expect(handler.checkIfFeatureFlagIsEnabled!('DocsODTEnabled' as never)).resolves.toBe(true)
  })
})

describe('convertInFrame', () => {
  const DATA = new Uint8Array([1, 2])
  const STATE = new Uint8Array([7])
  const frame = {} as HTMLIFrameElement
  const options = { userAddress: 'me@proton.test', appVersion: '1.0', isFlagEnabled: () => false, logger }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function convert(frameReady: Promise<HTMLIFrameElement>, signal = new AbortController().signal) {
    const converted = convertInFrame(frameReady, { data: DATA, dataType: 'docx' }, options, signal)
    converted.catch(() => {})
    return converted
  }

  async function converting(signal?: AbortSignal) {
    const converted = convert(Promise.resolve(frame), signal)
    // The frame's wait settles in microtasks, which the fake timers flush
    await vi.advanceTimersByTimeAsync(0)
    expect(mockInitializeEditor).toHaveBeenCalled()
    // In an object: an async function returning the promise would wait for it
    return { converted }
  }

  test("initializes the frame's editor to convert the file, and resolves with its conversion update", async () => {
    const { converted } = await converting()

    expect(mockInitializeEditor).toHaveBeenCalledWith(expect.any(String), 'me@proton.test', 'Editor', false, '1.0', {
      mode: 'conversion',
      data: DATA,
      type: { docType: 'doc', dataType: 'docx' },
    })
    await mockClientHandler.editorRequestsPropagationOfUpdate!(
      { type: { wrapper: 'conversion' }, content: STATE },
      FROM_LEXICAL,
    )

    await expect(converted).resolves.toBe(STATE)
    expect(mockDestroyBridge).toHaveBeenCalled()
  })

  test('a frame that is never ready fails the conversion', async () => {
    const converted = convert(new Promise(() => {}))

    await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS)

    await expect(converted).rejects.toMatchObject({ reason: 'conversionFailed' })
    expect(mockInitializeEditor).not.toHaveBeenCalled()
  })

  test('an editor that never converts fails it, and the bridge goes', async () => {
    const { converted } = await converting()

    await vi.advanceTimersByTimeAsync(EDITOR_EXPORT_TIMEOUT_MS)

    await expect(converted).rejects.toMatchObject({ reason: 'conversionFailed' })
    expect(mockDestroyBridge).toHaveBeenCalled()
  })

  test('an editor that refuses the call fails it', async () => {
    mockInitializeEditor.mockRejectedValueOnce(new Error('timed out'))

    const { converted } = await converting()

    await expect(converted).rejects.toMatchObject({ reason: 'conversionFailed' })
    expect(mockDestroyBridge).toHaveBeenCalled()
  })

  test('aborting stops it, and the bridge goes', async () => {
    const controller = new AbortController()
    const { converted } = await converting(controller.signal)

    controller.abort(new Error('left'))

    await expect(converted).rejects.toThrow('left')
    expect(mockDestroyBridge).toHaveBeenCalled()
  })
})
