import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import lumoAlert from '@proton/styles/assets/img/lumo/lumo-cat-alert.svg';

import { useIsTouchDevice } from '../../hooks/useIsTouchDevice';
import { useLumoDispatch } from '../../redux/hooks';
import type { ConversationError } from '../../redux/slices/meta/errors';
import { dismissConversationError } from '../../redux/slices/meta/errors';
import { LUMO_API_ERRORS } from '../../types';
import { LumoIcon } from '../LumoIcon/LumoIcon';

import './ErrorCard.scss';

const ErrorCard = ({
    error,
    index,
    onRetry,
}: {
    error: ConversationError;
    index: number;
    onRetry: (error: ConversationError) => void;
}) => {
    const dispatch = useLumoDispatch();
    const isTouchDevice = useIsTouchDevice();
    const handleDismiss = () => {
        dispatch(
            dismissConversationError({
                conversationId: error.conversationId,
                index,
            })
        );
    };

    const handleRetry = () => {
        onRetry(error);
        handleDismiss();
    };

    const isRetriable = [
        LUMO_API_ERRORS.GENERATION_ERROR,
        LUMO_API_ERRORS.HIGH_DEMAND,
        LUMO_API_ERRORS.RATE_LIMIT,
        LUMO_API_ERRORS.GENERATION_REJECTED,
        LUMO_API_ERRORS.STREAM_DISCONNECTED,
    ].includes(error.errorType);

    return (
        <div className="error-card group-hover-opacity-container lumo-error-card relative w-full radius-16">
            <div className="lumo-error-card__layout grid gap-2 p-3">
                <img className="lumo-error-card__art" src={lumoAlert} alt="" />
                <div className="flex flex-column flex-nowrap gap-1 min-w-0 text-break">
                    <p className="error-card-title m-0 lumo-title-small">{error.errorTitle}</p>
                    <p className="error-card-message m-0">{error.errorMessage}</p>
                </div>
                {isRetriable && (
                    <Button
                        shape="ghost"
                        size="small"
                        className="error-card-action error-card-button lumo-error-card__retry max-w-full text-break"
                        onClick={handleRetry}
                    >
                        {c('collider_2025: Button').t`Retry`}
                    </Button>
                )}
                <Button
                    icon
                    shape="ghost"
                    className={clsx(
                        'error-card-action error-card-dismiss-button absolute top-0 right-0 shrink-0 self-start lumo-border radius-full',
                        !isTouchDevice && 'group-hover:opacity-100'
                    )}
                    onClick={handleDismiss}
                >
                    <LumoIcon name="X" width={12} height={12} />
                </Button>
            </div>
        </div>
    );
};

export default ErrorCard;
