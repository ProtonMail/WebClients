import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { Language, LanguageCode, SourceLanguage } from '../lib/languages';
import type { TranslateRequest } from '../lib/translate';
import type { TranslationStyle } from '../lib/translationStyle';
import { DEFAULT_STYLE } from '../lib/translationStyle';
import { forgetTranslations, useTranslation } from './useTranslation';

interface Sent {
    request: TranslateRequest;
    finish: (translation: string, detectedLanguage?: string) => void;
    progress: (translation: string, detectedLanguage?: LanguageCode) => void;
}

const sent = vi.hoisted(() => [] as Sent[]);

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => sent }));
vi.mock('../lib/translate', () => ({
    translate: (_: unknown, request: TranslateRequest) =>
        new Promise((resolve) => {
            sent.push({
                request,
                finish: (translation, detectedLanguage) => resolve({ translation, detectedLanguage, isPending: false }),
                progress: (translation, detectedLanguage) =>
                    request.onProgress?.({ translation, detectedLanguage, isPending: false }),
            });
        }),
}));

interface Props {
    text: string;
    source?: SourceLanguage;
    target?: Language;
    fallbackTarget?: Language;
    style?: TranslationStyle;
}

describe('useTranslation', () => {
    let state: ReturnType<typeof useTranslation>;
    let render: (props: Props) => void;
    let unmount: () => void;
    const onFallback = vi.fn();

    const Test = ({ text, source = 'fr', target = 'en', fallbackTarget, style = DEFAULT_STYLE }: Props) => {
        state = useTranslation({
            text,
            source,
            target,
            style,
            enabled: true,
            fallbackTarget,
            onFallback,
        });
        return null;
    };

    /** Lets the pause before a request pass, and what follows an answer happen. */
    const wait = () => act(() => vi.advanceTimersByTimeAsync(3000));

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.useFakeTimers();
        sent.length = 0;
        onFallback.mockClear();
        forgetTranslations();
        const root = createRoot(document.createElement('div'));
        render = (props) => act(() => root.render(<Test {...props} />));
        unmount = () => act(() => root.unmount());
    });

    afterEach(() => {
        unmount();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('translates a text after a pause', async () => {
        render({ text: 'Bonjour' });
        expect(sent).toHaveLength(0);

        await wait();
        expect(sent).toHaveLength(1);
        await act(async () => sent[0].finish('Hello'));

        expect(state).toMatchObject({ status: 'done', translation: 'Hello' });
    });

    it('keeps the usage while the text is edited, and starts a new one once the field is emptied', async () => {
        render({ text: 'Bonjour' });
        await wait();
        render({ text: 'Bonjour à tous' });
        await wait();
        render({ text: 'Bonjour à tous', target: 'de' });
        await wait();
        render({ text: '' });
        render({ text: 'Merci' });
        await wait();

        const [first, edited, otherLanguage, next] = sent.map(({ request }) => request.usage);
        expect(first).toEqual({ kind: 'text', id: expect.stringMatching(/^[\da-f-]{36}$/) });
        expect(edited).toBe(first);
        expect(otherLanguage).toBe(first);
        expect(next.id).not.toBe(first.id);
        expect(state.getUsage()).toBe(next);
    });

    it('translates the same text again when asked to, at once, with the translation it had outdated', async () => {
        render({ text: 'Bonjour' });
        await wait();
        await act(async () => sent[0].finish('Hello', 'fr'));

        act(() => state.retry());
        expect(state).toMatchObject({
            status: 'translating',
            translation: 'Hello',
            isOutdated: true,
            detectedLanguage: 'fr',
        });
        await act(() => vi.advanceTimersByTimeAsync(0));
        expect(sent).toHaveLength(2);
        expect(sent[1].request).toMatchObject({ text: 'Bonjour', source: 'fr', target: 'en' });

        act(() => state.retry());
        await wait();
        expect(sent).toHaveLength(2);

        await act(async () => sent[1].finish('Hi', 'fr'));
        expect(state).toMatchObject({ status: 'done', translation: 'Hi' });
    });

    it('shows the translation before, outdated, until the new one starts to come', async () => {
        render({ text: 'Bonjour', source: 'auto' });
        await wait();
        await act(async () => sent[0].finish('Hello', 'fr'));

        render({ text: 'Bonsoir', source: 'auto' });
        expect(state).toMatchObject({ status: 'done', translation: 'Hello', isOutdated: true });
        await wait();
        expect(state).toMatchObject({ status: 'translating', translation: 'Hello', isOutdated: true });

        act(() => sent[1].progress('', 'fr'));
        expect(state).toMatchObject({ translation: 'Hello', isOutdated: true, detectedLanguage: 'fr' });

        act(() => sent[1].progress('Good', 'fr'));
        expect(state).toMatchObject({ status: 'translating', translation: 'Good' });
        expect(state.isOutdated).toBeFalsy();
    });

    it('sends nothing for a space typed after the text', async () => {
        render({ text: 'Bonjour' });
        await wait();
        await act(async () => sent[0].finish('Hello'));

        render({ text: 'Bonjour ' });
        await wait();

        expect(sent).toHaveLength(1);
        expect(sent[0].request.signal?.aborted).toBe(false);
        expect(state).toMatchObject({ status: 'done', translation: 'Hello' });
    });

    it('counts a space typed during the pause as typing: the pause starts again', async () => {
        render({ text: 'Bonjou' });
        render({ text: 'Bonjour' });
        await act(() => vi.advanceTimersByTimeAsync(700));
        render({ text: 'Bonjour ' });
        await act(() => vi.advanceTimersByTimeAsync(700));
        expect(sent).toHaveLength(0);

        await act(() => vi.advanceTimersByTimeAsync(700));
        expect(sent).toHaveLength(1);
        expect(sent[0].request.text).toBe('Bonjour');
    });

    it('sends nothing for a translation it has made before', async () => {
        render({ text: 'Bonjour', target: 'en' });
        await wait();
        await act(async () => sent[0].finish('Hello'));
        render({ text: 'Bonjour', target: 'de' });
        await wait();
        await act(async () => sent[1].finish('Hallo'));

        render({ text: 'Bonjour', target: 'en' });

        // At once, without a pause.
        expect(state).toMatchObject({ status: 'done', translation: 'Hello' });
        await wait();
        expect(sent).toHaveLength(2);
    });

    it('takes the translation away at once when a language changes, and waits for the new one', async () => {
        render({ text: 'Bonjour', source: 'auto', target: 'en' });
        await wait();
        await act(async () => sent[0].finish('Hello', 'fr'));

        render({ text: 'Bonjour', source: 'auto', target: 'de' });

        // Before the pause has passed: the language detected is still the text's.
        expect(state).toMatchObject({ status: 'translating', translation: '', detectedLanguage: 'fr' });
        await wait();
        await act(async () => sent[1].finish('Hallo', 'fr'));
        expect(state).toMatchObject({ status: 'done', translation: 'Hallo' });

        render({ text: 'Bonjour', source: 'it', target: 'de' });
        expect(state).toMatchObject({ status: 'translating', translation: '', detectedLanguage: undefined });
    });

    it('takes the translation away at once when the style changes', async () => {
        render({ text: 'Bonjour' });
        await wait();
        await act(async () => sent[0].finish('Hello'));

        render({ text: 'Bonjour', style: { ...DEFAULT_STYLE, formality: 'formal' } });
        expect(state).toMatchObject({ status: 'translating', translation: '' });
        await wait();
        expect(sent).toHaveLength(2);
    });

    it('keeps the translation while the text is changed, until the new one arrives', async () => {
        render({ text: 'Bonjour' });
        await wait();
        await act(async () => sent[0].finish('Hello'));

        render({ text: 'Bonjour à tous' });
        expect(state).toMatchObject({ status: 'done', translation: 'Hello' });
    });

    it('shows a translation it was given without sending anything', async () => {
        render({ text: 'Bonjour' });
        await wait();
        await act(async () => sent[0].finish('Hello'));

        state.setKnownTranslation({ text: 'Hello', source: 'en', target: 'fr', style: DEFAULT_STYLE }, 'Bonjour');
        render({ text: 'Hello', source: 'en', target: 'fr' });
        await wait();

        expect(sent).toHaveLength(1);
        expect(state).toMatchObject({ status: 'done', translation: 'Bonjour' });
    });

    describe('a text in the language it is to be translated into', () => {
        const start = async () => {
            render({ text: 'Good morning', source: 'auto', target: 'en', fallbackTarget: 'es' });
            await wait();
        };

        it('names the other language in the request, and only when the source is detected', async () => {
            await start();
            expect(sent[0].request.fallbackTarget).toBe('es');

            render({ text: 'Bonjour', source: 'fr', target: 'en', fallbackTarget: 'es' });
            await wait();
            expect(sent[1].request.fallbackTarget).toBeUndefined();
        });

        it('moves the target while the answer arrives, and sends nothing again', async () => {
            await start();
            act(() =>
                sent[0].request.onProgress?.({ translation: 'Buenos', detectedLanguage: 'en', isPending: false })
            );
            expect(onFallback).toHaveBeenCalledWith('es');

            render({ text: 'Good morning', source: 'auto', target: 'es', fallbackTarget: 'en' });
            await wait();
            expect(sent[0].request.signal?.aborted).toBe(false);
            expect(state).toMatchObject({ status: 'translating', translation: 'Buenos', detectedLanguage: 'en' });

            await act(async () => sent[0].finish('Buenos días', 'en'));
            await wait();

            expect(sent).toHaveLength(1);
            expect(state).toMatchObject({ status: 'done', translation: 'Buenos días', detectedLanguage: 'en' });
        });

        it('keeps the target when the text is in another language', async () => {
            await start();
            await act(async () => sent[0].finish('Good morning', 'fr'));

            expect(onFallback).not.toHaveBeenCalled();
            expect(state).toMatchObject({ status: 'done', translation: 'Good morning' });
        });

        it('asks again when the text comes back as it was, without moving the target a second time', async () => {
            await start();
            await act(async () => sent[0].finish('Good  morning', 'en'));
            expect(onFallback).toHaveBeenCalledTimes(1);

            render({ text: 'Good morning', source: 'auto', target: 'es', fallbackTarget: 'en' });
            await wait();

            expect(sent).toHaveLength(2);
            expect(sent[1].request).toMatchObject({ target: 'es', fallbackTarget: undefined });
            await act(async () => sent[1].finish('Buenos días', 'en'));
            expect(state).toMatchObject({ status: 'done', translation: 'Buenos días' });
        });

        it('translates into the same language when the user chooses it again', async () => {
            await start();
            await act(async () => sent[0].finish('Buenos días', 'en'));
            render({ text: 'Good morning', source: 'auto', target: 'es', fallbackTarget: 'en' });
            await wait();

            render({ text: 'Good morning', source: 'auto', target: 'en', fallbackTarget: 'es' });
            await wait();

            expect(sent).toHaveLength(2);
            expect(sent[1].request).toMatchObject({ target: 'en', fallbackTarget: undefined });
            expect(onFallback).toHaveBeenCalledTimes(1);
        });
    });
});
