import type { Gateway } from '../../../types/Gateway';
import { GatewayCard } from './GatewayCard';

interface Props {
    gateways: readonly Gateway[];
}

export const GatewaysChartView = ({ gateways }: Props) => (
    <div className="flex flex-column gap-4">
        {gateways.map((gateway) => (
            <GatewayCard key={`gateway-${gateway.Name}`} gateway={gateway} />
        ))}
    </div>
);
