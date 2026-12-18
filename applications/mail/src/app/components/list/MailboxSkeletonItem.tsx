import type { ComponentPropsWithRef } from 'react';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { IcStar } from '@proton/icons/icons/IcStar';
import clsx from '@proton/utils/clsx';

import './MailboxSkeletonItem.scss';

// The line height of the list's text
const lineHeight = '1.05rem';

interface Props extends ComponentPropsWithRef<'div'> {
    /** One line like ItemRowLayout, or two lines like ItemColumnLayout */
    layout: 'row' | 'column';
    /** The compact density's checkbox (ItemCheckbox) and dividers */
    compact?: boolean;
    index: number;
}

// An item of the message list while it loads. Without hooks or store, so that the static boot screen (AppLoaderPage)
// draws the same items as the list (SkeletonItem)
const MailboxSkeletonItem = ({ layout, compact = false, index, className, ...rest }: Props) => {
    const checkboxSize = compact ? '2rem' : '1.75rem';
    const checkbox = (
        <SkeletonLoader
            width={checkboxSize}
            height={checkboxSize}
            rounded="md"
            className={clsx('shrink-0', compact && 'mailbox-skeleton-item-compact-checkbox my-auto')}
            index={index}
        />
    );

    return (
        <div
            className={clsx(
                'mailbox-skeleton-item flex flex-nowrap gap-3 px-4 shrink-0',
                `mailbox-skeleton-item--${layout}`,
                layout === 'row' && 'items-center',
                (compact || layout === 'row') && 'mailbox-skeleton-item--divider',
                className
            )}
            {...rest}
        >
            {checkbox}
            {layout === 'row' ? (
                <>
                    <IcStar className="mailbox-skeleton-item-star shrink-0" style={{ '--index': index }} />
                    <div className="shrink-0 w-custom" style={{ '--w-custom': '15rem' }}>
                        <SkeletonLoader width="35%" height={lineHeight} index={index} />
                    </div>
                    <SkeletonLoader width="35rem" height={lineHeight} className="min-w-0 mr-3" index={index} />
                    <SkeletonLoader width="5rem" height={lineHeight} className="shrink-0 ml-auto mr-4" index={index} />
                </>
            ) : (
                <div className="flex-1 flex flex-column flex-nowrap">
                    <div className="flex flex-nowrap items-center h-custom" style={{ '--h-custom': '1.25rem' }}>
                        <div className="flex-1 pr-4">
                            <SkeletonLoader width="35%" height={lineHeight} index={index} />
                        </div>
                        <SkeletonLoader width="4.5rem" height="0.9rem" className="shrink-0" index={index} />
                    </div>
                    <div className="flex items-center h-custom" style={{ '--h-custom': '1.25rem' }}>
                        <SkeletonLoader width="100%" height={lineHeight} className="mr-1" index={index} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default MailboxSkeletonItem;
