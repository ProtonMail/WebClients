import { useEffect } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcArrowRotateRight } from '@proton/icons/icons/IcArrowRotateRight';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { reloadWindow } from '@proton/shared/lib/helpers/location';
import { wait } from '@proton/shared/lib/helpers/promise';
import clsx from '@proton/utils/clsx';

import useDocumentTitle from '../../hooks/useDocumentTitle';
import GenericError from '../error/GenericError';

interface Props {
    errorMessage?: string;
}

const PROBE_TIMEOUT_MS = 10_000;
const PROBE_RETRY_DELAY_MS = 2_000;

// The "online" event fires as soon as a network interface is up, this can also happen while a VPN is still reconnecting.
// On INDA, a reload at this point fails and opens the app's own network error page.
const reloadWhenServerResponds = async (signal: AbortSignal) => {
    while (!signal.aborted) {
        // A stuck request may keep its connection, which the reload may need, so we cancel it on timeout.
        const timeoutController = new AbortController();
        void wait(PROBE_TIMEOUT_MS).then(() => timeoutController.abort());

        // Any response counts, including an error status or a redirect: the reload can then load a page.
        const hasResponded = await fetch(window.location.href, {
            method: 'HEAD',
            cache: 'no-store',
            redirect: 'manual',
            signal: AbortSignal.any([signal, timeoutController.signal]),
        }).then(
            () => true,
            () => false
        );

        if (signal.aborted) {
            return;
        }

        if (hasResponded) {
            reloadWindow();
            return;
        }

        await wait(PROBE_RETRY_DELAY_MS);
    }
};

const StandardLoadErrorPage = ({ errorMessage }: Props) => {
    useDocumentTitle(c('Error message').t`Something went wrong`);

    useEffect(() => {
        const wasOffline = !navigator.onLine;
        let abortController = new AbortController();

        const handleOnline = () => {
            // If the user was offline and comes back online, automatically refresh the page to retry the operation.
            // This is intended to handle the case where one of the dependencies fails to load due to a connection issue.
            if (wasOffline && navigator.onLine) {
                if (!isElectronMail) {
                    reloadWindow();
                    return;
                }

                abortController.abort();
                abortController = new AbortController();
                void reloadWhenServerResponds(abortController.signal);
            }
        };

        window.addEventListener('online', handleOnline);
        return () => {
            window.removeEventListener('online', handleOnline);
            abortController.abort();
        };
    }, []);

    return (
        <div className={clsx('h-full flex items-center pb-4 overflow-auto', isElectronMail && 'bg-norm')}>
            <GenericError isNetworkError>
                <div
                    className="text-weak text-sm text-center max-w-custom"
                    style={{ '--max-w-custom': '16.875rem' }}
                >{c('Error message')
                    .t`We couldn't load this page. Please refresh the page or check your internet connection.`}</div>
                {errorMessage && (
                    <div className="text-weak text-sm mt-4">{c('Error message').t`Error: ${errorMessage}`}</div>
                )}
                <div className="mt-8">
                    <Button onClick={() => window.location.reload()}>
                        <IcArrowRotateRight />
                        <span className="ml-4">{c('Action').t`Refresh the page`}</span>
                    </Button>
                </div>
            </GenericError>
        </div>
    );
};

export default StandardLoadErrorPage;
