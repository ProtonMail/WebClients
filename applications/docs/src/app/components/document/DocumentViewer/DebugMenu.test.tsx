import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { getPickedEngine, getPickedDefaultEngine, isEngineOverrideHonoured } from '~/utils/engine'
import { DebugMenu } from './DebugMenu'

vi.mock('~/utils/engine', async () => ({
  ...(await vi.importActual('~/utils/engine')),
  getPickedEngine: vi.fn(),
  getPickedDefaultEngine: vi.fn(),
  isEngineOverrideHonoured: vi.fn(),
}))

vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn() }),
}))

vi.mock('./UpdateReplayTool', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div data-testid="update-replay-tool">
      <button onClick={onClose}>Close Update Replay Tool</button>
    </div>
  ),
}))

const SPREADSHEET_STATE = { sheets: [{ sheetId: 1 }] }

function renderMenu(documentType: 'doc' | 'sheet') {
  const editorController = { getDocumentClientId: vi.fn(async () => 1) }
  const application = {} as ApplicationProviderProps['application']
  render(
    <DebugMenu
      editorController={editorController as unknown as EditorControllerInterface}
      documentState={{} as DocumentState}
      documentType={documentType}
    />,
    { wrapper: ({ children }) => <ApplicationProvider application={application}>{children}</ApplicationProvider> },
  )
}

function renderSpreadsheetMenu() {
  const editorController = {
    getDocumentClientId: vi.fn(async () => 1),
    replaceLocalSpreadsheetState: vi.fn(async () => {}),
  }
  const application = {} as ApplicationProviderProps['application']
  render(
    <DebugMenu
      editorController={editorController as unknown as EditorControllerInterface}
      documentState={{} as DocumentState}
      documentType="sheet"
    />,
    { wrapper: ({ children }) => <ApplicationProvider application={application}>{children}</ApplicationProvider> },
  )
  return { editorController }
}

async function applySpreadsheetStateFromFile() {
  const file = new File([JSON.stringify(SPREADSHEET_STATE)], 'state.json', { type: 'application/json' })
  // jsdom's File has no text().
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(SPREADSHEET_STATE) })
  await userEvent.upload(screen.getByTestId('apply-spreadsheet-state-input'), file)
}

describe('DebugMenu', () => {
  it.each(['doc', 'sheet'] as const)(
    'minimizes to its button while keeping the Update Replay Tool open, in a %s',
    async (documentType) => {
      renderMenu(documentType)
      await userEvent.click(screen.getByTestId('debug-menu-button'))
      expect(screen.queryByRole('button', { name: 'Minimize menu' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Open Update Replay Tool' }))
      await screen.findByTestId('update-replay-tool')

      await userEvent.click(screen.getByRole('button', { name: 'Minimize menu' }))

      expect(screen.queryByTestId('debug-menu')).not.toBeInTheDocument()
      expect(screen.getByTestId('update-replay-tool')).toBeInTheDocument()

      await userEvent.click(screen.getByTestId('debug-menu-button'))
      expect(screen.getByTestId('debug-menu')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Close menu' }))
      expect(screen.queryByTestId('debug-menu')).not.toBeInTheDocument()
      expect(screen.queryByTestId('update-replay-tool')).not.toBeInTheDocument()
    },
  )

  it('applies a spreadsheet state from a file without persisting it by default', async () => {
    const { editorController } = renderSpreadsheetMenu()
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    expect(screen.getByTestId('persist-applied-spreadsheet-state-input')).not.toBeChecked()
    await applySpreadsheetStateFromFile()

    await waitFor(() =>
      expect(editorController.replaceLocalSpreadsheetState).toHaveBeenCalledWith(SPREADSHEET_STATE, false),
    )
  })

  it('persists the applied spreadsheet state when the toggle is on', async () => {
    const { editorController } = renderSpreadsheetMenu()
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    await userEvent.click(screen.getByTestId('persist-applied-spreadsheet-state-input'))
    await applySpreadsheetStateFromFile()

    await waitFor(() =>
      expect(editorController.replaceLocalSpreadsheetState).toHaveBeenCalledWith(SPREADSHEET_STATE, true),
    )
  })
})

describe('DebugMenu: the Engine setting', () => {
  const reload = vi.fn()

  beforeEach(() => {
    vi.mocked(isEngineOverrideHonoured).mockReturnValue(true)
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v0', reason: 'flag' })
    vi.mocked(getPickedDefaultEngine).mockReturnValue('v0')
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    reload.mockClear()
    localStorage.removeItem('docs-engine')
  })

  it("shows Default, with the flag's engine for this load, where the override is honoured", async () => {
    renderMenu('doc')
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    const select = screen.getByRole('combobox', { name: 'Engine' })
    expect(select).toHaveValue('default')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Default (v0)',
      'docs-core (v0)',
      'realtime-sdk (v1)',
    ])
  })

  it('realtime-sdk (v1) stores docs-engine v1 and reloads, so the document opens on v1', async () => {
    renderMenu('doc')
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Engine' }), 'realtime-sdk (v1)')

    expect(localStorage.getItem('docs-engine')).toBe('v1')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('shows the stored override, and Default clears it and reloads', async () => {
    localStorage.setItem('docs-engine', 'v0')
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v0', reason: 'override' })
    vi.mocked(getPickedDefaultEngine).mockReturnValue('v1')
    renderMenu('doc')
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    const select = screen.getByRole('combobox', { name: 'Engine' })
    expect(select).toHaveValue('v0')
    await userEvent.selectOptions(select, 'Default (v1)')

    expect(localStorage.getItem('docs-engine')).toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('is not there on beta or live, where the override is ignored', async () => {
    vi.mocked(isEngineOverrideHonoured).mockReturnValue(false)
    renderMenu('doc')
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    expect(screen.getByTestId('debug-menu')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Engine' })).not.toBeInTheDocument()
  })

  it('is not there on a spreadsheet, which only v0 opens', async () => {
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v0', reason: 'sheet' })
    renderMenu('sheet')
    await userEvent.click(screen.getByTestId('debug-menu-button'))

    expect(screen.queryByRole('combobox', { name: 'Engine' })).not.toBeInTheDocument()
  })
})
