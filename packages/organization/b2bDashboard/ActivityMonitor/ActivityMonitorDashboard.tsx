import { useMemo, useState } from 'react';

import { c } from 'ttag';

import { Tabs } from '@proton/components/components/tabs/Tabs';
import SettingsSectionExtraWide from '@proton/components/containers/account/SettingsSectionExtraWide';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import isTruthy from '@proton/utils/isTruthy';

import { OrganizationEvents } from '../Organization/OrganizationEvents';
import { PassEvents } from '../Pass/PassEvents';
import { VPNEvents } from '../VPN/VPNEvents';
import ActivityMonitorEvents from './ActivityMonitorEvents';
import { getMonitoringAvailability } from './getMonitoringAvailability';

interface Props {
    organization?: OrganizationExtended;
    entitlements: EntitlementChecksForOrgAndUser;
}

const ActivityMonitorDashboard = ({ organization, entitlements }: Props) => {
    const [activeTab, setActiveTab] = useState(0);
    const monitoring = useMemo(
        () => getMonitoringAvailability({ organization, entitlements }),
        [organization, entitlements]
    );

    const tabs = useMemo(
        () =>
            [
                monitoring.accounts && {
                    title: c('Accounts').t`Accounts`,
                    content: <ActivityMonitorEvents />,
                },
                monitoring.organization && {
                    title: c('Organization').t`Organization`,
                    content: <OrganizationEvents />,
                },
                monitoring.vpnGateways && {
                    title: c('VPN Gateways').t`VPN Gateways`,
                    content: <VPNEvents />,
                },
                monitoring.pass && {
                    title: PASS_APP_NAME,
                    content: <PassEvents upgradeRequired={false} />,
                },
            ].filter(isTruthy),
        [monitoring]
    );

    return (
        <SettingsSectionExtraWide>
            <Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} />
        </SettingsSectionExtraWide>
    );
};

export default ActivityMonitorDashboard;
