import { memo } from 'react';

import clsx from '@proton/utils/clsx';

import { Tooltip } from '../Tooltip/Tooltip';

import './ProtonBadge.scss';

interface Props {
    text: string;
    tooltipText: string;
    className?: string;
    selected?: boolean;
}

const ProtonBadgeComponent = ({ text, tooltipText, className, selected = false }: Props) => {
    return (
        <Tooltip title={tooltipText}>
            <span
                className={clsx(
                    'label-proton-badge inline-flex rounded-sm bg-weak shrink-0 text-ellipsis text-semibold text-sm ml-2 mr-1',
                    selected && 'label-proton-badge--selected',
                    className
                )}
                data-testid="proton-badge"
            >
                <span className="label-proton-badge-text m-auto">{text}</span>
            </span>
        </Tooltip>
    );
};

export const ProtonBadge = memo(ProtonBadgeComponent);
ProtonBadge.displayName = 'ProtonBadge';
