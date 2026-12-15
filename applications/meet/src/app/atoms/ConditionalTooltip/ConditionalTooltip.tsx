import type { ReactNode } from 'react';

import type { PopperPlacement } from '@proton/atoms/Popper/interface';
import { Tooltip, type Props as TooltipProps } from '@proton/atoms/Tooltip/Tooltip';

import { usePictureInPictureDocument } from '../../contexts/PictureInPictureDocumentContext';

type Props = {
    children: React.ReactElement<{ disabled?: boolean }>;
    title?: ReactNode;
    placement?: PopperPlacement;
    tooltipClassName?: string;
} & Omit<TooltipProps, 'title' | 'originalPlacement'>;

export const ConditionalTooltip = ({
    children,
    title,
    openDelay = 200,
    closeDelay = 200,
    placement = 'bottom',
    ...props
}: Props) => {
    const pictureInPictureDocument = usePictureInPictureDocument();

    if (!title) {
        return children;
    }

    // Allow tooltip to work on disabled children
    const wrappedChild =
        children?.props?.disabled === true ? <span className="inline-block">{children}</span> : children;

    return (
        <Tooltip
            title={title}
            openDelay={openDelay}
            closeDelay={closeDelay}
            originalPlacement={placement}
            ownerDocument={pictureInPictureDocument}
            {...props}
        >
            {wrappedChild}
        </Tooltip>
    );
};
