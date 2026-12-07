import type { ReactNode, RefObject } from 'react';
import { useEffect, useState } from 'react';

import Spotlight from '@proton/components/components/spotlight/Spotlight';
import { useVisibilityTracker } from '@proton/components/components/visibility/useVisibilityTracker';
import { IcCrossBig } from '@proton/icons/icons/IcCrossBig';

import SaveToDriveSpotlightContent from './SaveToDriveSpotlightContent';
import { useSaveToDriveSpotlight } from './useSaveToDriveSpotlight';

interface Props {
    children: ReactNode;
    /** The attachment item, which must be in view for the spotlight to show */
    containerRef: RefObject<HTMLElement | null>;
    /** The Save to Drive button the spotlight points at */
    anchorRef: RefObject<HTMLElement | null>;
    isBodyReady: boolean;
    isDismissed: boolean;
    /** Lets the attachment keep its buttons revealed while the spotlight shows */
    onShownChange: (isShown: boolean) => void;
}

const SaveToDriveSpotlight = ({
    children,
    containerRef,
    anchorRef,
    isBodyReady,
    isDismissed,
    onShownChange,
}: Props) => {
    const [isInView, setIsInView] = useState(false);

    useVisibilityTracker(containerRef, {
        threshold: 'any',
        once: false,
        onEnter: () => {
            setIsInView(true);
        },
        onExit: () => {
            setIsInView(false);
        },
    });

    const { shouldShowSpotlight, onDisplayed, onClose } = useSaveToDriveSpotlight({
        isInView,
        isBodyReady,
        isDismissed,
    });

    useEffect(() => {
        onShownChange(shouldShowSpotlight);
    }, [shouldShowSpotlight, onShownChange]);

    return (
        <Spotlight
            originalPlacement="top"
            availablePlacements={['top', 'bottom']}
            closeIcon={<IcCrossBig />}
            className="border-none spotlight--with-illustration"
            borderRadius="xl"
            content={<SaveToDriveSpotlightContent />}
            show={shouldShowSpotlight}
            onDisplayed={onDisplayed}
            onClose={onClose}
            anchorRef={anchorRef}
        >
            <span className="message-attachmentSecondaryAction-buttons flex flex-nowrap">{children}</span>
        </Spotlight>
    );
};

export default SaveToDriveSpotlight;
