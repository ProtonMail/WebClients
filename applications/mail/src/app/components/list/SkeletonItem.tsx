import { memo, useLayoutEffect, useRef } from 'react';

import { syncSkeletonPulse } from '../../helpers/skeletonPulse';
import type { Element } from '../../models/element';
import MailboxSkeletonItem from './MailboxSkeletonItem';

interface Props {
    isCompactView: boolean;
    loading: boolean;
    columnLayout: boolean;
    element: Element;
    index: number;
}

const SkeletonItem = ({ isCompactView, loading, element, columnLayout, index }: Props) => {
    const ref = useRef<HTMLDivElement>(null);

    // Continues the pulse of the loader it replaces
    useLayoutEffect(() => {
        syncSkeletonPulse(ref.current);
    }, [loading, columnLayout]);

    return (
        <MailboxSkeletonItem
            ref={ref}
            layout={columnLayout ? 'column' : 'row'}
            compact={isCompactView}
            index={index}
            className={loading ? 'item-is-loading' : 'visibility-hidden'}
            data-element-id={element.ID}
            data-shortcut-target="item-container"
            data-testid={`message-item:${element.Subject}`}
            data-testorder={element.Order}
        />
    );
};

export default memo(SkeletonItem);
