import { act, render } from '@testing-library/react'
import type { PropsWithChildren } from 'react'
import type { AppPlatform } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { SheetsDependencies } from '@proton-docs/sheets-editor'

import { Application } from '../../../Lib/Application'
import { ApplicationProvider } from '../../ApplicationProvider'
import { createClientInvokerFixture } from '../docs/create-client-invoker-fixture'
import type { SheetsEditorSource } from './sheets-editor-source'
import { SheetsAdapter } from './SheetsAdapter'

vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn() }),
}))

it("waits for the platform as well as the client's dismissals before What's new can show", async () => {
  let answerPlatform: (platform: AppPlatform) => void = () => {}
  const clientInvoker = createClientInvokerFixture()
  clientInvoker.getAppPlatform = vi.fn(() => new Promise<AppPlatform>((resolve) => (answerPlatform = resolve)))
  clientInvoker.getWhatsNewDismissed = vi.fn(async () => ['tables'])
  let dependencies: SheetsDependencies | undefined
  const sheetsEditor = {
    SheetsDependenciesProvider: (props: PropsWithChildren<{ dependencies: SheetsDependencies }>) => {
      dependencies = props.dependencies
      return null
    },
    resolveDefaultWorkbookLocale: () => 'en-us',
  } as unknown as SheetsEditorSource

  render(
    <ApplicationProvider application={new Application()}>
      <SheetsAdapter clientInvoker={clientInvoker} sheetsEditor={sheetsEditor} />
    </ApplicationProvider>,
  )
  await act(async () => {})

  expect(clientInvoker.getWhatsNewDismissed).toHaveBeenCalledWith('sheets')
  expect(dependencies?.whatsNewDismissed).toBeNull()

  await act(async () => answerPlatform('nativeMobileWeb'))

  expect(dependencies?.whatsNewDismissed).toEqual(['tables'])
  dependencies?.dismissWhatsNew?.(['dark-mode'])
  expect(clientInvoker.dismissWhatsNew).toHaveBeenCalledWith('sheets', ['dark-mode'])
})
