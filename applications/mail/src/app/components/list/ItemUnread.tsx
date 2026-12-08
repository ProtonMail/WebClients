import { memo } from 'react';

import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { IcCircleFilled } from '@proton/icons/icons/IcCircleFilled';
import clsx from '@proton/utils/clsx';

import { isUnread } from '../../helpers/elements';
import type { Element } from '../../models/element';

interface Props {
    element: Element | undefined;
    labelID: string;
    className?: string;
    isSelected?: boolean;
}

const ItemUnread = ({ element, labelID, className, isSelected }: Props) => {
    const unread = isUnread(element, labelID);

    if (!unread) {
        return null;
    }

    return (
        <Tooltip title={c('Alt').t`Unread email`}>
            <span className={clsx('flex items-center shrink-0 z-1', className)}>
                <IcCircleFilled
                    size={3}
                    className={!isSelected ? 'color-primary' : undefined}
                    alt={c('Alt').t`Unread email`}
                />
            </span>
        </Tooltip>
    );
};

export default memo(ItemUnread);
