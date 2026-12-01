import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportOdtDownloaded } from './reportOdtDownloaded'

vi.mock('@proton/shared/lib/helpers/metrics')

const api = vi.fn() as unknown as Api

describe('reportOdtDownloaded', () => {
  beforeEach(() => vi.mocked(sendTelemetryReport).mockClear())

  it('reports an .odt download to the Docs editor group', () => {
    reportOdtDownloaded(api, 'odt', TelemetryDocsEditorEvents.odt_version_downloaded)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsEditor,
      event: TelemetryDocsEditorEvents.odt_version_downloaded,
      delay: false,
    })
  })
})
