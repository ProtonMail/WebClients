import { type FC, useEffect } from 'react';
import { useSelector } from 'react-redux';

import { useAuthService } from 'proton-pass-web/app/Auth/AuthServiceProvider';
import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { useAppState } from '@proton/pass/components/Core/AppStateProvider';
import { useAuthStore } from '@proton/pass/components/Core/AuthStoreProvider';
import { useOnline } from '@proton/pass/components/Core/ConnectivityProvider';
import { BottomBar } from '@proton/pass/components/Layout/Bar/BottomBar';
import { useStatefulRef } from '@proton/pass/hooks/useStatefulRef';
import { type LockCreateDTO, LockMode } from '@proton/pass/lib/auth/lock/types';
import { clientBooted } from '@proton/pass/lib/client';
import { lockCreateRequest } from '@proton/pass/store/actions/requests';
import { selectRequestInFlightData } from '@proton/pass/store/request/selectors';
import { asyncLock } from '@proton/pass/utils/fp/promises';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';

import { useServiceWorkerState } from './ServiceWorker/client/ServiceWorkerProvider';
import { PrivateApp } from './Views/PrivateApp';
import { PublicRouter } from './Views/PublicRouter';

export const AppGuard: FC = () => {
    const state = useAppState();
    const authStore = useAuthStore();
    const auth = useAuthService();

    const online = useOnline();
    const updateAvailable = useServiceWorkerState()?.updateAvailable ?? false;

    const lockInFlightRef = useStatefulRef(
        useSelector(selectRequestInFlightData<{ lock: LockCreateDTO }>(lockCreateRequest()))
    );

    /** Auto lock when the desktop app hide the window.
     * On Web, ctxBridge will be undefined and the rest will be ignored */
    useEffect(
        () =>
            window.ctxBridge?.onWindowHide(async () => {
                const mode = authStore?.getLockMode();
                if (!mode) return;
                const currentlyNoLock = mode === LockMode.NONE;
                const inFlightNoLock = lockInFlightRef.current?.lock.mode === LockMode.NONE;
                // Trigger lock now except if there's no lock or if the lock is being removed
                if (!currentlyNoLock && !inFlightNoLock) await auth.lock(mode, { soft: true });
            }),
        []
    );

    /** Asked by the desktop SSH agent before it uses a key: a minimized
     * window does not lock by itself once the lock time has run out */
    useEffect(
        () =>
            window.ctxBridge?.onCheckAutoLock(
                asyncLock(async () => {
                    if (clientBooted(AppStateManager.getState().status)) await auth.checkAutoLock();
                })
            ),
        []
    );

    return (
        <>
            {state.booted ? <PrivateApp /> : <PublicRouter />}
            {online && updateAvailable && (
                <BottomBar
                    className="bg-danger absolute bottom-0"
                    text={
                        <span className="text-center">
                            {c('Info')
                                .t`A new version of ${PASS_APP_NAME} is available. Update it to enjoy the latest features and bug fixes.`}
                            <InlineLinkButton className="text-semibold px-1" onClick={() => window.location.reload()}>
                                {c('Action').t`Reload`}
                            </InlineLinkButton>
                        </span>
                    }
                />
            )}
        </>
    );
};
