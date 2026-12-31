import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Card } from '@proton/atoms/Card/Card';
import useOnline from '@proton/components/hooks/useOnline';
import { useHandler } from '@proton/hooks/useHandler';
import type { HappinessRating } from '@proton/shared/lib/api/feedback';
import { useFlag } from '@proton/unleash/useFlag';

import {
    getHappinessPromptConfigForMessage,
    trackHappinessPromptParticipation,
} from '../../services/feedback/lastRequestStore';
import type { Message } from '../../types';
import { claimHappinessPrompt } from '../../util/happinessPrompt';
import type { HappinessPromptConfig } from '../../util/happinessPrompt';
import { getNativeAppInfo } from '../../util/userAgent';
import { MessageChainAutoScrollContext } from '../Conversation/messageChain/MessageChainAutoScrollContext';
import { LumoIcon } from '../LumoIcon/LumoIcon';

import './HappinessPrompt.scss';

type HappinessPromptStatus = 'pending' | 'visible' | 'hidden';
export type HappinessPromptSubmissionStatus = 'saving' | 'saved' | 'error';

interface Props {
    message: Message;
    eligible: boolean;
    disabled: boolean;
    onSubmit: (rating: HappinessRating) => Promise<boolean>;
    onRequestDetails: (rating: HappinessRating) => void;
    onShown: (config: HappinessPromptConfig) => void;
    onRatingSelected?: (rating: HappinessRating) => void;
    onAbandon?: () => void;
    onDiscard?: () => void;
    submissionStatus?: HappinessPromptSubmissionStatus;
}

