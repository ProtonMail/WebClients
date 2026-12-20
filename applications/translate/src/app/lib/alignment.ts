/**
 * Tells, on the device, whether a model's answer is shifted: its translations under the ids of the texts next to their
 * own, after it skipped a text or took one from the context, so that every text from there on shows its neighbour's
 * translation. A translation keeps its original's numbers and about its length, against the length the whole part
 * grows or shrinks by; where it keeps them far better for a neighbour than for its own text, again and again in one
 * direction, the answer is shifted.
 */

/** Letters added to every length, so that short texts, whose lengths vary most, count for less */
const SMOOTH = 20;
/** How much better a neighbour has to fit than a text's own original */
const MARGIN = 0.2;
/** What sharing all its numbers with an original is worth, against a length that fits */
const NUMBER_WEIGHT = 0.7;
/** Texts that fit a neighbour better, at the least, in number and as a share of the part */
const MIN_SHIFTED = 2;
const MIN_SHARE = 0.15;

const EASTERN_DIGITS = /[٠-٩۰-۹]/g;
const numbersOf = (text: string) =>
    text.replace(EASTERN_DIGITS, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10)).match(/\d+/g) ?? [];

const shareNumbers = (some: string[], others: string[]) => {
    if (!some.length && !others.length) {
        return 0;
    }
    const left = [...others];
    let shared = 0;
    for (const number of some) {
        const index = left.indexOf(number);
        if (index >= 0) {
            shared++;
            left.splice(index, 1);
        }
    }
    return shared / Math.max(some.length, others.length);
};

interface Text {
    length: number;
    numbers: string[];
}

const toText = (text: string): Text => ({ length: text.length, numbers: numbersOf(text) });

/** `before` and `after` are what the document says around them, which a model may have translated in their place. */
export const isShifted = (originals: string[], translations: string[], before = '', after = '') => {
    if (originals.length < 3) {
        return false;
    }
    const sources = originals.map(toText);
    const targets = translations.map(toText);
    const total = (texts: Text[]) => texts.reduce((sum, { length }) => sum + length + SMOOTH, 0);
    // How much the whole part grows or shrinks: a shift moves texts, not the length of the part.
    const ratio = total(targets) / total(sources);
    const cost = (target: Text, source: Text | undefined) =>
        source
            ? Math.abs(Math.log((target.length + SMOOTH) / ((source.length + SMOOTH) * ratio))) -
              NUMBER_WEIGHT * shareNumbers(target.numbers, source.numbers)
            : Infinity;
    const previous = before.split('\n').pop()?.trim();
    const next = after.split('\n')[0]?.trim();
    const sourceBefore = previous ? toText(previous) : undefined;
    const sourceAfter = next ? toText(next) : undefined;

    let earlier = 0;
    let later = 0;
    targets.forEach((target, index) => {
        if (!translations[index].trim()) {
            return;
        }
        const own = cost(target, sources[index]);
        const fitsEarlier = cost(target, index > 0 ? sources[index - 1] : sourceBefore);
        const fitsLater = cost(target, index < sources.length - 1 ? sources[index + 1] : sourceAfter);
        if (fitsEarlier + MARGIN < own && fitsEarlier <= fitsLater) {
            earlier++;
        } else if (fitsLater + MARGIN < own) {
            later++;
        }
    });
    const shifted = Math.max(earlier, later);
    // One direction, clearly: texts that only happen to fit a neighbour scatter both ways.
    return (
        shifted >= Math.max(MIN_SHIFTED, Math.ceil(MIN_SHARE * originals.length)) &&
        Math.min(earlier, later) <= shifted / 3
    );
};
