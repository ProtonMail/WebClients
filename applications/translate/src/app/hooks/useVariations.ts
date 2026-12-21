import { useEffect, useRef, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';

import { isUsageLimitError } from '../lib/errors';
import type { Language } from '../lib/languages';
import type { TranslationStyle } from '../lib/translationStyle';
import type { Usage } from '../lib/usage';
import type { Variations } from '../lib/variations';
import { MAX_VARIATIONS_LENGTH, applyPhraseChoices, getVariations } from '../lib/variations';

type VariationsStatus = 'loading' | 'done' | 'error';

interface Entry {
    /** The translation these variations are for: a new translation discards them. */
    base: string;
    status: VariationsStatus;
    variations?: Variations;
    /** Whether the phrase underlines are shown. Choices made stay when they are hidden. */
    visible: boolean;
    /** Which translation is shown: 0 for the translation itself, then the alternatives in order. */
    choice: number;
    /** The variant chosen for each phrase of the translation itself, by phrase index. */
    phraseChoices: Record<number, string>;
}

interface Options {
    sourceText: string;
    translation: string;
    isComplete: boolean;
    source?: Language;
    target: Language;
    explainIn: Language;
    style: TranslationStyle;
    getUsage: () => Usage;
    onLimit: () => void;
}

export const useVariations = ({
    sourceText,
    translation,
    isComplete,
    source,
    target,
    explainIn,
    style,
    getUsage,
    onLimit,
}: Options) => {
    const api = useApi();
    const [entry, setEntry] = useState<Entry>();
    const controllerRef = useRef<AbortController | null>(null);

    // A new translation discards the variations of the previous one, and stops a request for them.
    useEffect(() => () => controllerRef.current?.abort(), [translation]);

    const current = isComplete && entry?.base === translation ? entry : undefined;
    const isAvailable = isComplete && translation.length > 0 && translation.length <= MAX_VARIATIONS_LENGTH;
    const variations = current?.variations;

    const options = variations
        ? [
              applyPhraseChoices(translation, variations.phrases, current?.phraseChoices ?? {}),
              ...variations.alternatives,
          ]
        : [];
    const choice = current?.choice ?? 0;
    const displayedText = options[choice] ?? translation;

    const update = (change: Partial<Entry>) =>
        setEntry((previous) => (previous ? { ...previous, ...change } : previous));

    const load = async () => {
        controllerRef.current?.abort();
        const controller = new AbortController();
        controllerRef.current = controller;
        setEntry({ base: translation, status: 'loading', visible: true, choice: 0, phraseChoices: {} });
        try {
            const result = await getVariations(
                api,
                { sourceText, translation, source, target, explainIn, style },
                getUsage(),
                controller.signal
            );
            if (!controller.signal.aborted) {
                update(result ? { status: 'done', variations: result } : { status: 'error' });
            }
        } catch (error) {
            if (controller.signal.aborted) {
                return;
            }
            if (isUsageLimitError(error)) {
                setEntry(undefined);
                onLimit();
                return;
            }
            update({ status: 'error' });
        }
    };

    const toggle = () => {
        if (!current || current.status === 'error') {
            void load();
        } else {
            update({ visible: !current.visible });
        }
    };

    return {
        isAvailable,
        status: current?.status,
        isVisible: current?.visible ?? false,
        variations,
        displayedText,
        options: options.length > 1 ? options.map((text, index) => ({ index, text, isChosen: index === choice })) : [],
        /** The phrases belong to the translation itself: an alternative has none. */
        phraseChoices: choice === 0 ? current?.phraseChoices : undefined,
        toggle,
        chooseOption: (index: number) => update({ choice: index }),
        choosePhrase: (phraseIndex: number, text: string) =>
            update({ phraseChoices: { ...current?.phraseChoices, [phraseIndex]: text } }),
    };
};
