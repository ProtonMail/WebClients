import { useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { useAppState } from '../../components/Core/AppStateProvider';
import type { AuthRouteState } from '../../components/Navigation/routing';
import type { Maybe, MaybeNull } from '../../types/utils';
import { isMainFrame } from '../../utils/dom/is-main-frame';
import { useStatefulRef } from '../useStatefulRef';
import { useVisibleEffect } from '../useVisibleEffect';

type Props = {
    loading: boolean;
    onUnlock: () => Promise<void>;
    /** Set when the last attempt failed or was declined without `onUnlock` throwing */
    error?: boolean;
};

/** Triggers unlock automatically for biometrics related unlocks
 * Consider visibility and if lock has been user initiated */
export const useAutoUnlock = ({ loading, onUnlock, error = false }: Props) => {
    const history = useHistory<MaybeNull<AuthRouteState>>();
    const { unlockDeclined = false } = useAppState();
    const [isError, setIsError] = useState(false);
    const focusRetry = useRef<Maybe<() => void>>(undefined);

    const cancelFocusRetry = () => {
        if (focusRetry.current) window.removeEventListener('focus', focusRetry.current);
        focusRetry.current = undefined;
    };

    const autoUnlock = useStatefulRef((visible: boolean): void => {
        cancelFocusRetry();

        /** if unlock errored, stop triggering automatically. `unlockDeclined` carries
         * a dismissed prompt across popup re-opens: the popup closes when the OS
         * prompt takes focus, losing `isError`. */
        if (isError || error || unlockDeclined) return;

        /** Set by the Lock button, and by any lock of an open app on web and desktop */
        const { skipAutoUnlock = false } = history?.location.state ?? {};

        /** If page is hidden away - remove the `skipAutoUnlock` flag
         * to force biometrics prompt when re-opening the app */
        if (!visible && skipAutoUnlock) history.replace({ ...history.location, state: null });

        /** Allow auto unlock in extension dropdown (in a frame) unfocused */
        const focusOrFrame = document.hasFocus() || !isMainFrame();

        if (!visible || loading || skipAutoUnlock) return;

        /** Firefox may render the popup before focusing it: the focus event
         * does not change visibility, so retry once focus is acquired */
        if (!focusOrFrame) {
            focusRetry.current = () => autoUnlock.current(true);
            return window.addEventListener('focus', focusRetry.current, { once: true });
        }

        onUnlock().catch(() => setIsError(true));
    });

    useVisibleEffect((visible) => autoUnlock.current(visible), [loading, isError]);
    useEffect(() => cancelFocusRetry, []);
};
