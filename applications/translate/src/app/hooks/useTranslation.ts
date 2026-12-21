import { useEffect, useRef, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';

import { isUsageLimitError } from '../lib/errors';
import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import { AUTO_DETECT, isSameLanguage } from '../lib/languages';
import { translate } from '../lib/translate';
import { getTranslationPause } from '../lib/translationPause';
import type { TranslationStyle } from '../lib/translationStyle';
import type { Usage } from '../lib/usage';
import { createUsage } from '../lib/usage';

/** `limit`: the API refused the request because the plan's usage limit is reached (HTTP 429). */
type TranslationStatus = 'idle' | 'translating' | 'done' | 'error' | 'limit';

export interface TranslationState {
    status: TranslationStatus;
    translation: string;
    /** The translation is of the text before it changed, and stays until the new one starts to come. */
    isOutdated?: boolean;
    detectedLanguage?: LanguageCode;
    modelID?: string;
    error?: unknown;
}

interface Options {
    text: string;
    source: SourceLanguage;
    target: Language;
    style: TranslationStyle;
    /** Base64 image whose text is translated instead of `text`. */
    image?: string;
    /** Lets the model reason before it answers: fewer mistakes of meaning, at several times the time. */
    isCareful?: boolean;
    enabled: boolean;
    /** The language to translate into when the text turns out to be in the target language already. */
    fallbackTarget?: Language;
    /** Called when that happened. The target is expected to become `target`, which the answer then belongs to. */
    onFallback?: (target: Language) => void;
}

const isAbortError = (error: unknown) => error instanceof Error && error.name === 'AbortError';

type TranslationRequest = Pick<Options, 'text' | 'image' | 'source' | 'target' | 'style' | 'isCareful'>;

/** The spaces around a text are not translated: typing one after a word is not a new request. */
const getRequestKey = ({ text, image, source, target, style, isCareful = false }: TranslationRequest) =>
    JSON.stringify([text.trim(), image ?? null, source, target, style, isCareful]);

type Answer = Pick<TranslationState, 'translation' | 'detectedLanguage' | 'modelID'>;

/**
 * The last translations of texts, so that going back to one sends nothing: a language chosen again, a style
 * option set back, a change of the text undone. In memory only, as the text is: it is gone with the tab.
 */
const MAX_REMEMBERED = 30;
const remembered = new Map<string, Answer>();

const remember = (key: string, answer: Answer) => {
    remembered.delete(key);
    remembered.set(key, answer);
    const [oldest] = remembered.keys();
    if (remembered.size > MAX_REMEMBERED && oldest !== undefined) {
        remembered.delete(oldest);
    }
};

/** For tests: nothing is remembered from one to the next. */
export const forgetTranslations = () => remembered.clear();

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

export const useTranslation = ({
    text,
    image,
    source,
    target,
    style,
    isCareful = false,
    enabled,
    fallbackTarget,
    onFallback,
}: Options) => {
    const api = useApi();
    const [state, setState] = useState<TranslationState>({ status: 'idle', translation: '' });
    const controllerRef = useRef<AbortController | null>(null);
    const fallbackRef = useRef({ target: fallbackTarget, onFallback });
    fallbackRef.current = { target: fallbackTarget, onFallback };
    // The content the target was moved away from. A text with no language of its own (a number, a name) could
    // be detected as whatever the target is: without this, the target would change on every attempt.
    const movedRef = useRef<string | null>(null);
    // A request that found its text to be in the target language, and goes on as the request for the other
    // language once the target has changed.
    const adoptedRef = useRef<{ key: string; controller: AbortController } | null>(null);
    // Counts the requests sent again for the same content, which nothing else tells apart.
    const [attempt, setAttempt] = useState(0);
    const attemptRef = useRef(attempt);
    const previousContentRef = useRef('');
    // The languages and style of the last request, to tell a change of them from a change of the text.
    const optionsRef = useRef({ source, target, styleKey: JSON.stringify([style, isCareful]) });
    // When the text last changed, spaces included: a space is not a new request, but it is not a pause either.
    const lastChangeRef = useRef(0);
    useEffect(() => {
        lastChangeRef.current = Date.now();
    }, [text]);

    const content = text.trim();
    // One usage per text, kept while it is edited: a new one once the field is emptied, or for another image.
    const usageRef = useRef<{ usage: Usage; image?: string }>(undefined);

    const getUsage = () => {
        if (!usageRef.current || usageRef.current.image !== image) {
            usageRef.current = { usage: createUsage(image === undefined ? 'text' : 'image'), image };
        }

        return usageRef.current.usage;
    };
    // A careful translation is another translation of the same text, as another style is
    const styleKey = JSON.stringify([style, isCareful]);

    /**
     * Gives the translation of a request that is about to be made, so it is shown without being sent. Used when
     * swapping languages: the previous source text is already the translation of the previous translation.
     */
    const setKnownTranslation = (request: TranslationRequest, translation: string) => {
        if (request.image === undefined) {
            remember(getRequestKey({ isCareful, ...request }), { translation });
        }
    };

    useEffect(() => {
        const previousContent = previousContentRef.current;
        previousContentRef.current = content;
        const isSentAgain = attemptRef.current !== attempt;
        attemptRef.current = attempt;
        const previousOptions = optionsRef.current;
        optionsRef.current = { source, target, styleKey };
        const isSourceChanged = previousOptions.source !== source;
        const isOptionChanged =
            isSourceChanged || previousOptions.target !== target || previousOptions.styleKey !== styleKey;

        if (!content && image === undefined) {
            usageRef.current = undefined;
        }
        if (!enabled || (!content && image === undefined)) {
            adoptedRef.current = null;
            controllerRef.current?.abort();
            movedRef.current = null;
            setState({ status: 'idle', translation: '' });
            return;
        }

        const key = getRequestKey({ text: content, image, source, target, style, isCareful });

        // The request in flight is the one for this target: it was told what to do with a text in the other one.
        const adopted = adoptedRef.current;
        if (adopted?.key === key) {
            return () => {
                adopted.controller.abort();
                if (adoptedRef.current === adopted) {
                    adoptedRef.current = null;
                }
            };
        }
        adoptedRef.current = null;
        controllerRef.current?.abort();

        // Images are not remembered: their key would be as large as they are.
        const known = image === undefined ? remembered.get(key) : undefined;
        if (known) {
            setState({ status: 'done', ...known });
            return;
        }

        setState((previous) =>
            previous.translation && !previous.isOutdated ? { ...previous, isOutdated: true } : previous
        );

        const controller = new AbortController();
        controllerRef.current = controller;

        const contentKey = JSON.stringify([content, image ?? null]);
        if (movedRef.current !== contentKey) {
            movedRef.current = null;
        }
        const { target: otherTarget } = fallbackRef.current;
        const fallback =
            source === AUTO_DETECT &&
            otherTarget !== undefined &&
            !isSameLanguage(otherTarget, target) &&
            fallbackRef.current.onFallback !== undefined &&
            movedRef.current === null
                ? otherTarget
                : undefined;
        // Set once the text is found to be in the target language: the answer is for this request then.
        let movedTo: string | undefined;

        const move = (detected: LanguageCode | undefined) => {
            if (movedTo !== undefined || fallback === undefined || detected === undefined) {
                return;
            }
            if (!isSameLanguage(detected, target)) {
                return;
            }
            movedRef.current = contentKey;
            movedTo = getRequestKey({ text: content, image, source, target: fallback, style, isCareful });
            adoptedRef.current = { key: movedTo, controller };
            fallbackRef.current.onFallback?.(fallback);
        };

        // A translation for other languages or another style is not shown while the new one is on its way: it is
        // not what was asked for. The text stays the same, so the language it was detected in does too, unless
        // the source has changed.
        if (isOptionChanged) {
            setState((previous) => ({
                status: 'translating',
                translation: '',
                detectedLanguage: isSourceChanged ? undefined : previous.detectedLanguage,
            }));
        }

        const pause = isSentAgain ? 0 : getTranslationPause(previousContent, content);
        const send = async () => {
            setState((previous) => ({ ...previous, status: 'translating' }));
            try {
                const result = await translate(api, {
                    text: content,
                    source,
                    target,
                    fallbackTarget: fallback,
                    style,
                    image,
                    isCareful,
                    usage: getUsage(),
                    signal: controller.signal,
                    onProgress: (partial) => {
                        // The detected language comes before the translation, so nothing of it is shown.
                        if (controller.signal.aborted || partial.isPending) {
                            return;
                        }
                        move(partial.detectedLanguage);
                        // Only the detected language so far: the outdated translation stays.
                        if (!partial.translation) {
                            setState((previous) => ({
                                ...previous,
                                status: 'translating',
                                detectedLanguage: partial.detectedLanguage,
                            }));
                            return;
                        }
                        setState({
                            status: 'translating',
                            translation: partial.translation,
                            detectedLanguage: partial.detectedLanguage,
                        });
                    },
                });
                if (controller.signal.aborted) {
                    return;
                }
                move(result.detectedLanguage);
                // Given back as it was, the text was not translated into the other language after all. It is
                // asked for again, as a request of its own: the target has changed, and won't for this text again.
                if (movedTo !== undefined && normalize(result.translation) === normalize(content)) {
                    adoptedRef.current = null;
                    setState({ status: 'translating', translation: '', detectedLanguage: result.detectedLanguage });
                    setAttempt((count) => count + 1);
                    return;
                }
                const answer = {
                    translation: result.translation,
                    detectedLanguage: result.detectedLanguage,
                    modelID: result.modelID,
                };
                if (image === undefined) {
                    remember(movedTo ?? key, answer);
                }
                setState({ status: 'done', ...answer });
            } catch (error) {
                if (!controller.signal.aborted && !isAbortError(error)) {
                    if (adoptedRef.current?.controller === controller) {
                        adoptedRef.current = null;
                    }
                    setState({ status: isUsageLimitError(error) ? 'limit' : 'error', translation: '', error });
                }
            }
        };
        let timeout: number;
        const wait = (delay: number) => {
            timeout = window.setTimeout(() => {
                // The pause counts from the last key, also one that left the text to translate as it was.
                const rest = pause - (Date.now() - lastChangeRef.current);
                if (rest > 0) {
                    wait(rest);
                } else {
                    void send();
                }
            }, delay);
        };
        wait(pause);

        return () => {
            window.clearTimeout(timeout);
            // A request that goes on under the other target is stopped by the effect that takes it over.
            if (adoptedRef.current?.controller !== controller) {
                controller.abort();
            }
        };
        // `style` is compared by value so a new object with the same options doesn't retranslate, and the text
        // without the spaces around it.
        // oxlint-disable-next-line react-hooks/exhaustive-deps
    }, [api, content, image, source, target, styleKey, enabled, attempt]);

    const replaceTranslation = (translation: string) =>
        setState((previous) => (previous.status === 'done' ? { ...previous, translation } : previous));

    const retry = () => {
        if (!enabled || (!content && image === undefined) || state.status === 'translating') {
            return;
        }
        remembered.delete(getRequestKey({ text: content, image, source, target, style, isCareful }));
        // The text is the same, so the language it was detected in is too.
        setState((previous) => ({
            status: 'translating',
            translation: previous.translation,
            isOutdated: previous.translation !== '',
            detectedLanguage: previous.detectedLanguage,
        }));
        setAttempt((count) => count + 1);
    };

    return { ...state, setKnownTranslation, replaceTranslation, retry, getUsage };
};
