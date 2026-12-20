import { memo, useRef } from 'react';

import { useSmoothText } from '../hooks/useSmoothText';
import type { Language } from '../lib/languages';
import { isCustomLanguage } from '../lib/languages';
import type { TextToken } from '../lib/words';
import { extendWords, splitWords } from '../lib/words';

import './Words.scss';

/** Tokens drawn together: a text that grows draws its last run again only. */
const RUN_LENGTH = 48;

interface RunProps {
    tokens: TextToken[];
    from: number;
    to: number;
    /** Whether a word fades in, by where it starts. */
    fades: Map<number, boolean>;
}

const WordRun = memo(
    ({ tokens, from, to, fades }: RunProps) => (
        <>
            {tokens.slice(from, to).map((token) =>
                token.isWord ? (
                    <span
                        key={token.start}
                        className={fades.get(token.start) ? 'translate-word translate-word--new' : 'translate-word'}
                    >
                        {token.text}
                    </span>
                ) : (
                    token.text
                )
            )}
        </>
    ),
    // Tokens are new objects from where the text changed: the same last token means the same run.
    (previous, next) =>
        previous.from === next.from &&
        previous.to === next.to &&
        previous.tokens[previous.to - 1] === next.tokens[next.to - 1]
);
WordRun.displayName = 'WordRun';

interface Props {
    text: string;
    language: Language;
    isWriting?: boolean;
}

export const Words = memo(({ text, language, isWriting = false }: Props) => {
    const locale = isCustomLanguage(language) ? undefined : language;

    // The text as last cut into words: one that goes on from it is only cut again at its end.
    const cutRef = useRef<{ text: string; locale?: string; tokens: TextToken[] }>({ text: '', locale, tokens: [] });
    // Whether each word shown fades in, decided when it appears: a word that was already there never fades,
    // and one that fades keeps its class until it is gone, so its animation isn't cut short.
    const fadesRef = useRef(new Map<number, boolean>());
    const fades = fadesRef.current;

    const last = cutRef.current;
    if (last.text !== text || last.locale !== locale) {
        const goesOn = last.locale === locale && last.text !== '' && text.startsWith(last.text);
        const tokens = goesOn ? extendWords(last.tokens, text, locale) : splitWords(text, locale);
        let kept = 0;
        while (kept < last.tokens.length && last.tokens[kept] === tokens[kept]) {
            kept++;
        }
        const starts = new Set<number>();
        for (let index = kept; index < tokens.length; index++) {
            const token = tokens[index];
            if (token.isWord) {
                starts.add(token.start);
                if (!fades.has(token.start)) {
                    fades.set(token.start, isWriting);
                }
            }
        }
        for (let index = kept; index < last.tokens.length; index++) {
            const token = last.tokens[index];
            if (token.isWord && !starts.has(token.start)) {
                fades.delete(token.start);
            }
        }
        cutRef.current = { text, locale, tokens };
    }
    const { tokens } = cutRef.current;

    const runs = [];
    for (let from = 0; from < tokens.length; from += RUN_LENGTH) {
        runs.push(
            <WordRun
                key={from}
                tokens={tokens}
                from={from}
                to={Math.min(from + RUN_LENGTH, tokens.length)}
                fades={fades}
            />
        );
    }
    return <>{runs}</>;
});
Words.displayName = 'Words';

interface WrittenProps {
    text: string;
    language: Language;
    isStreaming: boolean;
}

/** A text that streams in, written at an even pace. Each frame draws these words again, and nothing around them. */
export const WrittenWords = memo(({ text, language, isStreaming }: WrittenProps) => {
    const written = useSmoothText(text, isStreaming);
    return <Words text={written} language={language} isWriting={isStreaming || written !== text} />;
});
WrittenWords.displayName = 'WrittenWords';
