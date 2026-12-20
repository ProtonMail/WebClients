import { findRecurringPhrases } from '../../lib/terms';
import type { LayoutRequests, TextContext, TextWriting } from '../requests';
import type { OfficeFile } from './file';
import { getLanguageTag } from './file';
import { getPlainText } from './paragraphs';

export interface OfficeProgress {
    /** Translations as they arrive and read, without tags, by the paragraph's position */
    onTranslations?: (translations: Record<number, string>) => void;
    /** Return false to stop. */
    onLanguage?: (language: string) => boolean | void;
    /**
     * A request is marked as a whole while the model reads it (and reasons, when careful), before it writes anything.
     */
    onWorking?: (indices: number[]) => void;
    /** From 0 to 1 */
    onWriting?: (index: number, share: number) => void;
}

/** Characters of text sent in one request, as for PDFs */
const MAX_REQUEST_LENGTH = 3500;
const CONTEXT_LENGTH = 300;
const MAX_AT_ONCE = 4;
/** The beginning of a document, which the glossary is made with besides its recurring phrases */
const EXCERPT_LENGTH = 4000;
/** A translation written as long as its original is nearly done: translations are often longer. */
const MAX_SHARE = 0.95;
/** Marks grow in steps of this much at least. */
const SHARE_STEP = 0.05;
const RIGHT_TO_LEFT = new Set(['ar', 'fa', 'he', 'ur', 'yi', 'ps', 'sd', 'ug', 'dv']);

export const isRightToLeftLanguage = (target: string) => RIGHT_TO_LEFT.has(getLanguageTag(target).code);

const runAtMost = async <T>(tasks: (() => Promise<T>)[], count: number) => {
    const results: T[] = [];
    let next = 0;
    const work = async () => {
        while (next < tasks.length) {
            const index = next++;
            results[index] = await tasks[index]();
        }
    };
    await Promise.all(Array.from({ length: Math.min(count, tasks.length) }, work));
    return results;
};

export const translateOffice = async (
    word: OfficeFile,
    target: string,
    requests: LayoutRequests,
    { onTranslations, onLanguage, onWorking, onWriting }: OfficeProgress = {}
): Promise<{ language: string; translations: string[] }> => {
    const { paragraphs, originals } = word;
    const isRightToLeft = isRightToLeftLanguage(target);

    const groups: number[][] = [];
    let length = Infinity;
    paragraphs.forEach(({ source }, index) => {
        if (length + source.length > MAX_REQUEST_LENGTH) {
            groups.push([]);
            length = 0;
        }
        groups[groups.length - 1].push(index);
        length += source.length;
    });
    let terms: Record<string, string> | undefined;
    const getContext = (group: number[]): TextContext => ({
        terms,
        before: originals
            .slice(Math.max(0, group[0] - 5), group[0])
            .join('\n')
            .slice(-CONTEXT_LENGTH),
        after: originals
            .slice(group[group.length - 1] + 1, group[group.length - 1] + 6)
            .join('\n')
            .slice(0, CONTEXT_LENGTH),
    });
    const translations: string[] = [];
    let language = '';
    const running = new Set<number[]>();
    let working = '';
    const tellWorking = () => {
        const indices = [...running].flatMap((group) => group.filter((index) => translations[index] === undefined));
        if (indices.join() !== working) {
            working = indices.join();
            onWorking?.(indices);
        }
    };
    const shares = new Map<number, number>();
    const tellWriting = (writing: TextWriting | undefined) => {
        const index = Number(writing?.id);
        const paragraph = paragraphs[index];
        if (!writing || !paragraph || translations[index] !== undefined) {
            return;
        }
        const share = Math.min(MAX_SHARE, writing.written / Math.max(1, paragraph.source.length));
        if (share >= (shares.get(index) ?? 0) + SHARE_STEP) {
            shares.set(index, share);
            onWriting?.(index, share);
        }
    };
    const take = (texts: Record<string, string>, writing?: TextWriting) => {
        const own: Record<number, string> = {};
        for (const [id, text] of Object.entries(texts)) {
            const index = Number(id);
            // A later answer for a part, asked for again, takes the place of what came first; the untouched
            // original never takes the place of a translation.
            const isNew =
                translations[index] === undefined ||
                (text !== translations[index] && text !== paragraphs[index]?.source);
            if (paragraphs[index] && text.trim() && isNew) {
                translations[index] = text;
                word.write(index, text, { isRightToLeft });
                own[index] = getPlainText(paragraphs[index], text);
            }
        }
        if (Object.keys(own).length) {
            onTranslations?.(own);
        }
        tellWorking();
        tellWriting(writing);
    };
    const translateGroup = async (group: number[]) => {
        const texts = Object.fromEntries(group.map((index) => [index, paragraphs[index].source]));
        running.add(group);
        tellWorking();
        try {
            const answer = await requests.translateTexts(texts, 'document', getContext(group), take);
            take(answer.texts);
            language ||= answer.language;
        } finally {
            running.delete(group);
            tellWorking();
        }
    };
    // A document in more than one part first gets its glossary, so that all parts say its terms the same way. Its
    // language comes with it: a document in the language asked for already is stopped before it costs more.
    if (groups.length > 1) {
        // Meanwhile the parts translated first are marked, as the model reads the document. They stay marked as their
        // translation starts, which adds them again.
        const first = groups.slice(0, MAX_AT_ONCE);
        first.forEach((group) => running.add(group));
        tellWorking();
        try {
            const glossary = await requests.findTerms(
                findRecurringPhrases(originals),
                originals.join('\n').slice(0, EXCERPT_LENGTH)
            );
            terms = glossary.terms;
            language = glossary.language;
        } catch {
            // Translated without one, as a document of one part is
        } finally {
            first.forEach((group) => running.delete(group));
        }
    }
    let rest = groups;
    if (!language && groups.length) {
        // Without a glossary, the first part alone tells the language.
        const [first, ...others] = groups;
        await translateGroup(first);
        rest = others;
    }
    if (language && onLanguage?.(language) === false) {
        tellWorking();
        return { language, translations: [] };
    }
    await runAtMost(
        rest.map((group) => () => translateGroup(group)),
        MAX_AT_ONCE
    );
    return { language, translations: paragraphs.map((_, index) => translations[index] ?? '') };
};
