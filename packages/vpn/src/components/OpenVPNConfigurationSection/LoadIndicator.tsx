import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { ProgressRing, type ProgressRingTone } from '@proton/charts/ProgressRing';

/**
 * 1-75% load is GREEN color #5db039
 * 76-90% load is YELLOW color #eac819
 * 91-100% load is RED color #ec5858
 */
const getLoadTone = (load: number): ProgressRingTone => {
    if (load > 90) {
        return 'danger';
    }

    if (load > 75) {
        return 'warning';
    }

    return 'success';
};

interface Props {
    server: { Load?: number };
}

const LoadIndicator = ({ server: { Load = 0 } }: Props) => {
    return (
        <span className="min-w-custom hidden md:inline" style={{ '--min-w-custom': '5em' }}>
            <Tooltip title={c('Info').t`Server load`}>
                <div className="flex inline-flex *:self-center">
                    <ProgressRing progress={Load} size={22} tone={getLoadTone(Load)}>
                        <rect x="17" y="14" width="1.55" height="9.1" className="progress-ring-label" />
                        <rect x="17" y="11" width="1.55" height="1.53" className="progress-ring-label" />
                    </ProgressRing>
                    <div className="ml-2">{Load}%</div>
                </div>
            </Tooltip>
        </span>
    );
};

export default LoadIndicator;
