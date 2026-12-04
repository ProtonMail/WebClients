import { c, msgid } from 'ttag';

import { Card } from '@proton/atoms/Card/Card';
import { VisibilityTracker } from '@proton/components/components/visibility/VisibilityTracker';
import { IcServers } from '@proton/icons/icons/IcServers';

import type { Gateway } from '../../../types/Gateway';
import { ConnectedUsersPill } from './ConnectedUsersPill';
import { GatewayAccess } from './GatewayAccess';
import { GatewayActionsMenu } from './GatewayActionsMenu';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import { ServerLoadCard } from './ServerLoadCard';
import { getConnectedUsersNow } from './getConnectedUsersNow';
import { getGatewayAccess } from './getGatewayAccess';
import { getGatewayLogicals } from './getGatewayLogicals';
import { getLogicalServerPairs } from './getLogicalServerPairs';
import { useGatewayTimelines } from './useGatewayTimelines';

import './GatewayCard.scss';

interface Props {
    gateway: Gateway;
}

export const GatewayCard = ({ gateway }: Props) => {
    const { canViewGateways, users, groups, provisioningDuration } = useGatewaysChartViewContext();
    const { state, load } = useGatewayTimelines(gateway);

    const logicalServerPairs = getLogicalServerPairs(gateway);
    const serverIds = logicalServerPairs.map(({ server }) => server.ID).join();

    const { main, provisioningCount: provisioningCounter } = getGatewayLogicals(gateway);
    const connectedUsersNow = getConnectedUsersNow(state);

    return (
        <VisibilityTracker
            key={serverIds}
            as="section"
            aria-label={gateway.Name}
            threshold="any"
            marginAroundTarget="50% 0px"
            onEnter={load}
        >
            <Card rounded="xl" bordered={false} className="flex flex-column gap-4">
                <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 flex flex-column gap-1">
                        <div className="flex flex-nowrap items-start gap-2 text-lg">
                            <span className="gateway-card-name-icon flex items-center shrink-0" aria-hidden="true">
                                <IcServers />
                            </span>
                            <h3 className="flex-1 text-lg text-semibold text-ellipsis" title={gateway.Name}>
                                {gateway.Name}
                            </h3>
                        </div>
                        {canViewGateways && <GatewayAccess access={getGatewayAccess(main, users, groups)} />}
                    </div>
                    {canViewGateways && (
                        <div className="flex flex-nowrap items-center gap-2 shrink-0">
                            {logicalServerPairs.length > 0 && <ConnectedUsersPill connectedUsers={connectedUsersNow} />}
                            <GatewayActionsMenu />
                        </div>
                    )}
                </div>

                {logicalServerPairs.length > 0 && (
                    <ul className="unstyled">
                        {logicalServerPairs.map(({ logical, server }) => (
                            <li key={server.ID}>
                                <ServerLoadCard logical={logical} server={server} timelinesState={state} />
                            </li>
                        ))}
                    </ul>
                )}

                {provisioningCounter > 0 && (
                    <p className="m-0 color-weak">
                        {/* Same variable names as the table view, so both share one translation */}
                        {c('Info').ngettext(
                            msgid`${provisioningCounter} server is still being set up. This usually takes around ${provisioningDuration}.`,
                            `${provisioningCounter} servers are still being set up. This usually takes around ${provisioningDuration}.`,
                            provisioningCounter
                        )}
                    </p>
                )}
            </Card>
        </VisibilityTracker>
    );
};
