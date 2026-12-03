import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { useEffect, useMemo, useState } from 'react'

import type { SheetsFeatureFlags } from '@proton-docs/sheets-editor'

type FeatureFlagName = Parameters<EditorRequiresClientMethods['checkIfFeatureFlagIsEnabled']>[0]
const isDevOrBlackEnvironment = isDevOrBlack()

/**
 * Dev and black turn every Sheets flag on whatever Unleash says, except these: they follow Unleash there too,
 * so e2e tests and whoever tries them see the flag's real state.
 */
const flagsFollowingUnleashOnDevAndBlack: ReadonlySet<FeatureFlagName> = new Set(['SheetsODSExportEnabled'])

function isForcedOnByEnvironment(featureFlag: FeatureFlagName) {
  return isDevOrBlackEnvironment && !flagsFollowingUnleashOnDevAndBlack.has(featureFlag)
}

function useFeatureFlag(clientInvoker: EditorRequiresClientMethods, featureFlag: FeatureFlagName) {
  const forcedOn = isForcedOnByEnvironment(featureFlag)
  const [enabled, setEnabled] = useState(forcedOn)

  useEffect(() => {
    if (forcedOn) {
      return
    }

    let cancelled = false

    void clientInvoker
      .checkIfFeatureFlagIsEnabled(featureFlag)
      .then((isEnabled) => {
        if (!cancelled) {
          setEnabled(isEnabled)
        }
      })
      .catch(console.error)

    return () => {
      cancelled = true
    }
  }, [clientInvoker, featureFlag, forcedOn])

  return enabled
}

/** Resolves Proton rollout flags at the production shell boundary. */
export function useSheetsFeatureFlags(clientInvoker: EditorRequiresClientMethods): SheetsFeatureFlags {
  const SheetsActionsStorageEnabled = useFeatureFlag(clientInvoker, 'SheetsActionsStorageEnabled')
  const SheetsCustomDateTimeFormatEnabled = useFeatureFlag(clientInvoker, 'SheetsCustomDateTimeFormatEnabled')
  const SheetsCustomNumberFormatEnabled = useFeatureFlag(clientInvoker, 'SheetsCustomNumberFormatEnabled')
  // Sheets' Theme item shows with the dark theme of Docs and Sheets.
  const SheetsDarkThemeEnabled = useFeatureFlag(clientInvoker, 'DocsDarkTheme')
  const SheetsDriftDetectionEnabled = useFeatureFlag(clientInvoker, 'SheetsDriftDetectionEnabled')
  const SheetsODSExportEnabled = useFeatureFlag(clientInvoker, 'SheetsODSExportEnabled')
  const SheetsPatchesStorageEnabled = useFeatureFlag(clientInvoker, 'SheetsPatchesStorageEnabled')
  const SheetsSdkFormatting = useFeatureFlag(clientInvoker, 'SheetsSdkFormatting')
  const SheetsStatusBarEnabled = useFeatureFlag(clientInvoker, 'SheetsStatusBarEnabled')
  const SheetsTablesEnabled = useFeatureFlag(clientInvoker, 'SheetsTablesEnabled')

  return useMemo(
    () => ({
      SheetsActionsStorageEnabled,
      SheetsCustomDateTimeFormatEnabled,
      SheetsCustomNumberFormatEnabled,
      SheetsDarkThemeEnabled,
      SheetsDriftDetectionEnabled,
      SheetsODSExportEnabled,
      SheetsPatchesStorageEnabled,
      SheetsSdkFormatting,
      SheetsStatusBarEnabled,
      SheetsTablesEnabled,
    }),
    [
      SheetsActionsStorageEnabled,
      SheetsCustomDateTimeFormatEnabled,
      SheetsCustomNumberFormatEnabled,
      SheetsDarkThemeEnabled,
      SheetsDriftDetectionEnabled,
      SheetsODSExportEnabled,
      SheetsPatchesStorageEnabled,
      SheetsSdkFormatting,
      SheetsStatusBarEnabled,
      SheetsTablesEnabled,
    ],
  )
}
