import { Suspense, lazy } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import googleLogo from '@proton/styles/assets/img/import/providers/google.svg';

import { useBYOEConnectFlow } from '../../byoe/useBYOEConnectFlow';
import type { EASY_SWITCH_SOURCES } from '../../interface';

const ConnectGmailFlow = lazy(() => import('./ConnectGmailFlow').then((m) => ({ default: m.ConnectGmailFlow })));

interface Props {
    showIcon?: boolean;
    className?: string;
    buttonText?: string;
    onComplete?: () => Promise<void>;
    onBYOEFlowStart?: () => void;
    onClick?: () => void;
    source: EASY_SWITCH_SOURCES;
}

const ConnectGmailButton = ({
    showIcon,
    className,
    buttonText = c('Action').t`Set up auto-forwarding from Gmail`,
    onComplete,
    onBYOEFlowStart,
    onClick,
    source,
}: Props) => {
    const { createNotification } = useNotifications();
    const { disabled, hasAccessToBYOE, request, handleAddForwarding, clearRequest } = useBYOEConnectFlow({
        onBYOEFlowStart,
        onClick,
    });

    return (
        <>
            <Button
                className={className}
                onClick={handleAddForwarding}
                disabled={disabled}
                data-testid="ProviderButton:googleCardForward"
            >
                {/* Same size as the other provider logos, so the buttons and their placeholders match */}
                {showIcon && <img src={googleLogo} alt="" width={16} height={16} />}
                {buttonText}
            </Button>

            {request && (
                // The flow and its modals are loaded on the first click: a chunk that fails to load must not take
                // the whole page down. React keeps the failed import, so the user has to reload to try again.
                <ErrorBoundary
                    renderFunction={() => null}
                    onError={() => {
                        createNotification({
                            type: 'error',
                            text: c('Error').t`Something went wrong. Reload the page and try again.`,
                        });
                        clearRequest();
                    }}
                >
                    <Suspense fallback={null}>
                        <ConnectGmailFlow
                            source={source}
                            hasAccessToBYOE={hasAccessToBYOE}
                            request={request}
                            onComplete={onComplete}
                            onFinished={clearRequest}
                        />
                    </Suspense>
                </ErrorBoundary>
            )}
        </>
    );
};

export default ConnectGmailButton;
