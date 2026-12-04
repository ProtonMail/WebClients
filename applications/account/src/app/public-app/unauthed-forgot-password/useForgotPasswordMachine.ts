import { useLayoutEffect, useRef, useState } from 'react';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import type { ProductParam } from '@proton/shared/lib/apps/product';

import type { OnLoginCallback } from '../authSession';
import { useGetAccountKTActivation } from '../hooks/useGetAccountKTActivation';
import { useResetPasswordTelemetry } from '../reset/resetPasswordTelemetry';
import { UnauthedForgotPasswordStateMachine } from './state-machine/UnauthedForgotPasswordStateMachine';
import { type ForgotPasswordServices, createForgotPasswordActors } from './state-machine/forgotPasswordActors';

interface Options {
    onPreSubmit: () => Promise<void>;
    onStartAuth: () => Promise<void>;
    onSessionExpired: (listener: () => void) => () => void;
    onLogin: OnLoginCallback;
    productParam: ProductParam;
    setupVPN: boolean;
    /** With a username, the sign-in form starts with it. */
    redirectToSignIn: (username?: string) => void;
    ephemeral: boolean;
}

/**
 * The forgot-password machine with its requests built from the app's services (API, callbacks, telemetry). It's
 * built once, and an invoked request keeps the implementation it was started with, so the props are read through a
 * ref.
 */
export const useForgotPasswordMachine = (options: Options) => {
    const api = useSilentApi();
    const getKtActivation = useGetAccountKTActivation();
    const telemetry = useResetPasswordTelemetry();
    const latest = { ...options, telemetry };
    const latestRef = useRef(latest);
    // Updated once the render commits, before any effect or event handler can reach the actors
    useLayoutEffect(() => {
        latestRef.current = latest;
    });

    const [machine] = useState(() => {
        const services: ForgotPasswordServices = {
            api,
            prepareAttempt: async () => {
                await latestRef.current.onPreSubmit();
                await latestRef.current.onStartAuth();
            },
            onSessionExpired: (listener) => latestRef.current.onSessionExpired(listener),
            // "Keep me signed in" is always on for the session the reset signs in with
            getPersistent: () => true,
            getKtActivation,
            get productParam() {
                return latestRef.current.productParam;
            },
            get setupVPN() {
                return latestRef.current.setupVPN;
            },
            get ephemeral() {
                return latestRef.current.ephemeral;
            },
            onLogin: (session) => latestRef.current.onLogin(session),
            get telemetry() {
                return latestRef.current.telemetry;
            },
        };

        return UnauthedForgotPasswordStateMachine.provide({
            actors: createForgotPasswordActors(services),
            actions: {
                // However the user leaves, the sign-in form starts with the username they gave, if any
                redirectToSignIn: ({ context }) => latestRef.current.redirectToSignIn(context.username),
            },
        });
    });

    return machine;
};
