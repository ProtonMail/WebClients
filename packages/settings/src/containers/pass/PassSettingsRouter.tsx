import type { ReactNode } from 'react';
import { Route, Switch, useRouteMatch } from 'react-router-dom';

import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import { getIsSectionAvailable, getSectionPath } from '@proton/components/containers/layout/helper';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import { PassEvents } from '@proton/organization/b2bDashboard/Pass/PassEvents';
import PassPolicies from '@proton/pass/components/Organization/Policies/PassPolicies';
import { PassReports } from '@proton/pass/components/Organization/Reports/PassReports';
import { PassBridgeProvider } from '@proton/pass/lib/bridge/PassBridgeProvider';

import PassDownloadsSettingsPage from './pages/PassDownloadsSettingsPage';
import type { getPassAppRoutes } from './routes';

const PassSettingsRouter = ({
    passAppRoutes,
    redirect,
}: {
    passAppRoutes: ReturnType<typeof getPassAppRoutes>;
    redirect: ReactNode;
}) => {
    const { path } = useRouteMatch();

    const {
        routes: { downloads, activityLogs, policies, reports },
    } = passAppRoutes;

    return (
        <Switch>
            <Route path={getSectionPath(path, downloads)}>
                <PrivateMainSettingsArea config={downloads} variant={SettingsLayoutVariant.Card}>
                    <PassDownloadsSettingsPage />
                </PrivateMainSettingsArea>
            </Route>
            {getIsSectionAvailable(activityLogs) && (
                <Route path={getSectionPath(path, activityLogs)}>
                    <PrivateMainSettingsArea config={activityLogs}>
                        <PassEvents upgradeRequired={activityLogs.upgradeRequired} />
                    </PrivateMainSettingsArea>
                </Route>
            )}
            {getIsSectionAvailable(policies) && (
                <Route path={getSectionPath(path, policies)}>
                    <PrivateMainSettingsArea config={policies}>
                        <PassBridgeProvider>
                            <PassPolicies upgradeRequired={policies.upgradeRequired} />
                        </PassBridgeProvider>
                    </PrivateMainSettingsArea>
                </Route>
            )}
            {getIsSectionAvailable(reports) && (
                <Route path={getSectionPath(path, reports)}>
                    <PrivateMainSettingsArea config={reports}>
                        <PassBridgeProvider>
                            <PassReports upgradeRequired={reports.upgradeRequired} />
                        </PassBridgeProvider>
                    </PrivateMainSettingsArea>
                </Route>
            )}
            {redirect}
        </Switch>
    );
};

export default PassSettingsRouter;
