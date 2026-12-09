import { useMemo, useState } from 'react';

import { c } from 'ttag';

import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import type { GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { ServerFlagAndPlace } from './ServerFlagAndPlace';
import { ServerLoadChart, formatLoad } from './ServerLoadChart';
import { TimelineRangeToggle } from './TimelineRangeToggle';
import { getServerLoad } from './serverLoad';
import { DEFAULT_TIMELINE_RANGE, type TimelineRange } from './timelineRange';
import type { GatewayTimelinesState } from './useGatewayTimelines';

export interface ServerLoadProps {
    gatewayName: string;
    logical: GatewayLogical;
    server: GatewayServer;
    timelinesState: GatewayTimelinesState;
}

const CHART_HEIGHT = { '--h-custom': '16rem' };

const NO_FIGURES = { currentLoad: null, peakLoad: null, averageLoad: null };

const Figure = ({ label, value }: { label: string; value: number | null }) => (
    <div className="flex-1 flex flex-column-reverse">
        <span className="color-weak text-sm">{label}</span>
        <span className="text-3xl text-semibold">{formatLoad(value)}</span>
    </div>
);

interface Props extends ServerLoadProps, ModalStateProps {}

export const ServerLoadModal = ({ gatewayName, logical, server, timelinesState, ...modalProps }: Props) => {
    const [range, setRange] = useState<TimelineRange>(DEFAULT_TIMELINE_RANGE);
    const serverLoad = useMemo(
        () => getServerLoad(timelinesState, server.ID, range),
        [timelinesState, server.ID, range]
    );
    const { currentLoad, peakLoad, averageLoad } = serverLoad.status === 'ready' ? serverLoad : NO_FIGURES;
    const ip = server.ExitIPv4;

    return (
        <ModalTwo size="large" {...modalProps}>
            <ModalTwoHeader
                title={<ServerFlagAndPlace logical={logical} />}
                titleClassName="flex flex-nowrap items-center gap-2"
                subline={`${ip} · ${gatewayName}`}
            />
            <ModalTwoContent className="flex flex-column gap-6">
                <div className="flex flex-column-reverse md:flex-row md:flex-nowrap md:items-end justify-space-between gap-4">
                    <div className="flex-1 flex gap-x-8 gap-y-4">
                        <Figure label={c('Label').t`Current load`} value={currentLoad} />
                        <Figure label={c('Label').t`Peak load`} value={peakLoad} />
                        <Figure label={c('Label').t`Average load`} value={averageLoad} />
                    </div>
                    <TimelineRangeToggle value={range} onChange={setRange} />
                </div>
                <div className="w-full h-custom" style={CHART_HEIGHT}>
                    <ServerLoadChart serverLoad={serverLoad} ip={ip} withValueGuides />
                </div>
            </ModalTwoContent>
        </ModalTwo>
    );
};
