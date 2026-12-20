type Arg =
    | { kind: 'number'; value: number; from: number; to: number }
    | { kind: 'name'; value: string; from: number; to: number } // without the slash
    | { kind: 'string'; size: number; from: number; to: number } // size in bytes
    | { kind: 'array'; items: Arg[]; from: number; to: number }
    | { kind: 'other'; from: number; to: number };
export interface Command {
    op: string;
    args: Arg[];
    from: number;
    to: number;
}

const SPACE = 1,
    DELIMITER = 2,
    KIND = new Uint8Array(256);
for (const c of [0, 9, 10, 12, 13, 32]) {
    KIND[c] = SPACE;
}
for (const c of '()<>[]{}/%') {
    KIND[c.charCodeAt(0)] = DELIMITER;
}

/** Where a picture inside the commands ends: at an EI that is followed by something that looks like commands again. */
function picture(b: Uint8Array<ArrayBuffer>, i: number): number {
    for (; i < b.length; i++) {
        if (
            b[i] !== 69 ||
            b[i + 1] !== 73 ||
            KIND[b[i - 1]!] !== SPACE ||
            (i + 2 < b.length && KIND[b[i + 2]!] !== SPACE)
        ) {
            continue;
        }
        let k = i + 2;
        while (
            k < Math.min(i + 14, b.length) &&
            ((KIND[b[k]!] === SPACE && b[k] !== 0) || (b[k]! >= 32 && b[k]! < 127))
        ) {
            k++;
        }
        if (k >= Math.min(i + 14, b.length)) {
            return i + 2;
        }
    }
    return b.length;
}

