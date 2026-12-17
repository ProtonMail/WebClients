import { EditorEvent } from '@proton/docs-shared/Bridge/EditorEvent'
import { TelemetryDocsEditorEvents, TelemetryDocsEvents } from '@proton/shared/lib/api/telemetry'
import { DocsApiError, DocsApiErrorCode } from '@proton-docs/realtime-sdk'

import { type ClientHandlerDependencies, createClientHandler } from './createClientHandler'
import { createFakeSession, fakeThread } from './createFakeSession'

describe('createClientHandler', () => {
  test("the editor's toolbar click reaches onToolbarClicked, which a public viewer's page opens the splash on", async () => {
    const onToolbarClicked = vi.fn()
    const handler = createClientHandler(dependencies({ onToolbarClicked }))

    await handler.editorReportingEvent(EditorEvent.ToolbarClicked, undefined)

    expect(onToolbarClicked).toHaveBeenCalledTimes(1)
  })

  test("an error the editor shows the user reaches onEditorError with a fixed English message, never the user's text", async () => {
    const onEditorError = vi.fn()
    const handler = createClientHandler(dependencies({ onEditorError }))

    await handler.reportUserInterfaceError(new Error('Une erreur est survenue'), { irrecoverable: true })

    const [reported] = onEditorError.mock.calls[0]
    expect(reported).toMatchObject({
      name: 'EditorUserInterfaceError',
      message: 'The editor reported an error to the user',
    })
    expect(reported.stack).not.toContain('Une erreur')
  })

  test('without onToolbarClicked, a toolbar click does nothing', async () => {
    const handler = createClientHandler(dependencies({}))

    await expect(handler.editorReportingEvent(EditorEvent.ToolbarClicked, undefined)).resolves.toBeUndefined()
  })
})

/** A telemetry whose counters log what they count, in order: `comment`, `reply`, `created insert`, `resolved accepted` */
function fakeTelemetry() {
  const counted: string[] = []
  const telemetry = {
    editor: vi.fn(),
    suggestions: vi.fn(),
    suggestionCreated: vi.fn((type: string | undefined) => counted.push(`created ${type}`)),
    suggestionResolved: vi.fn((resolution: string) => counted.push(`resolved ${resolution}`)),
    commentAdded: vi.fn((type: string) => counted.push(type)),
  }
  return { telemetry, counted }
}

describe('createClientHandler telemetry', () => {
  function withTelemetry() {
    const fake = createFakeSession()
    const { telemetry, counted } = fakeTelemetry()
    const handler = createClientHandler(dependencies({ comments: fake.session.comments, telemetry }))
    const suggestionEvents = () => telemetry.suggestions.mock.calls.map(([event]) => event)
    return { fake, telemetry, handler, suggestionEvents, counted }
  }

  test("the editor's telemetry is sent as it reports it", async () => {
    const { telemetry, handler } = withTelemetry()

    await handler.editorReportingTelemetry(TelemetryDocsEditorEvents.table_of_contents_opened)

    expect(telemetry.editor).toHaveBeenCalledExactlyOnceWith(TelemetryDocsEditorEvents.table_of_contents_opened)
  })

  test('a suggestion created reports suggestion.created', async () => {
    const { handler, suggestionEvents } = withTelemetry()

    await handler.createSuggestionThread('s-1', 'Summary', 'insert')

    expect(suggestionEvents()).toEqual([TelemetryDocsEvents.suggestion_created])
  })

  test('a suggestion the Docs API refuses reports nothing', async () => {
    const { fake, handler, suggestionEvents } = withTelemetry()
    fake.mocks.comments.createSuggestionThread.mockRejectedValueOnce(new DocsApiError('createThread', 500))

    await handler.createSuggestionThread('s-1', 'Summary', 'insert')

    expect(suggestionEvents()).toEqual([])
  })

  test('a reply reports suggestion.comment on a suggestion, and nothing on a comment', async () => {
    const { fake, handler, suggestionEvents } = withTelemetry()
    fake.setComments({ threads: [fakeThread(), fakeThread({ id: 'suggestion-1', type: 'suggestion' })] })

    await handler.createComment('On the comment', 'thread-1')
    expect(suggestionEvents()).toEqual([])

    await handler.createComment('On the suggestion', 'suggestion-1')
    expect(suggestionEvents()).toEqual([TelemetryDocsEvents.suggestion_commented])
  })

  test('an accept with a summary reports its comment, then suggestion.resolved; a reject without one, only that', async () => {
    const { handler, suggestionEvents } = withTelemetry()

    await handler.acceptSuggestion('thread-1', 'Summary')
    expect(suggestionEvents()).toEqual([
      TelemetryDocsEvents.suggestion_commented,
      TelemetryDocsEvents.suggestion_resolved,
    ])

    await handler.rejectSuggestion('thread-1')
    expect(suggestionEvents()).toEqual([
      TelemetryDocsEvents.suggestion_commented,
      TelemetryDocsEvents.suggestion_resolved,
      TelemetryDocsEvents.suggestion_resolved,
    ])
  })

  test('a reopen, and an accept the Docs API refuses, report nothing', async () => {
    const { fake, handler, suggestionEvents } = withTelemetry()
    fake.mocks.comments.acceptSuggestion.mockRejectedValueOnce(new DocsApiError('acceptSuggestion', 500))

    await handler.reopenSuggestion('thread-1')
    await handler.acceptSuggestion('thread-1', 'Summary')

    expect(suggestionEvents()).toEqual([])
  })

  test('a suggestion made while waiting for the connection reports once the Docs API takes it', async () => {
    const { fake, handler, suggestionEvents } = withTelemetry()
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof fakeThread>>()
    fake.mocks.comments.createSuggestionThread.mockImplementationOnce(() => {
      fake.setComments({
        threads: [fakeThread({ id: 'placeholder', markId: 's-1', type: 'suggestion', isPlaceholder: true })],
        waitingChanges: 1,
      })
      return promise
    })

    expect(await handler.createSuggestionThread('s-1', 'Summary', 'insert')).toMatchObject({ isPlaceholder: true })
    expect(suggestionEvents()).toEqual([])

    resolve(fakeThread({ id: 'suggestion-1', markId: 's-1', type: 'suggestion' }))
    await vi.waitFor(() => expect(suggestionEvents()).toEqual([TelemetryDocsEvents.suggestion_created]))
  })
})

