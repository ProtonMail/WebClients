import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { renderHook, waitFor } from '@testing-library/react'

import { useSheetsFeatureFlags } from './use-sheets-feature-flags'

vi.mock('@proton/shared/lib/env', () => ({ isDevOrBlack: () => true }))

function createClientInvoker(enabledFlags: string[]) {
  const checkIfFeatureFlagIsEnabled = vi.fn(async (flag: string) => enabledFlags.includes(flag))
  return {
    clientInvoker: { checkIfFeatureFlagIsEnabled } as unknown as EditorRequiresClientMethods,
    checkIfFeatureFlagIsEnabled,
  }
}

describe('useSheetsFeatureFlags on dev and black', () => {
  it('turns the other flags on without asking Unleash', () => {
    const { clientInvoker, checkIfFeatureFlagIsEnabled } = createClientInvoker([])
    const { result } = renderHook(() => useSheetsFeatureFlags(clientInvoker))

    expect(result.current.SheetsTablesEnabled).toBe(true)
    expect(result.current.SheetsStatusBarEnabled).toBe(true)
    expect(checkIfFeatureFlagIsEnabled).not.toHaveBeenCalledWith('SheetsTablesEnabled')
  })

  it("turns Sheets' Theme item on with the dark theme of Docs and Sheets", () => {
    const { clientInvoker, checkIfFeatureFlagIsEnabled } = createClientInvoker([])
    const { result } = renderHook(() => useSheetsFeatureFlags(clientInvoker))

    expect(result.current.SheetsDarkThemeEnabled).toBe(true)
    expect(checkIfFeatureFlagIsEnabled).not.toHaveBeenCalledWith('DocsDarkTheme')
  })

  it('keeps SheetsODSExportEnabled off when Unleash has it off', async () => {
    const { clientInvoker, checkIfFeatureFlagIsEnabled } = createClientInvoker([])
    const { result } = renderHook(() => useSheetsFeatureFlags(clientInvoker))

    await waitFor(() => expect(checkIfFeatureFlagIsEnabled).toHaveBeenCalledWith('SheetsODSExportEnabled'))
    expect(result.current.SheetsODSExportEnabled).toBe(false)
  })

  it('turns SheetsODSExportEnabled on when Unleash has it on', async () => {
    const { clientInvoker } = createClientInvoker(['SheetsODSExportEnabled'])
    const { result } = renderHook(() => useSheetsFeatureFlags(clientInvoker))

    await waitFor(() => expect(result.current.SheetsODSExportEnabled).toBe(true))
  })
})
