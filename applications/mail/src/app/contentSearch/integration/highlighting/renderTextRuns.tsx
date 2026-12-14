/** Runs rendered as plain text, for `highlightMetadata`; see `highlightResult` for where the runs come from. */
import type { JSX } from 'react';

import type { HighlightedText } from '../../search/highlights';

/** What `highlightMetadata` returns: the highlighted node, and how many matches it marks. */
export interface HighlightedMetadata {
    numOccurrences: number;
    resultJSX: JSX.Element;
}

/** The runs as a node: the highlighted ones in a `<mark>`, bold with `isBold`. */
export const renderTextRuns = (runs: HighlightedText, isBold = false): HighlightedMetadata => {
    return {
        numOccurrences: runs.reduce((count, { highlighted }) => {
            return highlighted ? count + 1 : count;
        }, 0),
        resultJSX: (
            <span>
                {runs.map(({ text, highlighted }, index) => {
                    return highlighted ? (
                        <mark key={index} className={isBold ? 'text-bold' : ''}>
                            {text}
                        </mark>
                    ) : (
                        <span key={index}>{text}</span>
                    );
                })}
            </span>
        ),
    };
};

/** The text the runs were cut from: the worker's runs can only be shown when it is the text displayed. */
export const runsText = (runs: HighlightedText) => {
    return runs
        .map(({ text }) => {
            return text;
        })
        .join('');
};