describe('createClientHandler counters, as /doc counts them', () => {
  function withCounters() {
    const fake = createFakeSession()
    const { telemetry, counted } = fakeTelemetry()
    const handler = createClientHandler(dependencies({ comments: fake.session.comments, telemetry }))
    return { fake, handler, counted }
  }

  test('a comment thread counts as a comment, and a reply as a reply, on a comment or a suggestion', async () => {
    const { fake, handler, counted } = withCounters()
    fake.setComments({ threads: [fakeThread(), fakeThread({ id: 'suggestion-1', type: 'suggestion' })] })

    await handler.createCommentThread('A comment', 'mark-1', true)
    await handler.createComment('On the comment', 'thread-1')
    await handler.createComment('On the suggestion', 'suggestion-1')

    expect(counted).toEqual(['comment', 'reply', 'reply'])
  })

  test("a suggestion counts by the editor's type, and its thread as a comment", async () => {
    const { handler, counted } = withCounters()

    await handler.createSuggestionThread('s-1', 'Summary', 'insert-table')

    expect(counted).toEqual(['created insert-table', 'comment'])
  })

  test('an accept with a summary counts the summary as a reply, then accepted; a reject without one, only rejected', async () => {
    const { handler, counted } = withCounters()

    await handler.acceptSuggestion('thread-1', 'Summary')
    await handler.rejectSuggestion('thread-1')

    expect(counted).toEqual(['reply', 'resolved accepted', 'resolved rejected'])
  })

  test('what the Docs API refuses, and a reopen, count nothing', async () => {
    const { fake, handler, counted } = withCounters()
    fake.mocks.comments.createThread.mockRejectedValueOnce(new DocsApiError('createThread', 500))
    fake.mocks.comments.createSuggestionThread.mockRejectedValueOnce(new DocsApiError('createThread', 500))
    fake.mocks.comments.acceptSuggestion.mockRejectedValueOnce(new DocsApiError('acceptSuggestion', 500))

    await handler.createCommentThread('A comment', 'mark-1', true)
    await handler.createSuggestionThread('s-1', 'Summary', 'insert')
    await handler.acceptSuggestion('thread-1', 'Summary')
    await handler.reopenSuggestion('thread-1')

    expect(counted).toEqual([])
  })

  test('a comment made while waiting for the connection counts once the Docs API takes it', async () => {
    const { fake, handler, counted } = withCounters()
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof fakeThread>>()
    fake.mocks.comments.createThread.mockImplementationOnce(() => {
      fake.setComments({
        threads: [fakeThread({ id: 'placeholder', markId: 'mark-1', isPlaceholder: true })],
        waitingChanges: 1,
      })
      return promise
    })

    expect(await handler.createCommentThread('A comment', 'mark-1', true)).toMatchObject({ isPlaceholder: true })
    expect(counted).toEqual([])

    resolve(fakeThread({ id: 'thread-2', markId: 'mark-1' }))
    await vi.waitFor(() => expect(counted).toEqual(['comment']))
  })
})

