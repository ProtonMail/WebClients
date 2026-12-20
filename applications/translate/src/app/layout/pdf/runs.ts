import type { Para } from './paragraphs';
import { TAG } from './paragraphs';
import type { Run } from './typeset';

export const getPlainText = (text: string) => text.replace(TAG, '').replace(/\s+/g, ' ').trim();

/** Text that stays the same keeps its original lettering, even when the model left out a tag. */
export const hasChanged = ({ source, target }: Para) => getPlainText(target) !== getPlainText(source);

/** Only our own `<xN>` tags mean something; whatever else the model wrote is text. */
export const getRuns = (paragraph: Para): Run[] => {
    const target = paragraph.target
        // TeX sets apart the dots of an ellipsis. They stay on one line.
        .replace(/\. (?=\.)/g, '.\u00a0')
        // Few fonts have the hyphen that keeps words together.
        .replace(/\u2011/g, '-');
    const { styles, base } = paragraph.flow ?? paragraph;
    const runs: Run[] = [];
    const open: number[] = [];
    let at = 0;
    const add = (end: number) => {
        if (end > at) {
            runs.push([target.slice(at, end), styles.get(open[open.length - 1]) ?? base]);
        }
    };
    for (const match of target.matchAll(TAG)) {
        add(match.index);
        at = match.index + match[0].length;
        const number = Number(match[2]);
        if (!match[1] && styles.has(number)) {
            open.push(number);
        } else if (match[1] && open.includes(number)) {
            open.length = open.indexOf(number);
        }
    }
    add(target.length);
    return runs;
};
