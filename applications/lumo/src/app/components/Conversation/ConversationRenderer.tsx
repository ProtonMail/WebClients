import { Suspense, useEffect, useState } from 'react';
import type { ComponentProps } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';

import { onNativeAbortPrompt } from '../../remote/nativeComposerBridgeHelpers';
import ChatContainerItem from '../ChatContainerItem';
import { useNativeComposerLumoStateApi } from '../Composer/hooks/useNativeComposerLumoStateApi';
import { useNativeComposerHostVisibilityApi } from '../Composer/hooks/useNativeComposerVisibilityApi';
import type ConversationComponent from './ConversationComponent';
import { getConversationRenderer } from './loadConversationComponent';

interface ConversationFallbackProps {
    submittedText?: string;
    onAbort?: () => void;
    onRetry?: () => void;
}

const ConversationFallback = ({ submittedText, onAbort, onRetry }: ConversationFallbackProps) => {
    useNativeComposerLumoStateApi(Boolean(onAbort));
    useNativeComposerHostVisibilityApi({ hideComposer: !onAbort });

    useEffect(() => {
        if (onAbort) {
            return onNativeAbortPrompt(onAbort);
        }
    }, [onAbort]);

    return (
        <>
            {submittedText && (
                <ChatContainerItem className="justify-end px-8 pt-6">
                    <p
                        dir="auto"
                        className="user-msg-container max-w-full m-0 p-4 radius-16 lumo-body-medium text-break text-pre-wrap lumo-color-glyph lumo-bg-control-fill-mid"
                    >
                        {submittedText}
                    </p>
                </ChatContainerItem>
            )}
            {(onAbort || onRetry) && (
                <ChatContainerItem className="items-center justify-center gap-3 flex-wrap px-8 pt-6">
                    {onRetry && (
                        <>
                            <p role="alert" className="m-0 lumo-body-medium lumo-color-glyph">
                                {c('collider_2025:Error').t`Could not load this conversation.`}
                            </p>
                            <Button onClick={onRetry}>{c('collider_2025:Action').t`Try again`}</Button>
                            <Button onClick={() => window.location.reload()}>{c('Action').t`Refresh the page`}</Button>
                        </>
                    )}
                    {onAbort && <Button onClick={onAbort}>{c('collider_2025: Action').t`Stop generating`}</Button>}
                </ChatContainerItem>
            )}
        </>
    );
};

interface ConversationRendererProps extends ComponentProps<typeof ConversationComponent> {
    submittedText?: string;
    onAbort: () => void;
}

export const ConversationRenderer = ({ submittedText, onAbort, ...props }: ConversationRendererProps) => {
    const [{ Component, attempt }, setRenderer] = useState(() => ({
        Component: getConversationRenderer(),
        attempt: 0,
    }));

    const retry = () => {
        setRenderer((previous) => ({
            Component: getConversationRenderer(),
            attempt: previous.attempt + 1,
        }));
    };
    const stop = props.canStopGeneration ? onAbort : undefined;

    return (
        <ErrorBoundary
            key={attempt}
            component={<ConversationFallback submittedText={submittedText} onAbort={stop} onRetry={retry} />}
        >
            <Suspense fallback={<ConversationFallback submittedText={submittedText} onAbort={stop} />}>
                <Component {...props} />
            </Suspense>
        </ErrorBoundary>
    );
};