describe('openLink', () => {
  /** The URLs `openLink` follows, by clicking a link in a new tab. */
  async function openedUrls(url: string) {
    const opened: string[] = []
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.target).toBe('_blank')
      expect(this.rel).toBe('noopener noreferrer')
      opened.push(this.href)
    })
    try {
      await createClientHandler(dependencies({})).openLink(url)
    } finally {
      click.mockRestore()
    }
    return opened
  }

  test.each([
    'https://example.com/a?b=c',
    'http://example.com/',
    'mailto:someone@example.com',
    'tel:+41000000000',
    'sms:+41000000000',
  ])('opens %s', async (url) => {
    expect(await openedUrls(url)).toEqual([url])
  })

  test.each([
    'javascript:alert(document.domain)',
    ' JavaScript:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<h1>Sign in</h1>',
    'blob:https://example.com/id',
    'file:///etc/passwd',
    'smb://example.com/share',
    'ms-msdt:/id PCWDiagnostic',
    'search-ms:query=x',
    'about:blank',
    'example.com',
    '',
  ])("doesn't open %j", async (url) => {
    expect(await openedUrls(url)).toEqual([])
  })
})

describe('createClientHandler comment changes', () => {
  const lexical = (text: string) =>
    JSON.stringify({ root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] } })

  /** The session's comments, where each call to `verb` waits for the connection, as the SDK counts it, until `settle` */
  function waitingComments() {
    const fake = createFakeSession()
    const comments = fake.mocks.comments
    const onCommentChangeFailed = vi.fn()
    const handler = createClientHandler(dependencies({ comments: fake.session.comments, onCommentChangeFailed }))
    const settles: { resolve: () => void; reject: (error: unknown) => void }[] = []
    /** Makes the verb's next call wait, showing `change` at once as the SDK does */
    const waitNext = <T>(mock: { mockImplementationOnce: (run: () => Promise<T>) => unknown }, change = {}) =>
      mock.mockImplementationOnce(() => {
        const { promise, resolve, reject } = Promise.withResolvers<T>()
        settles.push({ resolve: () => resolve(undefined as T), reject })
        fake.setComments({ ...change, waitingChanges: comments.getSnapshot().waitingChanges + 1 })
        return promise
      })
    return { fake, comments, handler, onCommentChangeFailed, waitNext, settles }
  }

  test('a reply made while waiting answers at once with its placeholder, and a refusal after keeps its text', async () => {
    const { fake, comments, handler, onCommentChangeFailed, waitNext, settles } = waitingComments()
    fake.setComments({ threads: [fakeThread()] })
    const placeholder = { ...fakeThread().comments[0], id: 'placeholder-1', isPlaceholder: true }
    waitNext(comments.reply, { threads: [fakeThread({ comments: [...fakeThread().comments, placeholder] })] })

    const answer = await handler.createComment(lexical('See you there'), 'thread-1')

    expect(answer).toMatchObject({ id: 'placeholder-1', isPlaceholder: true })
    expect(onCommentChangeFailed).not.toHaveBeenCalled()

    settles[0].reject(new DocsApiError('addComment', 404))
    await vi.waitFor(() =>
      expect(onCommentChangeFailed).toHaveBeenCalledWith({
        call: 'createComment',
        threadDeleted: true,
        text: 'See you there',
      }),
    )
  })

  test('an edit made while waiting answers true at once; refused, it says what was written', async () => {
    const { comments, handler, onCommentChangeFailed, waitNext, settles } = waitingComments()
    waitNext(comments.editComment)

    expect(await handler.editComment('thread-1', 'comment-1', lexical('Edited'))).toBe(true)

    settles[0].reject(new DocsApiError('editComment', 500))
    await vi.waitFor(() =>
      expect(onCommentChangeFailed).toHaveBeenCalledWith({ call: 'editComment', threadDeleted: false, text: 'Edited' }),
    )
  })

  test('a thread made while waiting answers at once with the placeholder thread of its mark', async () => {
    const { comments, handler, onCommentChangeFailed, waitNext, settles } = waitingComments()
    waitNext(comments.createThread, {
      threads: [fakeThread({ id: 'placeholder-thread', markId: 'mark-9', isPlaceholder: true })],
    })

    const thread = await handler.createCommentThread(lexical('New'), 'mark-9', true)

    expect(thread).toMatchObject({ id: 'placeholder-thread', markID: 'mark-9', isPlaceholder: true })
    settles[0].resolve()
    await Promise.resolve()
    expect(onCommentChangeFailed).not.toHaveBeenCalled()
  })

  test('a waiting suggestion state answers true at once, and a refusal with NotExists says the thread was deleted', async () => {
    const { comments, handler, onCommentChangeFailed, waitNext, settles } = waitingComments()
    waitNext(comments.acceptSuggestion)

    expect(await handler.acceptSuggestion('thread-1', 'Summary')).toBe(true)
    expect(comments.acceptSuggestion).toHaveBeenCalledWith('thread-1', 'Summary')

    settles[0].reject(new DocsApiError('acceptSuggestion', 422, DocsApiErrorCode.NotExists))
    await vi.waitFor(() =>
      expect(onCommentChangeFailed).toHaveBeenCalledWith({ call: 'acceptSuggestion', threadDeleted: true }),
    )
  })

  test('a change that waits with no placeholder to answer with waits for the Docs API, and its refusal is told', async () => {
    const { comments, handler, onCommentChangeFailed, waitNext, settles } = waitingComments()
    // The reply's placeholder isn't in the snapshot, so the editor keeps its composer, and its text, until then
    waitNext(comments.reply)

    const answer = handler.createComment(lexical('Kept'), 'thread-1')
    settles[0].reject(new DocsApiError('addComment', 500))

    expect(await answer).toBeUndefined()
    expect(onCommentChangeFailed).toHaveBeenCalledWith({ call: 'createComment', threadDeleted: false })
  })

  test('a comment call failing while connected is only logged: the editor keeps the text and says so', async () => {
    const fake = createFakeSession()
    const onCommentChangeFailed = vi.fn()
    const handler = createClientHandler(dependencies({ comments: fake.session.comments, onCommentChangeFailed }))
    fake.mocks.comments.reply.mockRejectedValueOnce(new DocsApiError('addComment', 500))

    expect(await handler.createComment('Reply', 'thread-1')).toBeUndefined()
    expect(onCommentChangeFailed).not.toHaveBeenCalled()
  })

  test.each([
    [
      'createSuggestionThread',
      (handler: ReturnType<typeof createClientHandler>) => handler.createSuggestionThread('s-1', 'Summary', 'insert'),
      undefined,
    ],
    [
      'acceptSuggestion',
      (handler: ReturnType<typeof createClientHandler>) => handler.acceptSuggestion('thread-1', 'Summary'),
      false,
    ],
    [
      'rejectSuggestion',
      (handler: ReturnType<typeof createClientHandler>) => handler.rejectSuggestion('thread-1'),
      false,
    ],
    [
      'reopenSuggestion',
      (handler: ReturnType<typeof createClientHandler>) => handler.reopenSuggestion('thread-1'),
      false,
    ],
  ] as const)('%s failing while connected answers as failed and is told', async (call, run, failed) => {
    const fake = createFakeSession()
    const onCommentChangeFailed = vi.fn()
    const handler = createClientHandler(dependencies({ comments: fake.session.comments, onCommentChangeFailed }))
    fake.mocks.comments[call].mockRejectedValueOnce(new DocsApiError('createThread', 500))

    expect(await run(handler)).toBe(failed)
    expect(onCommentChangeFailed).toHaveBeenCalledWith({ call, threadDeleted: false })
  })
})

function dependencies(overrides: Partial<ClientHandlerDependencies>): ClientHandlerDependencies {
  return {
    editorFrame: {} as HTMLIFrameElement,
    sendUpdate: vi.fn(),
    isFlagEnabled: () => false,
    onEditorError: vi.fn(),
    onWordCount: vi.fn(),
    onEditorRendered: vi.fn(),
    showModal: vi.fn(),
    onFileMenuAction: vi.fn(),
    onPresenceUpdate: vi.fn(),
    fetchExternalImageAsBase64: async () => undefined,
    comments: undefined,
    onCommentChangeFailed: vi.fn(),
    telemetry: fakeTelemetry().telemetry,
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    } as unknown as ClientHandlerDependencies['logger'],
    ...overrides,
  }
}
