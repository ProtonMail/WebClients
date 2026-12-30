import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { Spotlight } from '@proton/atoms/Spotlight/Spotlight';
import { useHandler } from '@proton/hooks/useHandler';
import { isAppInView } from '@proton/shared/lib/drawer/helpers';
import { DRAWER_NATIVE_APPS } from '@proton/shared/lib/drawer/interfaces';

import useDrawer from '../../../../hooks/drawer/useDrawer';
import useActiveBreakpoint from '../../../../hooks/useActiveBreakpoint';

interface Props {
    show: boolean;
    onClose: () => void;
    /**
     * Called once the bubble is on screen, so the app can record that it has shown
     */
    onDisplayed?: () => void;
    /**
     * Called when the person opens Security center from the bubble: its link, or the button it points at
     */
    onSecurityCenterOpened?: () => void;
    children: ReactNode;
}

/**
 * Shown by the app after a moment it chooses (Mail: after the inbox cleanup), so `show` is passed straight to
 * `Spotlight` instead of going through `useSpotlightShow`: that hook only lets the first spotlight of the page
 * load appear, and this one must appear even if another spotlight already did.
 */
const SecurityCenterAliasSpotlight = ({ show, onClose, onDisplayed, onSecurityCenterOpened, children }: Props) => {
    const anchorRef = useRef<HTMLDivElement>(null);
    const { toggleDrawerApp, appInView } = useDrawer();
    const { viewportWidth } = useActiveBreakpoint();
    // The bubble isn't drawn on small screens, so a click there doesn't come from it
    const isDisplayed = show && !viewportWidth['<=small'];

    // Stable, so the effect below only reruns when `show` changes (the app passes a new `onClose` on every render)
    const closeOnUnmount = useHandler(onClose);

    useEffect(() => {
        if (!show) {
            return;
        }
        // Clears the request if the button unmounts while the spotlight shows (e.g. the side panel is hidden).
        // It also runs when `show` turns false after a normal close, which just clears it again.
        return () => {
            closeOnUnmount();
        };
    }, [show]);

    const handleCreateAlias = () => {
        // toggleDrawerApp would close Security center if it's already open
        if (!isAppInView(DRAWER_NATIVE_APPS.SECURITY_CENTER, appInView)) {
            toggleDrawerApp({ app: DRAWER_NATIVE_APPS.SECURITY_CENTER })();
        }
        onSecurityCenterOpened?.();
        onClose();
    };

    // Clicking the Security center button it points at also dismisses the bubble
    const handleSecurityCenterButtonClick = () => {
        if (show) {
            // appInView is from before the button's toggle, so this is only false when the click opens Security center
            if (isDisplayed && !isAppInView(DRAWER_NATIVE_APPS.SECURITY_CENTER, appInView)) {
                onSecurityCenterOpened?.();
            }
            onClose();
        }
    };

    return (
        <Spotlight
            originalPlacement="left"
            show={isDisplayed}
            onDisplayed={onDisplayed}
            onClose={() => onClose()}
            anchorRef={anchorRef}
            type="new"
            content={
                <>
                    <p className="m-0 text-bold">{c('Spotlight').t`Keep your inbox this tidy`}</p>
                    <p className="m-0">{c('Spotlight')
                        .t`Subscribe to newsletters with an alias instead of your real address. If the emails pile up, turn the alias off.`}</p>
                    <p className="m-0 mt-1">
                        <InlineLinkButton onClick={handleCreateAlias}>{c('Action')
                            .t`Create an alias`}</InlineLinkButton>
                    </p>
                </>
            }
        >
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
            <div ref={anchorRef} onClick={handleSecurityCenterButtonClick}>
                {children}
            </div>
        </Spotlight>
    );
};

export default SecurityCenterAliasSpotlight;
