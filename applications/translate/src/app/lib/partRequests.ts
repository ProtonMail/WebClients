import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { PartRequests } from '../components/PartEditor';
import { createAskLumo, createRevisionRequests } from './layoutRequests';
import { applyDocumentComments } from './revisions';
import type { Usage } from './usage';

/** How much of the parts around one is sent with it as context, at most. */
const CONTEXT_LENGTH = 300;

interface Options {
    api: Api;
    /** Aborts the requests, when the editor goes away */
    signal: AbortSignal;
    getUsage: () => Usage;
    /** The languages and style the document was translated with, read at each request */
    getSettings: () => Parameters<typeof createRevisionRequests>[1];
    /** The original of a part, as it is written: with the format's tags */
    getOriginal: (index: number) => string;
    /** The originals of all the parts, as plain text, for the context around one */
    getOriginals: () => string[];
    /** How many parts before and after one are sent as its context */
    contextParts?: number;
}

/** What the part editor asks the model for, the same for text, images, PDFs and Office documents. */
export const createPartRequests = ({
    api,
    signal,
    getUsage,
    getSettings,
    getOriginal,
    getOriginals,
    contextParts = 3,
}: Options): PartRequests => {
    const getRevisions = () => createRevisionRequests(createAskLumo(api, signal, getUsage()), getSettings());
    const getContext = (index: number) => {
        const originals = getOriginals();
        return {
            before: originals
                .slice(Math.max(0, index - contextParts), index)
                .join('\n')
                .slice(-CONTEXT_LENGTH),
            after: originals
                .slice(index + 1, index + 1 + contextParts)
                .join('\n')
                .slice(0, CONTEXT_LENGTH),
        };
    };
    return {
        findAlternatives: (index, translation) =>
            getRevisions().findAlternatives({ original: getOriginal(index), translation, context: getContext(index) }),
        applyComments: (comments, onChanges, onProgress) =>
            applyDocumentComments(comments, getRevisions().applyComments, { onChanges, onProgress }),
    };
};
