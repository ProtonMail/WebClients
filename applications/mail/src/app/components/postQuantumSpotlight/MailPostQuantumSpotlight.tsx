import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useWelcomeFlags } from '@proton/account/welcomeFlags';
import { Button } from '@proton/atoms/Button/Button';
import { Portal } from '@proton/atoms/Portal/Portal';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import useSpotlightShow from '@proton/components/components/spotlight/useSpotlightShow';
import useDrawer from '@proton/components/hooks/drawer/useDrawer';
import useSpotlightOnFeature from '@proton/components/hooks/useSpotlightOnFeature';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { IcCross } from '@proton/icons/icons/IcCross';
import { selectComposersCount } from '@proton/mail-composer/store/composers/composerSelectors';
import { usePostQuantumOptInAvailability } from '@proton/settings/containers/keys/PostQuantumKeysOptInSection/usePostQuantumOptInAvailability';
import { APPS, SECOND } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { useMailDispatch, useMailSelector } from '../../store/hooks';
import { layoutActions } from '../../store/layout/layoutSlice';
import {
    trackPostQuantumSpotlightDismissed,
    trackPostQuantumSpotlightEnableClicked,
    trackPostQuantumSpotlightShown,
} from '../../telemetry/postQuantumSpotlightEvents';

import '@proton/atoms/Spotlight/Spotlight.scss';

import './MailPostQuantumSpotlight.scss';

// Same as CategoriesImproveSpotlight: lets the mailbox settle before it appears
const DISPLAY_DELAY = 3 * SECOND;

/**
 * Whether to show the spotlight, once the user can opt in. It comes back on each visit until it's dismissed (Close or
 * Enable, which opens the opt-in in Settings).
 * It waits while a new message or a drawer app uses the bottom right of the screen, and while it shows, the Lumo cat
 * steps aside as it does for a new message (`bottomRightSpotlightShown` in the layout store).
 * Telemetry: shown (once per page visit), Enable clicked and dismissed.
 */
const usePostQuantumSpotlight = () => {
    const hasComposers = useMailSelector(selectComposersCount) > 0;
    const { appInView, showDrawerSidebar } = useDrawer();
    const isCornerBusy = hasComposers || !!appInView;

    const optInAvailability = usePostQuantumOptInAvailability();
    const canShow = !optInAvailability.loading && optInAvailability.canOptIn;

    const featureSpotlight = useSpotlightOnFeature(FeatureCode.PostQuantumOptInSpotlight, canShow && !isCornerBusy);
    // One spotlight at a time, not on small screens, and not over an open modal or dropdown
    const show = useSpotlightShow(featureSpotlight.show, DISPLAY_DELAY);
    const goToSettings = useSettingsLink();

    const dispatch = useMailDispatch();
    useEffect(() => {
        dispatch(layoutActions.setBottomRightSpotlightShown(show));
        return () => {
            dispatch(layoutActions.setBottomRightSpotlightShown(false));
        };
    }, [show, dispatch]);

    const hasTrackedShownRef = useRef(false);
    useEffect(() => {
        if (show && !hasTrackedShownRef.current) {
            hasTrackedShownRef.current = true;
            trackPostQuantumSpotlightShown();
        }
    }, [show]);

    const closeForGood = () => {
        featureSpotlight.onClose();
        // `onDisplayed` stores the dismissal, so the spotlight doesn't come back
        featureSpotlight.onDisplayed();
    };

    return {
        show,
        hasDrawerSidebar: !!showDrawerSidebar,
        onClose: () => {
            trackPostQuantumSpotlightDismissed();
            closeForGood();
        },
        onEnable: () => {
            trackPostQuantumSpotlightEnableClicked();
            closeForGood();
            goToSettings('/encryption-keys?action=enable-post-quantum-protection#pqc-optin', APPS.PROTONMAIL, true);
        },
    };
};

/**
 * A card at the bottom right of the screen, leading eligible users to turn on post-quantum protection.
 * It looks like Mail's other spotlights, but sits on the screen rather than pointing at an element, so it uses the
 * spotlight styles directly instead of Spotlight, which always anchors to an element and draws an arrow.
 */
const EligiblePostQuantumSpotlight = () => {
    const { show, hasDrawerSidebar, onClose, onEnable } = usePostQuantumSpotlight();

    const title = c('Title').t`Encryption built for tomorrow`;
    // translator: button that starts turning on post-quantum protection, shown under the title "Encryption built for tomorrow"
    const enableText = c('Action').t`Enable`;
    const closeText = c('Action').t`Close`;

    if (!show) {
        return null;
    }

    return (
        <Portal>
            <aside
                className={clsx(
                    'spotlight spotlight--no-arrow rounded-xl post-quantum-spotlight',
                    hasDrawerSidebar && 'post-quantum-spotlight--drawer-sidebar'
                )}
                aria-label={title}
            >
                {/* Same padding as Mail's other text-only spotlights (CategoriesImproveSpotlight, BookmarkNudge) */}
                <div className="spotlight-inner rounded-xl p-6">
                    <h2 className="mb-1 text-rg text-bold">{title}</h2>
                    <p className="m-0 text-rg color-weak">
                        {c('Info')
                            .t`Protect your emails against future quantum computers by turning on post-quantum encryption.`}
                    </p>
                    <div className="flex justify-end mt-4">
                        <Button onClick={onEnable} color="norm">
                            {enableText}
                        </Button>
                    </div>
                </div>
                <Button icon shape="ghost" size="small" className="spotlight-close" title={closeText} onClick={onClose}>
                    <IcCross />
                    <span className="sr-only">{closeText}</span>
                </Button>
            </aside>
        </Portal>
    );
};

const MailPostQuantumSpotlight = () => {
    const isSpotlightFlagEnabled = useFlag('CryptoPostQuantumOptInSpotlight');
    const { welcomeFlags } = useWelcomeFlags();
    const { feature: storedSpotlightShowState, loading: loadingStoredSpotlightShowState } = useFeature<boolean>(
        FeatureCode.PostQuantumOptInSpotlight
    );

    // Only mounts the spotlight for users who may see it, so the opt-in availability requests aren't sent for anyone else
    if (
        !isSpotlightFlagEnabled ||
        !welcomeFlags.isDone ||
        loadingStoredSpotlightShowState ||
        !storedSpotlightShowState?.Value
    ) {
        return null;
    }

    return <EligiblePostQuantumSpotlight />;
};

export default MailPostQuantumSpotlight;
