import { OfferRenewNoticeProvider } from '@proton/payments-ui/ui/components/OfferRenewNoticeProvider'

import { HomepageAdapter } from '../__components/HomepageAdapter'
import { HomepageShell } from '../__components/HomepageShell'
import { HomepageModuleProvider, useHomepageModule } from '../__utils/useHomepageModule'

export default function HomepagePage() {
  return (
    <HomepageModuleProvider>
      <HomepageAdapter>
        <OfferRenewNoticeProvider>
          <HomepageShell>
            <ModuleHomepageContent />
          </HomepageShell>
        </OfferRenewNoticeProvider>
      </HomepageAdapter>
    </HomepageModuleProvider>
  )
}

function ModuleHomepageContent() {
  const { HomepageContent } = useHomepageModule()
  return <HomepageContent />
}
