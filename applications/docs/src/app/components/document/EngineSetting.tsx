import { useId, useState } from 'react'

import {
  type EngineSetting as Setting,
  changeEngineSetting,
  getPickedEngine,
  getPickedDefaultEngine,
  isEngineOverrideHonoured,
  readEngineSetting,
} from '~/utils/engine'

/**
 * The debug menu's Engine setting, on both engines' menus: which engine this browser opens text documents on, Default
 * following `DocsRealtimeSdkEnabled` (and a fallback's pin), showing the engine it gives this load. Changing it stores the browser's override and reloads the page, so the open
 * document opens on it. Only where the override is honoured (dev, black, the alpha release channel), and never on a
 * spreadsheet, which only v0 opens. In English only, as the debug menus are.
 */
export function EngineSetting() {
  const id = useId()
  const [setting, setSetting] = useState(readEngineSetting)
  const choice = getPickedEngine()
  if (!isEngineOverrideHonoured() || !choice || choice.reason === 'sheet') {
    return null
  }
  const defaultEngine = getPickedDefaultEngine()

  return (
    <div className="flex flex-col gap-1 px-1" data-testid="debug-engine-setting">
      <label htmlFor={id} className="font-semibold">
        Engine
      </label>
      <select
        id={id}
        className="rounded border border-[--border-norm] bg-[--background-norm] px-2 py-1"
        value={setting}
        onChange={(event) => {
          const next = event.target.value as Setting
          if (changeEngineSetting(next)) {
            setSetting(next)
          }
        }}
      >
        <option value="default">{defaultEngine ? `Default (${defaultEngine})` : 'Default'}</option>
        <option value="v0">docs-core (v0)</option>
        <option value="v1">realtime-sdk (v1)</option>
      </select>
      <div className="color-weak text-sm">
        For every document in this browser. Changing it reloads the page. This load is on {choice.engine}.
      </div>
    </div>
  )
}
