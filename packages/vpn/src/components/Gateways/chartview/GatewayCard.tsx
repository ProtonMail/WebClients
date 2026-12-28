import { type ReactNode, useRef } from 'react';

import { c, msgid } from 'ttag';

import { Card } from '@proton/atoms/Card/Card';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { useVisibilityTracker } from '@proton/hooks/useVisibilityTracker';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { IcServers } from '@proton/icons/icons/IcServers';
import clsx from '@proton/utils/clsx';

import type { Gateway } from '../../../types/Gateway';
import { ConnectedUsersPill } from './ConnectedUsersPill';
import { GatewayAccess } from './GatewayAccess';
import { GatewayActionsMenu } from './GatewayActionsMenu';
import { GatewayEditDrawer } from './GatewayEditDrawer';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import { ServerLoadCard } from './ServerLoadCard';
import { getConnectedUsersNow } from './getConnectedUsersNow';
import { getGatewayAccess } from './getGatewayAccess';
import { getGatewayLogicals } from './getGatewayLogicals';
import { getLogicalServerPairs } from './getLogicalServerPairs';
import { useGatewayTimelines } from './useGatewayTimelines';

import './GatewayCard.scss';

const SERVER_GRID_COLUMNS: Record<number, string> = { 1: '', 2: 'xl:grid-cols-2' };

interface GatewayCardSectionProps {
    name: string;
    onEnter: () => void;
    children: ReactNode;
}

const GatewayCardSection = ({ name, onEnter, children }: GatewayCardSectionProps) => {
    const ref = useRef<HTMLElement>(null);
    useVisibilityTracker(ref, { threshold: 'any', marginAroundTarget: '50% 0px', onEnter });

    return (
        <section ref={ref} aria-label={name}>
            {children}
        </section>
    );
};

interface Props {
    gateway: Gateway;
}

export const GatewayCard = ({ gateway }: Props) => {
    const { canViewGateways, users, groups, provisioningDuration, deleteGateway } = useGatewaysChartViewContext();
    const { state, load } = useGatewayTimelines(gateway);
    const [editDrawerProps, setEditDrawerOpen, renderEditDrawer] = useModalState();

    const logicalServerPairs = getLogicalServerPairs(gateway);
    const serverIds = logicalServerPairs.map(({ server }) => server.ID).join();

    const { main, provisioningCount: provisioningCounter } = getGatewayLogicals(gateway);
    const connectedUsersNow = getConnectedUsersNow(state);

    return (
        <GatewayCardSection key={serverIds} name={gateway.Name} onEnter={load}>
            <Card rounded="xl" bordered={false} className="flex flex-column gap-4">
                <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 flex flex-column gap-1">
                        <div className="flex flex-nowrap items-start gap-2 text-lg">
                            <span className="gateway-card-line-icon flex items-center shrink-0" aria-hidden="true">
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
                            <GatewayActionsMenu
                                onEdit={() => setEditDrawerOpen(true)}
                                onDelete={() => deleteGateway(gateway)}
                            />
                        </div>
                    )}
                    {renderEditDrawer && <GatewayEditDrawer gateway={gateway} {...editDrawerProps} />}
                </div>

                {logicalServerPairs.length > 0 && (
                    <ul
                        className={clsx(
                            'unstyled m-0 grid gap-3',
                            SERVER_GRID_COLUMNS[logicalServerPairs.length] ?? 'xl:grid-cols-3'
                        )}
                    >
                        {logicalServerPairs.map(({ logical, server }) => (
                            <li key={server.ID} className="min-w-0">
                                <ServerLoadCard
                                    gatewayName={gateway.Name}
                                    logical={logical}
                                    server={server}
                                    timelinesState={state}
                                />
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

                {logicalServerPairs.length === 1 && (
                    <p className="m-0 flex flex-nowrap items-start gap-2 color-weak text-sm">
                        <span className="gateway-card-line-icon flex items-center shrink-0" aria-hidden="true">
                            <IcInfoCircle />
                        </span>
                        {c('Info')
                            .t`We highly recommend having multiple servers in different locations to provide redundancy.`}
                    </p>
                )}
            </Card>
        </GatewayCardSection>
    );
};
