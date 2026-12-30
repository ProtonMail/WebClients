import { forwardRef } from 'react';

import { Spotlight } from '@proton/atoms/Spotlight/Spotlight';

import { useProtonMeetSpotlight } from '../../hooks/useProtonMeetSpotlight';

interface ProtonMeetSpotlightWrapperProps {
    children: React.ReactNode;
}

export const ProtonMeetSpotlightWrapper = forwardRef<HTMLDivElement, ProtonMeetSpotlightWrapperProps>(
    function ProtonMeetSpotlightWrapper({ children }, ref) {
        const { shouldShowSpotlight, onDisplayed, onClose, spotlightContent } = useProtonMeetSpotlight();

        return (
            <Spotlight
                content={spotlightContent}
                className="ml-2"
                show={shouldShowSpotlight}
                onDisplayed={onDisplayed}
                originalPlacement="left"
                onClose={onClose}
            >
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Dismiss when the nested button fires a click, including keyboard activation. */}
                <div ref={ref} onClick={onClose}>
                    {children}
                </div>
            </Spotlight>
        );
    }
);
