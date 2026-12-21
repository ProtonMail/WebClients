import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import { isConnectionError, isUsageLimitError } from '../lib/errors';
import type { Language } from '../lib/languages';
import type { RewriteRequest } from '../lib/rewrite';
import { MAX_INSTRUCTION_LENGTH, cleanInstruction, getRewriteSuggestions, rewriteSelection } from '../lib/rewrite';
import type { Usage } from '../lib/usage';
import { IconArrowUp, IconSparkle } from './icons';

import './TranslationVariations.scss';

interface Props {
    request: RewriteRequest;
    explainIn: Language;
    /** Suggestions already found for this selection, so opening the card again doesn't ask for them again. */
    knownSuggestions?: string[];
    onSuggestions: (suggestions: string[]) => void;
    onDone: (translation: string) => void;
    getUsage: () => Usage;
    onLimit: () => void;
}

type Status = 'idle' | 'working' | 'unchanged' | 'error' | 'offline';

export const RewriteCard = ({
    request,
    explainIn,
    knownSuggestions,
    onSuggestions,
    onDone,
    getUsage,
    onLimit,
}: Props) => {
    const api = useApi();
    const { translation } = request;
    const [instruction, setInstruction] = useState('');
    const [status, setStatus] = useState<Status>('idle');
    const [suggestions, setSuggestions] = useState<string[] | undefined>(knownSuggestions);
    const controllerRef = useRef<AbortController | null>(null);

    useEffect(() => () => controllerRef.current?.abort(), []);

    // Asked for once when the card opens. Without them the card still works: the reader describes the change.
    useEffect(() => {
        if (knownSuggestions) {
            return;
        }
        const controller = new AbortController();
        getRewriteSuggestions(api, request, explainIn, getUsage(), controller.signal)
            .then((found) => {
                if (!controller.signal.aborted) {
                    setSuggestions(found);
                    onSuggestions(found);
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setSuggestions([]);
                }
            });
        return () => controller.abort();
        // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
    }, []);

    const rewrite = async (description: string) => {
        const cleaned = cleanInstruction(description);
        if (!cleaned || status === 'working') {
            return;
        }
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setStatus('working');
        try {
            const result = await rewriteSelection(api, request, cleaned, getUsage(), controller.signal);
            if (controller.signal.aborted) {
                return;
            }
            if (result === undefined) {
                setStatus('error');
            } else if (result === translation) {
                setStatus('unchanged');
            } else {
                onDone(result);
            }
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }
            if (isUsageLimitError(error)) {
                onLimit();
                return;
            }

            setStatus(isConnectionError(error) ? 'offline' : 'error');
        }
    };

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        void rewrite(instruction);
    };

    const isWorking = status === 'working';
    const fieldLabel = c('Label').t`Describe the change`;

    return (
        // Not wrapping: a wrapping column would be as wide as its widest line could be, wider than the card.
        <form className="flex flex-column flex-nowrap gap-3" onSubmit={handleSubmit}>
            {/* The selection stays marked in the text, so it isn't repeated here. Room is left for the close button. */}
            <h2 className="m-0 pr-8 lumo-label-large lumo-color-glyph">{c('Title').t`Rewrite`}</h2>

            {suggestions === undefined && (
                <output className="flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                    <CircleLoader size="small" className="shrink-0" />
                    {c('Info').t`Getting suggestions…`}
                </output>
            )}
            {suggestions !== undefined && suggestions.length > 0 && (
                <ul className="translate-alternatives__list unstyled" aria-label={c('Label').t`Suggestions`}>
                    {suggestions.map((suggestion) => {
                        const isSending = isWorking && instruction === suggestion;
                        return (
                            <li key={suggestion}>
                                <button
                                    type="button"
                                    className="translate-alternatives__option flex flex-nowrap items-start gap-2 w-full px-3 py-2 text-left lumo-body-medium lumo-color-glyph"
                                    disabled={isWorking}
                                    aria-busy={isSending}
                                    onClick={() => {
                                        setInstruction(suggestion);
                                        void rewrite(suggestion);
                                    }}
                                >
                                    <IconSparkle className="translate-alternatives__check translate-alternatives__sparkle shrink-0" />
                                    <span className="flex-1 min-w-0">{suggestion}</span>
                                    {isSending && (
                                        <CircleLoader size="small" className="translate-alternatives__check shrink-0" />
                                    )}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="translate-selection__field flex flex-nowrap items-center gap-2 radius-8">
                <input
                    type="text"
                    className="translate-selection__input flex-1 min-w-0 p-0 border-none lumo-body-medium lumo-color-glyph"
                    value={instruction}
                    onChange={(event) => {
                        setInstruction(event.target.value);
                        setStatus((previous) => (previous === 'working' ? previous : 'idle'));
                    }}
                    maxLength={MAX_INSTRUCTION_LENGTH}
                    placeholder={fieldLabel}
                    aria-label={fieldLabel}
                    readOnly={isWorking}
                    autoComplete="off"
                    autoFocus
                />
                <Button
                    icon
                    type="submit"
                    color="norm"
                    size="small"
                    className="shrink-0"
                    disabled={isWorking || !cleanInstruction(instruction)}
                    aria-label={c('Action').t`Rewrite`}
                >
                    {isWorking ? <CircleLoader size="small" /> : <IconArrowUp />}
                </Button>
            </div>

            {status === 'unchanged' && (
                <output className="lumo-body-small lumo-color-glyph-mid">
                    {c('Info').t`Nothing changed. Try describing it another way.`}
                </output>
            )}
            {(status === 'error' || status === 'offline') && (
                <p className="m-0 lumo-body-small lumo-color-signal-danger" role="alert">
                    {status === 'offline'
                        ? c('Error').t`The text couldn't be rewritten. Check your connection and try again.`
                        : c('Error').t`The text couldn't be rewritten. Try again.`}
                </p>
            )}
        </form>
    );
};
