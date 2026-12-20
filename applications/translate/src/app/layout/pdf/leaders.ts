import type { Glyph } from './document';

/** A row of dots or underscores that leads from a title to its page number, or leaves room to fill in a form. */
export interface Leader {
    char: string;
    /** Of the first and the last dot. */
    start: number;
    last: number;
    end: number;
    /** From one dot to the next. */
    step: number;
    y: number;
    glyph: Glyph;
    ops: Set<number>;
}

const LEADER = /^[.·•_]$/;
/** This many make a leader. Once a page has one, shorter ones in the same rhythm count too: they end long titles. */
const MIN_LENGTH = 5;
const MIN_LENGTH_AMONG_OTHERS = 2;
/** More don't fit on a line. They would stand on top of each other. */
const MAX_DOTS = 1000;

/** The keys are the positions of their first letters. */
export const findLeaders = (glyphs: Glyph[]): Map<number, { leader: Leader; next: number }> => {
    const runs: { from: number; next: number; own: Glyph[]; step: number }[] = [];
    for (let i = 0; i < glyphs.length; i++) {
        const first = glyphs[i];
        if (!LEADER.test(first.c)) {
            continue;
        }
        const own = [first];
        let step = 0;
        let next = i + 1;
        for (let j = next; j < glyphs.length; j++) {
            const glyph = glyphs[j];
            if (!glyph.c.trim()) {
                continue;
            }
            const distance = glyph.x0 - own[own.length - 1].x0;
            const isSteady =
                own.length === 1
                    ? distance > 0 && distance < first.size * 2
                    : Math.abs(distance - step) < first.size * 0.12;
            if (glyph.c !== first.c || Math.abs(glyph.y - first.y) > first.size * 0.1 || !isSteady) {
                break;
            }
            step = own.length === 1 ? distance : step;
            own.push(glyph);
            next = j + 1;
        }
        if (own.length >= MIN_LENGTH_AMONG_OTHERS) {
            const last = own[own.length - 1];
            runs.push({ from: i, next, own, step: (last.x0 - first.x0) / (own.length - 1) });
        }
        i = next - 1;
    }

    const steps = runs.flatMap(({ own, step }) => (own.length >= MIN_LENGTH ? [step] : []));
    const leaders = new Map<number, { leader: Leader; next: number }>();
    for (const { from, next, own, step } of runs) {
        const isAmongOthers = steps.some((other) => Math.abs(other - step) < other * 0.1);
        if (own.length < MIN_LENGTH && !isAmongOthers) {
            continue;
        }
        const [first, last] = [own[0], own[own.length - 1]];
        const leader = {
            char: first.c,
            start: first.x0,
            last: last.x0,
            end: last.x1,
            step,
            y: first.y,
            glyph: first,
            ops: new Set(own.map(({ op }) => op)),
        };
        leaders.set(from, { leader, next });
    }
    return leaders;
};

/** Where the dots stand when the title ends somewhere else: on the same grid, so that they stay in line with the others. */
export const getDots = ({ last, step, glyph }: Leader, titleEnd: number) => {
    const count = Math.floor((last - titleEnd - glyph.size * 0.25) / step) + 1;
    return count > 0 && count <= MAX_DOTS ? { x: last - (count - 1) * step, count } : undefined;
};
