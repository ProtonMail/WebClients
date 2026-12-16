import { useFlag } from '@proton/unleash/useFlag'
// Don't use: breaks mocking unleash in E2E tests
import { isDevOrBlack } from '@proton/shared/lib/env'

/*
SDK switch flags, read once per page load by useEngine (engine.ts), never live:
- DocsRealtimeSdkEnabled - on, every text document the load opens (/doc, /new, public links) runs on v1, doc2; off, on
  v0, legacy. The browser's docs-engine in localStorage, v0 or v1, which the debug menu's Engine setting stores, forces
  the load's engine, only in dev, on black and on the alpha release channel (engine.ts), never on beta or live.
- SheetsRealtimeSdkEnabled - the same for sheets (/sheet), read by useSheetEngine, with the browser's sheets-engine as
  its override. Every sheet still runs v0, whatever the flag or the override say, until v1 opens sheets.

Other flags:
- DocsHomepageBulkTrash - no dependencies
- DocsHomepageBulkMove - requires DocsHomepageBulkTrash.
  It also shows row actions on hover only, and gives a selection's row menu just Move and Move to trash.
- DocsHomepageModule - no dependencies. The homepage from the published @proton-docs/homepage package instead of
  app/homepage.
*/

export function useIsSheetsRealtimeSdkEnabled() {
  return useFlag('SheetsRealtimeSdkEnabled')
}

// Other flags

export function useBulkTrashEnabled() {
  return useFlag('DocsHomepageBulkTrash')
}

export function useIsHomepagePackageEnabled() {
  return useFlag('DocsHomepageModule')
}

export function useBulkMoveEnabled() {
  const bulkMove = useFlag('DocsHomepageBulkMove')
  const bulkTrash = useBulkTrashEnabled()
  return bulkMove && bulkTrash
}

export function useIsOpenTracerEnabled() {
  return useFlag('DocsOpenTracer')
}

export function useIsGatePrivateInviteAccessEnabled() {
  return useFlag('DocsGatePrivateInviteAccess')
}

export function useIsDarkThemeEnabled() {
  return useFlag('DocsDarkTheme') || isDevOrBlack()
}

export function useIsODTEnabled() {
  return useFlag('DocsODTEnabled')
}

/**
 * Checks if the user is allowed to download logs.
 * It will only be active for alpha and dev/black environments for now.
 * @returns true if the user is allowed to download logs, false otherwise.
 */
export function useIsDownloadLogsAllowed() {
  return useFlag('DownloadLogs')
}

// The homepage module (app/homepage) ignores this kill switch and always shows Sheets.
export function useIsSheetsEnabled() {
  const killswitch = useFlag('DocsSheetsDisabled')
  return !killswitch
}
