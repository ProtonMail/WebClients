import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import { isConnectionError, isUsageLimitError } from '../lib/errors';
import type { Language } from '../lib/languages';
import type { Usage } from '../lib/usage';
import type { WordInsight } from '../lib/wordInsight';
import { lookUpWord } from '../lib/wordInsight';

type LookupState =
    | { status: 'loading' }
    | { status: 'done'; insight: WordInsight }
    | { status: 'error'; isOffline?: boolean };

const InsightContent = ({ word, insight }: { word: string; insight: WordInsight }) => {
    const tags = [insight.partOfSpeech, ...insight.grammar].filter((tag): tag is string => Boolean(tag));
    return (
        <>
            <div className="flex flex-column flex-nowrap gap-1 pr-8">
                <h2 className="lumo-title-medium lumo-color-glyph text-break">{word}</h2>
                {insight.pronunciation && (
                    <span className="lumo-body-medium lumo-color-glyph-mid">{insight.pronunciation}</span>
                )}
            </div>
            {tags.length > 0 && (
                <ul className="unstyled m-0 flex flex-wrap gap-1">
                    {tags.map((tag) => (
                        <li
                            key={tag}
                            className="px-2 py-0.5 radius-full lumo-bg-control-fill-mid lumo-label-small lumo-color-glyph"
                        >
                            {tag}
                        </li>
                    ))}
                </ul>
            )}
            {insight.lemma && insight.lemma.toLowerCase() !== word.toLowerCase() && (
                <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                    {
                        // translator: ${lemma} is the dictionary form of the selected word, e.g. "aller" for "allons"
                        c('Info').t`Dictionary form: ${insight.lemma}`
                    }
                </p>
            )}
            {insight.meaning && (
                <section className="flex flex-column gap-1">
                    <h3 className="lumo-label-small lumo-color-glyph-mid">{c('Title').t`Meaning here`}</h3>
                    <p className="m-0 lumo-body-medium lumo-color-glyph">{insight.meaning}</p>
                </section>
            )}
            {insight.alternatives.length > 0 && (
                <section className="flex flex-column gap-1">
                    <h3 className="lumo-label-small lumo-color-glyph-mid">{c('Title').t`Also translates as`}</h3>
                    <p className="m-0 lumo-body-medium lumo-color-glyph">{insight.alternatives.join(' · ')}</p>
                </section>
            )}
            {insight.etymology && (
                <section className="flex flex-column gap-1">
                    <h3 className="lumo-label-small lumo-color-glyph-mid">{c('Title').t`Origin`}</h3>
                    <p className="m-0 lumo-body-medium lumo-color-glyph">{insight.etymology}</p>
                </section>
            )}
            {insight.example && (
                <section className="flex flex-column gap-1">
                    <h3 className="lumo-label-small lumo-color-glyph-mid">{c('Title').t`Example`}</h3>
                    <p className="m-0 lumo-body-medium lumo-color-glyph" dir="auto">
                        <em>{insight.example.text}</em>
                    </p>
                    {insight.example.translation && (
                        <p className="m-0 lumo-body-small lumo-color-glyph-mid" dir="auto">
                            {insight.example.translation}
                        </p>
                    )}
                </section>
            )}
        </>
    );
};

interface Props {
    word: string;
    /** The whole text the word is in, used as context. */
    text: string;
    /** Where the word starts in `text`. */
    offset: number;
    language?: Language;
    explainIn: Language;
    translateInto: Language;
    getUsage: () => Usage;
    onLimit: () => void;
}

export const WordInsightCard = ({
    word,
    text,
    offset,
    language,
    explainIn,
    translateInto,
    getUsage,
    onLimit,
}: Props) => {
    const api = useApi();
    const [lookup, setLookup] = useState<LookupState>({ status: 'loading' });

    // One lookup for the card's lifetime: a new selection makes a new card.
    useEffect(() => {
        const controller = new AbortController();
        lookUpWord(
            api,
            { word, text, offset, wordLanguage: language, explainIn, translateInto },
            getUsage(),
            controller.signal
        )
            .then((insight) => {
                if (!controller.signal.aborted) {
                    setLookup(insight ? { status: 'done', insight } : { status: 'error' });
                }
            })
            .catch((error) => {
                if (controller.signal.aborted) {
                    return;
                }
                if (isUsageLimitError(error)) {
                    onLimit();
                    return;
                }

                setLookup({ status: 'error', isOffline: isConnectionError(error) });
            });
        return () => controller.abort();
        // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
    }, []);

    if (lookup.status === 'loading') {
        return (
            <div className="flex items-center gap-2 pr-8 lumo-body-medium lumo-color-glyph-mid">
                <CircleLoader size="small" />
                {c('Info').t`Looking up…`}
            </div>
        );
    }
    if (lookup.status === 'error') {
        return (
            <p className="m-0 pr-8 lumo-body-medium lumo-color-signal-danger">
                {lookup.isOffline
                    ? c('Error').t`This word couldn't be looked up. Check your connection and try again.`
                    : c('Error').t`This word couldn't be looked up. Try again.`}
            </p>
        );
    }
    return <InsightContent word={word} insight={lookup.insight} />;
};
