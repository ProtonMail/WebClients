import { useId, useMemo } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ChartCard } from '@proton/charts/ChartCard';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Meter from '@proton/components/components/progress/Meter';
import { IcArrowsFromCenter } from '@proton/icons/icons/IcArrowsFromCenter';

import { ServerFlagAndPlace } from './ServerFlagAndPlace';
import { ServerLoadChart, formatLoad } from './ServerLoadChart';
import { ServerLoadModal, type ServerLoadProps } from './ServerLoadModal';
import { getServerLoad } from './serverLoad';
import { DEFAULT_TIMELINE_RANGE } from './timelineRange';

import './ServerLoadCard.scss';

const METER_WIDTH = { '--w-custom': '5rem' };
const CHART_HEIGHT = { '--h-custom': '6.5rem' };

const CurrentLoad = ({ value }: { value: number | null }) => {
    const labelId = useId();

    return (
        <div className="flex flex-nowrap items-center gap-3">
            <span id={labelId} className="color-hint text-sm">{c('Label').t`Current load`}</span>
            <Meter
                thin
                value={value ?? undefined}
                aria-labelledby={labelId}
                aria-hidden={value === null}
                className="w-custom"
                style={METER_WIDTH}
            />
            <span className="text-semibold">{formatLoad(value)}</span>
        </div>
    );
};

export const ServerLoadCard = (props: ServerLoadProps) => {
    const { server, logical, timelinesState } = props;
    const [modalProps, openModal, renderModal] = useModalState();
    const serverLoad = useMemo(
        () => getServerLoad(timelinesState, server.ID, DEFAULT_TIMELINE_RANGE),
        [timelinesState, server.ID]
    );
    const ip = server.ExitIPv4;

    return (
        <>
            <div
                role="presentation"
                className="server-load-card relative interactive-pseudo-protrude interactive--no-background group-hover-opacity-container rounded-lg h-full cursor-pointer"
                onClick={() => openModal(true)}
            >
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="absolute top-0 right-0 m-3 mouse:group-hover:opacity-100"
                    aria-label={c('Action').t`Show load history for ${ip}`}
                >
                    <IcArrowsFromCenter />
                </Button>
                <ChartCard gap={3} className="h-full">
                    <ChartCard.Row className="grid-align-icon-center gap-x-2">
                        <ServerFlagAndPlace logical={logical} />
                        <span className="color-hint text-sm text-ellipsis" title={ip}>
                            {ip}
                        </span>
                    </ChartCard.Row>
                    <ChartCard.Row>
                        <div className="w-full h-custom text-sm" style={CHART_HEIGHT}>
                            <ServerLoadChart serverLoad={serverLoad} ip={ip} />
                        </div>
                    </ChartCard.Row>
                    {serverLoad.status !== 'collecting' && (
                        <ChartCard.Row>
                            <CurrentLoad value={serverLoad.status === 'ready' ? serverLoad.currentLoad : null} />
                        </ChartCard.Row>
                    )}
                </ChartCard>
            </div>
            {renderModal && <ServerLoadModal {...modalProps} {...props} />}
        </>
    );
};
