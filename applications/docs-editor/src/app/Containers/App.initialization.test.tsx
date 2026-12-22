import { act, fireEvent, render, waitFor } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import type { ClientRequiresEditorMethods } from '@proton/docs-shared/Bridge/ClientRequiresEditorMethods'
import type { EditorInitializationConfig } from '@proton/docs-shared/EditorInitializationConfig'
import { loadLocales } from '@proton/account/bootstrap'
import { isMac } from '@proton/shared/lib/helpers/browser'
import { setDateLocales } from '@proton/shared/lib/i18n'
import { enGBLocale, enUSLocale } from '@proton/shared/lib/i18n/dateFnLocales'
import type { EditorConfig } from '../Lib/useBridge'
import { reportErrorToSentry } from '../Utils/errorMessage'
import { App } from './App'
import { EditorSystemMode, StandaloneDocsEditor } from '@proton-docs/docs-editor'
import { StandaloneSheetsEditor } from '@proton-docs/sheets-editor'
import { EditorStateProvider } from './EditorStateProvider'

vi.mock('@proton/docs-shared/Bridge/BridgeOriginProvider', () => ({
  BridgeOriginProvider: { GetClientOrigin: () => 'http://localhost' },
}))
vi.mock('@proton/docs-shared/Bridge/EditorReadyEvent', () => ({
  EDITOR_READY_POST_MESSAGE_EVENT: 'editor-ready',
}))
vi.mock('../Shared/environment', () => ({ IS_CHROME: true }))
vi.mock('@proton/hooks/useEffectOnce', () => ({ __esModule: true, default: vi.fn() }))
vi.mock('@proton/account/bootstrap', () => ({ loadLocales: vi.fn() }))
vi.mock('../Lib/Bootstrap', () => ({ bootstrapEditorApp: vi.fn() }))
vi.mock('../config', () => ({ __esModule: true, default: {} }))
vi.mock('../locales', () => ({ __esModule: true, default: [] }))
vi.mock('../Hooks/useSyncedState', () => ({
  useSyncedState: () => ({ suggestionsEnabled: false, receivedEverythingFromRTS: false }),
}))
vi.mock('../Utils/errorMessage', () => ({ reportErrorToSentry: vi.fn() }))
vi.mock('../Theme/EditorThemeProvider', () => {
  const setTheme = vi.fn()
  return { useEditorTheme: () => ({ setTheme }) }
})
vi.mock('@proton-docs/docs-editor', async (importOriginal) => ({
  ...(await importOriginal()),
  exportDataFromEditorState: vi.fn(),
  PreviewModeEditor: () => null,
  StandaloneDocsEditor: vi.fn(() => null),
  DocsLayoutContainer: ({ children }: { children: ReactNode }) => children,
  getDocsLayoutScrollContainer: () => null,
}))
vi.mock('@proton-docs/sheets-editor', () => ({
  StandaloneSheetsEditor: vi.fn(() => null),
  SheetsDependenciesProvider: vi.fn(),
  resolveDefaultWorkbookLocale: vi.fn(),
}))
vi.mock('./adapters/docs/DocsAdapter', () => ({ DocsAdapter: ({ children }: { children: ReactNode }) => children }))
vi.mock('./adapters/sheets/SheetsAdapter', () => ({
  SheetsAdapter: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('./SheetsLayout', () => ({ __esModule: true, default: ({ children }: { children: ReactNode }) => children }))

function setup(documentType: DocumentType = 'doc', isFeatureFlagEnabled = async (_flag: string) => true) {
  const reportUserInterfaceError = vi.fn().mockResolvedValue(undefined)
  const clientInvoker = {
    reportUserInterfaceError,
    checkIfFeatureFlagIsEnabled: vi.fn(isFeatureFlagEnabled),
    handleFileMenuAction: vi.fn().mockResolvedValue(undefined),
  }
  const bridgeState = {
    application: {
      logger: { info: vi.fn(), debug: vi.fn() },
      setRole: vi.fn(),
      setLocale: vi.fn(),
      setDateLocale: vi.fn(),
      setAppVersion: vi.fn(),
      getRole: () => ({ canEdit: () => true }),
    },
    bridge: {
      getClientInvoker: () => clientInvoker,
      setClientRequestHandler: vi.fn((_handler: ClientRequiresEditorMethods) => {}),
    },
    docState: { getDoc: vi.fn(() => ({})), setIsInConversionFromOtherFormat: vi.fn() },
    docMap: new Map(),
    editorConfig: { current: null as EditorConfig | null },
    didSetInitialConfig: false,
    setEditorConfig: vi.fn((config: EditorConfig) => {
      bridgeState.editorConfig.current = config
      bridgeState.didSetInitialConfig = true
    }),
  }

  const element = () => (
    <EditorStateProvider systemMode={EditorSystemMode.Edit}>
      <App
        documentType={documentType}
        systemMode={EditorSystemMode.Edit}
        bridgeState={bridgeState as unknown as ComponentProps<typeof App>['bridgeState']}
      />
    </EditorStateProvider>
  )
  const view = render(element())
  const handler = bridgeState.bridge.setClientRequestHandler.mock.calls[0][0]
  const initialize = async (config?: EditorInitializationConfig) => {
    await act(async () => {
      await handler.initializeEditor('document-id', 'user@example.com', 'Editor', false, '1.0', config)
    })
  }

  return {
    bridgeState,
    clientInvoker,
    handler,
    reportUserInterfaceError,
    initialize,
    rerender: () => view.rerender(element()),
  }
}

describe('App printing', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('titles the frame with the document name, then answers only once it has printed', async () => {
    const { handler } = setup()
    // Firefox and Safari name the PDF after the frame's title
    const print = vi.fn(() => expect(document.title).toBe('Plans'))
    vi.stubGlobal('print', print)

    await handler.printAsPDF('Plans')

    // The client puts its tab's title back once answered, and Chrome names the PDF after it
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('has the client print on the print shortcut, so the PDF is named after the document', () => {
    const { clientInvoker } = setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)

    fireEvent.keyDown(window, { key: 'p', ...(isMac() ? { metaKey: true } : { ctrlKey: true }) })

    expect(clientInvoker.handleFileMenuAction).toHaveBeenCalledExactlyOnceWith({ type: 'print' })
    expect(print).not.toHaveBeenCalled()
  })
})

// Vitest wraps an error thrown by a mock factory and keeps the original as `cause`.
const thrownBy = (error: Error) => expect.objectContaining({ cause: error })

describe('App bridge initialization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  afterEach(() => {
    setDateLocales({ dateLocale: enUSLocale })
    // `vi.doMock` factories outlive `vi.resetModules()`: drop the stylesheet tests' ones.
    vi.doUnmock('@proton-docs/docs-editor/style.css')
    vi.doUnmock('@proton-docs/sheets-editor/style.css')
  })

  it.each([
    { docType: 'sheet', dataType: 'txt' },
    { docType: 'sheet', dataType: 'xlsx' },
    { docType: 'doc', dataType: 'xlsx' },
    { docType: 'doc', dataType: 'csv' },
    { docType: 'doc', dataType: 'tsv' },
    { docType: 'doc', dataType: 'ods' },
  ] as const)('reports unsupported $docType/$dataType to the host without initializing', async (type) => {
    const { bridgeState, reportUserInterfaceError, initialize, rerender } = setup()

    await initialize({ mode: 'conversion', data: new Uint8Array([1]), type })
    rerender()

    expect(reportUserInterfaceError).toHaveBeenCalledTimes(1)
    expect(reportUserInterfaceError).toHaveBeenCalledWith(
      new Error('Failed to import document due to unsupported file format.'),
      { irrecoverable: true },
    )
    // Sentry gets a fixed English message, never the user's translated one
    expect(reportErrorToSentry).toHaveBeenCalledWith(new Error('The editor failed to load the document'))
    expect(bridgeState.setEditorConfig).not.toHaveBeenCalled()
    expect(bridgeState.editorConfig.current).toBeNull()
    expect(bridgeState.didSetInitialConfig).toBe(false)
    expect(bridgeState.docState.setIsInConversionFromOtherFormat).not.toHaveBeenCalled()
    expect(bridgeState.docMap.size).toBe(0)
    expect(bridgeState.application.setRole).not.toHaveBeenCalled()
    expect(StandaloneDocsEditor).not.toHaveBeenCalled()
  })

  it('passes a validated Docs conversion to the editor and preserves it across re-renders', async () => {
    const { bridgeState, reportUserInterfaceError, initialize, rerender } = setup()
    const data = new Uint8Array(new ArrayBuffer(8), 2, 4)
    const config = { mode: 'conversion', data, type: { docType: 'doc', dataType: 'txt' } } as const

    await initialize(config)
    await waitFor(() => expect(StandaloneDocsEditor).toHaveBeenCalled())

    const initialization = vi.mocked(StandaloneDocsEditor).mock.calls.at(-1)?.[0].editorInitializationConfig
    expect(initialization).toEqual(config)
    expect(initialization?.mode === 'conversion' && initialization.data).toBe(data)
    expect(bridgeState.setEditorConfig).toHaveBeenCalledWith({
      documentId: 'document-id',
      userAddress: 'user@example.com',
      editorInitializationConfig: config,
    })
    expect(bridgeState.docState.setIsInConversionFromOtherFormat).toHaveBeenCalledTimes(1)
    expect(reportUserInterfaceError).not.toHaveBeenCalled()

    const renderCount = vi.mocked(StandaloneDocsEditor).mock.calls.length
    rerender()
    expect(vi.mocked(StandaloneDocsEditor).mock.calls.length).toBeGreaterThan(renderCount)
    expect(vi.mocked(StandaloneDocsEditor).mock.calls.at(-1)?.[0].editorInitializationConfig).toBe(initialization)
  })

  it.each([undefined, { mode: 'creation' } as const])(
    'initializes an existing or newly created document',
    async (config) => {
      const { bridgeState, reportUserInterfaceError, initialize, rerender } = setup()
      await initialize(config)
      rerender()
      await waitFor(() => expect(StandaloneDocsEditor).toHaveBeenCalled())

      expect(vi.mocked(StandaloneDocsEditor).mock.calls.at(-1)?.[0].editorInitializationConfig).toEqual(config)
      expect(bridgeState.didSetInitialConfig).toBe(true)
      expect(bridgeState.docState.setIsInConversionFromOtherFormat).not.toHaveBeenCalled()
      expect(reportUserInterfaceError).not.toHaveBeenCalled()
    },
  )

  it("hands the account's date locale to the editor once the user settings have loaded it", async () => {
    const { bridgeState, handler } = setup()
    const settings = { Locale: 'en_GB' } as Parameters<ClientRequiresEditorMethods['loadUserSettings']>[0]
    vi.mocked(loadLocales).mockImplementation(async () => {
      setDateLocales({ dateLocale: enGBLocale })
      return { update: true, localeCode: 'en_GB' }
    })

    await act(async () => {
      await handler.loadUserSettings(settings)
    })

    expect(loadLocales).toHaveBeenCalledWith({ locales: [], userSettings: settings })
    expect(bridgeState.application.setLocale).toHaveBeenCalledWith('en_GB')
    expect(bridgeState.application.setDateLocale).toHaveBeenCalledWith(enGBLocale)
  })

  it('reports a failed translation load and still hands over the loaded date locale', async () => {
    const { bridgeState, handler } = setup()
    const settings = { Locale: 'en_GB' } as Parameters<ClientRequiresEditorMethods['loadUserSettings']>[0]
    const error = new Error('No locale data for requested localeCode')
    vi.mocked(loadLocales).mockImplementation(async () => {
      setDateLocales({ dateLocale: enGBLocale })
      throw error
    })

    await act(async () => {
      await handler.loadUserSettings(settings)
    })

    expect(reportErrorToSentry).toHaveBeenCalledWith(error)
    expect(bridgeState.application.setDateLocale).toHaveBeenCalledWith(enGBLocale)
  })

  it('loads the Docs editor stylesheet for a Doc only', async () => {
    const loadStylesheet = vi.fn(() => ({}))
    vi.resetModules()
    vi.doMock('@proton-docs/docs-editor/style.css', loadStylesheet)

    const sheet = setup('sheet')
    await sheet.initialize()
    sheet.rerender()
    expect(loadStylesheet).not.toHaveBeenCalled()

    const doc = setup('doc')
    await doc.initialize()
    doc.rerender()
    await waitFor(() => expect(StandaloneDocsEditor).toHaveBeenCalled())
    expect(loadStylesheet).toHaveBeenCalledTimes(1)
  })

  it('reports a failed Docs stylesheet load as irrecoverable and does not mount the Doc', async () => {
    const error = new Error('Loading CSS chunk failed')
    vi.resetModules()
    vi.doMock('@proton-docs/docs-editor/style.css', () => {
      throw error
    })
    const { reportUserInterfaceError, initialize, rerender } = setup('doc')

    await initialize()
    rerender()

    await waitFor(() => expect(reportUserInterfaceError).toHaveBeenCalledWith(thrownBy(error), { irrecoverable: true }))
    expect(reportErrorToSentry).toHaveBeenCalledWith(thrownBy(error))
    expect(StandaloneDocsEditor).not.toHaveBeenCalled()
  })

  it('loads the Sheets editor stylesheet for a sheet only', async () => {
    const loadStylesheet = vi.fn(() => ({}))
    vi.resetModules()
    vi.doMock('@proton-docs/sheets-editor/style.css', loadStylesheet)

    const doc = setup('doc')
    await doc.initialize()
    doc.rerender()
    await waitFor(() => expect(StandaloneDocsEditor).toHaveBeenCalled())
    expect(loadStylesheet).not.toHaveBeenCalled()

    const sheet = setup('sheet')
    await sheet.initialize()
    sheet.rerender()
    // The reset registry gives the lazily loaded editor a fresh mock.
    const loadedSheetsEditor = await import('@proton-docs/sheets-editor')
    await waitFor(() => expect(loadedSheetsEditor.StandaloneSheetsEditor).toHaveBeenCalled())
    expect(loadStylesheet).toHaveBeenCalledTimes(1)
  })

  it('reports a failed Sheets stylesheet load as irrecoverable and does not mount the sheet', async () => {
    const error = new Error('Loading CSS chunk failed')
    vi.resetModules()
    vi.doMock('@proton-docs/sheets-editor/style.css', () => {
      throw error
    })
    const { reportUserInterfaceError, initialize, rerender } = setup('sheet')

    await initialize()
    rerender()

    await waitFor(() => expect(reportUserInterfaceError).toHaveBeenCalledWith(thrownBy(error), { irrecoverable: true }))
    expect(reportErrorToSentry).toHaveBeenCalledWith(thrownBy(error))
    expect(StandaloneSheetsEditor).not.toHaveBeenCalled()
  })

  it('continues accepting spreadsheet conversions for Sheets', async () => {
    const { bridgeState, reportUserInterfaceError, initialize } = setup('sheet')
    const config = {
      mode: 'conversion',
      data: new Uint8Array([1]),
      type: { docType: 'sheet', dataType: 'xlsx' },
    } as const
    await initialize(config)

    expect(bridgeState.editorConfig.current?.editorInitializationConfig).toBe(config)
    expect(bridgeState.docState.setIsInConversionFromOtherFormat).toHaveBeenCalledTimes(1)
    expect(reportUserInterfaceError).not.toHaveBeenCalled()
  })
})