const HappinessPrompt = ({
    message,
    eligible,
    disabled,
    onSubmit,
    onRequestDetails,
    onShown,
    onRatingSelected,
    onAbandon,
    onDiscard,
    submissionStatus,
}: Props) => {
    const enabled = useFlag('LumoHappinessPrompt');
    const online = useOnline();
    const captureShown = useHandler(onShown);
    const scrollToBottomIfFollowing = useContext(MessageChainAutoScrollContext);
    const [status, setStatus] = useState<HappinessPromptStatus>('pending');
    const [rating, setRating] = useState<HappinessRating>();
    const [stage, setStage] = useState<'rating' | 'details' | 'saving' | 'saved' | 'error'>('rating');
    const evaluated = useRef(false);
    const promptRef = useRef<HTMLDivElement>(null);
    const questionId = useId();
    const activeStatus = eligible && enabled && (online || status === 'visible') ? status : 'hidden';
    const statusRef = useRef(activeStatus);
    statusRef.current = status;
    const isVisible = activeStatus === 'visible';
    const isPositiveRating = rating !== undefined && rating >= 4;

    useEffect(() => {
        const prompt = promptRef.current;
        if (!isVisible || stage !== 'rating' || prompt === null || typeof IntersectionObserver === 'undefined') {
            return;
        }
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting && entry.intersectionRatio > 0 && document.visibilityState === 'visible') {
                trackHappinessPromptParticipation(message.conversationId, message.id, 'shown');
                observer.disconnect();
            }
        });
        observer.observe(prompt);
        return () => observer.disconnect();
    }, [isVisible, stage, message.conversationId, message.id]);

    useLayoutEffect(() => {
        if (isVisible) {
            scrollToBottomIfFollowing?.();
        }
    }, [isVisible, rating, stage, scrollToBottomIfFollowing]);

    useEffect(() => {
        let active = true;
        const evaluate = () => {
            if (!active || evaluated.current || !eligible || !online || document.visibilityState === 'hidden') {
                return;
            }
            evaluated.current = true;
            setStatus('pending');
            const config = getHappinessPromptConfigForMessage(message.conversationId, message.id);
            if (config === undefined) {
                setStatus('hidden');
                return;
            }
            void claimHappinessPrompt(
                message.id,
                enabled,
                config,
                Date.now(),
                Math.random,
                () => active && document.visibilityState !== 'hidden'
            ).then(
                (show) => {
                    if (!active) {
                        return;
                    }
                    if (show && document.visibilityState !== 'hidden') {
                        captureShown(config);
                    }
                    setStatus(show && document.visibilityState !== 'hidden' ? 'visible' : 'hidden');
                },
                () => {
                    if (!active) {
                        return;
                    }
                    setStatus('hidden');
                }
            );
        };
        // StrictMode replays mount effects before the answer should consume its single sampling attempt.
        queueMicrotask(evaluate);
        document.addEventListener('visibilitychange', evaluate);
        return () => {
            active = false;
            if (evaluated.current && statusRef.current === 'pending') {
                statusRef.current = 'hidden';
                setStatus('hidden');
            }
            document.removeEventListener('visibilitychange', evaluate);
        };
    }, [eligible, enabled, message.conversationId, message.id, captureShown, online]);

    const abandon = useHandler(() => {
        if (statusRef.current !== 'hidden') {
            const wasVisible = statusRef.current === 'visible';
            statusRef.current = 'hidden';
            setStatus('hidden');
            if (wasVisible) {
                onAbandon?.();
            }
        }
    });
    useEffect(() => {
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                abandon();
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('pagehide', abandon);
        return () => {
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('pagehide', abandon);
            abandon();
        };
    }, [abandon]);
    useEffect(() => {
        if (!eligible || !enabled) {
            abandon();
        }
    }, [eligible, enabled, abandon]);
    useEffect(() => {
        if (submissionStatus !== undefined) {
            setStage(submissionStatus);
        }
    }, [submissionStatus]);

    const submit = async (value: HappinessRating) => {
        setRating(value);
        setStage('saving');
        setStage((await onSubmit(value)) ? 'saved' : 'error');
    };
    const discard = () => {
        onDiscard?.();
        setStatus('hidden');
    };

    if (!isVisible || (stage === 'saved' && !isPositiveRating)) {
        return null;
    }

    const choices: { value: HappinessRating; face: string }[] = [
        { value: 1, face: '😞' },
        { value: 2, face: '🙁' },
        { value: 3, face: '😐' },
        { value: 4, face: '🙂' },
        { value: 5, face: '😍' },
    ];

    return (
        <div
            ref={promptRef}
            className="happiness-prompt relative w-full min-w-0 mt-3 lumo-no-copy no-print"
            data-platform={getNativeAppInfo()?.platform}
        >
            <Card
                background={false}
                padded={false}
                data-state={stage === 'saving' && isPositiveRating ? 'rating' : stage}
                className="happiness-prompt__card relative px-5 py-4 radius-12"
            >
                {stage === 'rating' || (stage === 'saving' && isPositiveRating) ? (
                    <>
                        <p id={questionId} className="happiness-prompt__question m-0">{c('collider_2025: Info')
                            .t`How helpful was this answer?`}</p>
                        <Button
                            icon
                            className="happiness-prompt__dismiss absolute flex items-center justify-center p-0 border-none radius-full"
                            size="small"
                            shape="ghost"
                            disabled={disabled || stage === 'saving'}
                            aria-label={c('collider_2025: Action').t`Dismiss rating`}
                            onClick={discard}
                        >
                            <span className="happiness-prompt__dismiss-icon flex items-center justify-center border lumo-border radius-full lumo-color-glyph-mid lumo-bg-panel">
                                <LumoIcon name="X" size={12} aria-hidden="true" />
                            </span>
                        </Button>
                        <fieldset
                            aria-labelledby={questionId}
                            className="happiness-prompt__choices grid min-w-0 mt-3 mb-0 mx-0 p-0 border-none"
                        >
                            {choices.map((choice) => {
                                const label = c('collider_2025: Label').t`Rate ${choice.value} out of 5`;
                                return (
                                    <Button
                                        key={choice.value}
                                        className="happiness-prompt__choice flex items-center justify-center min-w-0 p-0"
                                        icon
                                        size="small"
                                        shape="outline"
                                        disabled={disabled || stage === 'saving'}
                                        aria-label={label}
                                        title={label}
                                        onClick={() => {
                                            trackHappinessPromptParticipation(
                                                message.conversationId,
                                                message.id,
                                                'answered'
                                            );
                                            setRating(choice.value);
                                            onRatingSelected?.(choice.value);
                                            if (choice.value <= 3) {
                                                setStage('details');
                                                onRequestDetails(choice.value);
                                            } else {
                                                void submit(choice.value);
                                            }
                                        }}
                                    >
                                        <span aria-hidden="true" className="happiness-prompt__emoji">
                                            {choice.face}
                                        </span>
                                    </Button>
                                );
                            })}
                        </fieldset>
                        <div className="happiness-prompt__legend grid items-start gap-x-2 mt-2 lumo-color-glyph-mid">
                            <span>{c('collider_2025: Label').t`Not helpful`}</span>
                            <span className="happiness-prompt__positive text-right">{c('collider_2025: Label')
                                .t`Very helpful`}</span>
                        </div>
                    </>
                ) : (
                    <div role="status" aria-live="polite">
                        {stage === 'saved' && (
                            <p className="happiness-prompt__question m-0">{c('collider_2025: Info')
                                .t`Thanks for rating this answer.`}</p>
                        )}
                        {(stage === 'details' || stage === 'saving') && rating !== undefined && (
                            <p className="happiness-prompt__question m-0">{c('collider_2025: Info')
                                .t`Your rating: ${rating} / 5`}</p>
                        )}
                        {stage === 'error' && rating !== undefined && (
                            <>
                                <p className="happiness-prompt__question m-0">{c('collider_2025: Info')
                                    .t`${rating} / 5 · We couldn’t confirm your rating.`}</p>
                                <div className="flex flex-wrap gap-2 mt-4">
                                    <Button
                                        className="happiness-prompt__action"
                                        color="norm"
                                        disabled={disabled}
                                        onClick={() => {
                                            void submit(rating);
                                        }}
                                    >{c('collider_2025: Action').t`Retry`}</Button>
                                    <Button
                                        className="happiness-prompt__action"
                                        shape="outline"
                                        disabled={disabled}
                                        onClick={discard}
                                    >{c('collider_2025: Action').t`Dismiss`}</Button>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </Card>
        </div>
    );
};

export default HappinessPrompt;
