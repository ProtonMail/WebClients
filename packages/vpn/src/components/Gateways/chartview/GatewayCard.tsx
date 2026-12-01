import { Card } from '@proton/atoms/Card/Card';
import { VisibilityTracker } from '@proton/components/components/visibility/VisibilityTracker';

import type { Gateway } from '../../../types/Gateway';
import { ServerLoadCard } from './ServerLoadCard';
import { getLogicalServerPairs } from './getLogicalServerPairs';
import { useGatewayTimelines } from './useGatewayTimelines';

interface Props {
    gateway: Gateway;
}

export const GatewayCard = ({ gateway }: Props) => {
    const { state, load } = useGatewayTimelines(gateway);

    const logicalServerPairs = getLogicalServerPairs(gateway);
    const serverIds = logicalServerPairs.map(({ server }) => server.ID).join();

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
                <h3 className="text-lg text-semibold text-ellipsis" title={gateway.Name}>
                    {gateway.Name}
                </h3>

                {logicalServerPairs.length > 0 && (
                    <ul className="unstyled">
                        {logicalServerPairs.map(({ logical, server }) => (
                            <li key={server.ID}>
                                <ServerLoadCard logical={logical} server={server} timelinesState={state} />
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </VisibilityTracker>
    );
};
