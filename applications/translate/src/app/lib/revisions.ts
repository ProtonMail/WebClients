import type { TextContext } from '../layout/requests';
import type { CommentedText } from './layoutRequests';

export interface DocumentComments {
    originals: string[];
    /** Their translations now, with their tags. Empty for a part without one. */
    translations: string[];
    /** Comments on single parts, by the part's position */
    parts: Record<number, string>;
    document: string[];
}

type ApplyComments = (
    texts: CommentedText[],
    comments: string[],
    context?: TextContext
) => Promise<Record<string, string>>;

/** Characters of originals and translations in one request */
const MAX_REQUEST_LENGTH = 3500;
const MAX_AT_ONCE = 4;
const CONTEXT_LENGTH = 300;

export const groupForComments = ({ originals, translations, parts, document }: DocumentComments): number[][] => {
    const indices = document.length
        ? originals.map((_, index) => index)
        : Object.keys(parts)
              .map(Number)
              .filter((index) => index >= 0 && index < originals.length && parts[index].trim())
              .sort((a, b) => a - b);
    const groups: number[][] = [];
    let length = Infinity;
    for (const index of indices) {
        const size = originals[index].length + (translations[index]?.length ?? 0);
        if (length + size > MAX_REQUEST_LENGTH) {
            groups.push([]);
            length = 0;
        }
        groups[groups.length - 1].push(index);
        length += size;
    }
    return groups;
};

/**
 * `onChanges` is told the new translations of each request, by the part's position. Returns how
 * many parts changed. A request that fails stops the rest; the changes told before it stay.
 */
export const applyDocumentComments = async (
    request: DocumentComments,
    apply: ApplyComments,
    {
        onChanges,
        onProgress,
    }: {
        onChanges: (changes: Record<number, string>) => void;
        onProgress?: (done: number, total: number) => void;
    }
) => {
    const { originals, translations, parts, document } = request;
    const groups = groupForComments(request);
    let done = 0;
    let changed = 0;
    onProgress?.(0, groups.length);
    const applyGroup = async (group: number[]) => {
        const texts = group.map((index) => ({
            id: String(index),
            original: originals[index],
            translation: translations[index] ?? '',
            comment: parts[index]?.trim() || undefined,
        }));
        // Parts that follow each other have what is around them; scattered ones are each read on their own.
        const isRun = group.every((index, at) => at === 0 || index === group[at - 1] + 1);
        const first = group[0];
        const last = group[group.length - 1];
        const context = isRun
            ? {
                  before: originals
                      .slice(Math.max(0, first - 5), first)
                      .join('\n')
                      .slice(-CONTEXT_LENGTH),
                  after: originals
                      .slice(last + 1, last + 6)
                      .join('\n')
                      .slice(0, CONTEXT_LENGTH),
              }
            : undefined;
        const answer = await apply(texts, document, context);
        const changes = Object.fromEntries(Object.entries(answer).map(([id, text]) => [Number(id), text]));
        changed += Object.keys(changes).length;
        if (Object.keys(changes).length) {
            onChanges(changes);
        }
        done += 1;
        onProgress?.(done, groups.length);
    };
    let next = 0;
    const work = async () => {
        while (next < groups.length) {
            await applyGroup(groups[next++]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(MAX_AT_ONCE, groups.length) }, work));
    return changed;
};