export function concat(parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

/** Nobody nests deeper than this. A crafted page could, until there is no memory left for it. */
const MAX_DEPTH = 50;

/**
 * Decoded bytes of commands one page may have, its forms included (a form drawn twice counts twice). The largest that
 * legitimate pages are assumed to carry is a picture inside the commands: a whole A4 page at 300 dpi in RGB, without
 * compression, is 2480 × 3508 × 3 bytes = 26.1 MB. A few hundred kB of compressed stream can otherwise inflate to
 * hundreds of MB.
 */
export const MAX_PAGE_BYTES = 32 * 1024 * 1024;
/**
 * Operands and commands one page may have: each becomes an object. Assumed for legitimate pages: a page of 5,000
 * letters, each with its own kerning number, has about 10,000; a dense vector drawing (a map, a plan) of 300,000 points
 * about 600,000. At an assumed 100 bytes or so per object, this keeps a page's commands near 100 MB at most.
 */
const MAX_PAGE_OPERANDS = 1_000_000;

export class TooMuchContentError extends Error {
    constructor() {
        super('The page has too many commands');
        this.name = 'TooMuchContentError';
    }
}

/** What is left of a page's allowance, shared by its commands and those of its forms. */
export class ContentLimit {
    bytes = MAX_PAGE_BYTES;
    operands = MAX_PAGE_OPERANDS;

    takeBytes(count: number): void {
        this.bytes -= count;
        if (this.bytes < 0) {
            throw new TooMuchContentError();
        }
    }

    takeOperand(): void {
        if (--this.operands < 0) {
            throw new TooMuchContentError();
        }
    }
}

export function parse(b: Uint8Array<ArrayBuffer>, limit = new ContentLimit()): Command[] {
    const out: Command[] = [],
        n = b.length;
    let i = 0,
        args: Arg[] = [],
        start = -1;

    function skip(): void {
        for (; i < n; i++) {
            if (b[i] === 37) {
                while (i < n && b[i] !== 10 && b[i] !== 13) {
                    i++;
                }
            } // % comment
            else if (KIND[b[i]!] !== SPACE) {
                return;
            }
        }
    }
    function word(): string {
        const from = i;
        while (i < n && !KIND[b[i]!]) {
            i++;
        }
        let s = '';
        for (let k = from; k < i; k++) {
            s += String.fromCharCode(b[k]!);
        }
        return s;
    }
    function text(from: number): Arg {
        let size = 0,
            open = 1;
        for (i++; i < n; i++) {
            const c = b[i];
            if (c === 92) {
                // backslash
                const d = b[++i]!;
                if (d === 13 && b[i + 1] === 10) {
                    i++;
                } else if (d >= 48 && d <= 55) {
                    for (let k = 0; k < 2 && b[i + 1]! >= 48 && b[i + 1]! <= 55; k++) {
                        i++;
                    }
                    size++;
                } else if (d !== 10 && d !== 13) {
                    size++;
                }
                continue;
            }
            if (c === 40) {
                open++;
            } else if (c === 41 && !--open) {
                i++;
                break;
            }
            size++;
        }
        return { kind: 'string', size, from, to: i };
    }
    /** One operand, or undefined if a command follows. */
    function operand(depth = 0): Arg | undefined {
        const from = i,
            c = b[i];
        if (c === 47) {
            i++;
            return { kind: 'name', value: word(), from, to: i };
        }
        if (c === 40) {
            return text(from);
        }
        if (c === 60 && b[i + 1] !== 60) {
            let digits = 0;
            for (i++; i < n && b[i] !== 62; i++) {
                if (KIND[b[i]!] !== SPACE) {
                    digits++;
                }
            }
            i++;
            return { kind: 'string', size: (digits + 1) >> 1, from, to: i };
        }
        if (depth > MAX_DEPTH) {
            return undefined;
        }
        if (c === 91) {
            const items: Arg[] = [];
            for (i++, skip(); i < n && b[i] !== 93; skip()) {
                const x = operand(depth + 1);
                if (x) {
                    limit.takeOperand();
                    items.push(x);
                } else {
                    if (!word()) {
                        i++;
                    }
                }
            }
            i++;
            return { kind: 'array', items, from, to: i };
        }
        if (c === 60) {
            // <<dictionary>>
            for (i += 2, skip(); i < n && !(b[i] === 62 && b[i + 1] === 62); skip()) {
                if (!operand(depth + 1) && !word()) {
                    i++;
                }
            }
            i += 2;
            return { kind: 'other', from, to: i };
        }
        if (c === 43 || c === 45 || c === 46 || (c! >= 48 && c! <= 57)) {
            const w = word(),
                v = parseFloat(w.replace(/^([+-])[+-]+/, '$1'));
            return { kind: 'number', value: Number.isFinite(v) ? v : 0, from, to: i };
        }
        return undefined;
    }
    for (skip(); i < n; skip()) {
        if (start < 0) {
            start = i;
        }
        const a = operand();
        if (a) {
            limit.takeOperand();
            args.push(a);
            continue;
        }
        const op = word();
        if (!op) {
            i++;
            continue;
        } // a stray bracket
        if (op === 'true' || op === 'false' || op === 'null') {
            limit.takeOperand();
            args.push({ kind: 'other', from: i - op.length, to: i });
            continue;
        }
        if (op === 'ID') {
            i = picture(b, i + 1);
        }
        limit.takeOperand();
        out.push({ op, args, from: start, to: i });
        args = [];
        start = -1;
    }
    return out;
}

/** The numbers in front of the first letters of a TJ command: they pull the text back. */
export function lead(c: Command): number {
    let total = 0;
    if (c.op === 'TJ' && c.args[0]?.kind === 'array') {
        for (const x of c.args[0].items) {
            if (x.kind === 'number') {
                total += x.value;
            } else if (x.kind === 'string' && x.size) {
                break;
            }
        }
    }
    return total;
}

function getStringBytes(b: Uint8Array<ArrayBuffer>, from: number, to: number): number[] {
    const out: number[] = [];
    if (b[from] === 60) {
        const digits = Array.from(b.subarray(from + 1, to - 1))
            .filter((c) => KIND[c] !== SPACE)
            .map((c) => parseInt(String.fromCharCode(c), 16) || 0);
        for (let i = 0; i < digits.length; i += 2) {
            out.push(digits[i]! * 16 + (digits[i + 1] ?? 0));
        }
        return out;
    }
    const escapes: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
    for (let i = from + 1; i < to - 1; i++) {
        if (b[i] !== 92) {
            out.push(b[i]!);
            continue;
        }
        const c = b[++i]!;
        if (c >= 48 && c <= 55) {
            let value = c - 48;
            for (let k = 0; k < 2 && b[i + 1]! >= 48 && b[i + 1]! <= 55; k++) {
                value = value * 8 + b[++i]! - 48;
            }
            out.push(value & 255);
        } else if (c === 13 && b[i + 1] === 10) {
            i++;
        } else if (c !== 10 && c !== 13) {
            out.push(escapes[String.fromCharCode(c)] ?? c);
        }
    }
    return out;
}

export function getCodes(b: Uint8Array<ArrayBuffer>, { args }: Command, codeSize: 1 | 2): number[] {
    const bytes = args
        .flatMap((a) => (a.kind === 'array' ? a.items : a))
        .flatMap((a) => (a.kind === 'string' ? getStringBytes(b, a.from, a.to) : []));
    return codeSize === 1
        ? bytes
        : Array.from({ length: bytes.length >> 1 }, (_, i) => bytes[2 * i]! * 256 + bytes[2 * i + 1]!);
}

export const shows = (c: Command) =>
    c.args.some((a) =>
        a.kind === 'string' ? a.size > 0 : a.kind === 'array' && a.items.some((x) => x.kind === 'string' && x.size > 0)
    );

export function edit(
    b: Uint8Array<ArrayBuffer>,
    commands: Command[],
    edits: Map<number, string>
): Uint8Array<ArrayBuffer> {
    const parts: Uint8Array<ArrayBuffer>[] = [],
        utf = new TextEncoder();
    let at = 0;
    for (const k of [...edits.keys()].sort((x, y) => x - y)) {
        const c = commands[k]!;
        parts.push(b.subarray(at, c.from), utf.encode(` ${edits.get(k)} `));
        at = c.to;
    }
    return concat([...parts, b.subarray(at)]);
}
