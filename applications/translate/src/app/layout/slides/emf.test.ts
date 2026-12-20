import { emfToSvg } from './emf';

class Fields {
    bytes: number[] = [];

    int(...values: number[]) {
        for (const value of values) {
            const view = new DataView(new ArrayBuffer(4));
            view.setInt32(0, value, true);
            this.bytes.push(...new Uint8Array(view.buffer));
        }
        return this;
    }

    float(...values: number[]) {
        for (const value of values) {
            const view = new DataView(new ArrayBuffer(4));
            view.setFloat32(0, value, true);
            this.bytes.push(...new Uint8Array(view.buffer));
        }
        return this;
    }

    short(...values: number[]) {
        for (const value of values) {
            this.bytes.push(value & 0xff, (value >> 8) & 0xff);
        }
        return this;
    }

    text(text: string, length = text.length) {
        return this.short(...Array.from({ length }, (_, index) => text.charCodeAt(index) || 0));
    }
}

const record = (type: number, fields = new Fields()) => {
    while (fields.bytes.length % 4) {
        fields.bytes.push(0);
    }
    return new Fields().int(type, 8 + fields.bytes.length).bytes.concat(fields.bytes);
};

/** A picture 10 by 5 millimetres, on a device of 10 pixels a millimetre: 100 by 50 pixels */
const header = () =>
    record(
        1,
        new Fields()
            .int(0, 0, 99, 49) // bounds
            .int(0, 0, 1000, 500) // frame, in hundredths of a millimetre
            .int(0x464d4520, 0x10000, 0, 0)
            .short(0, 0)
            .int(0, 0, 0)
            .int(1000, 500) // device
            .int(100, 50) // millimetres
    );

const createEmf = (...records: number[][]) =>
    new Uint8Array([...header(), ...records.flat(), ...record(14, new Fields().int(0, 0, 0))]);

// Window 1000 by 500 on a viewport of 100 by 50: a tenth of a unit to a pixel
const MAPPING = [
    record(17, new Fields().int(8)),
    record(9, new Fields().int(1000, 500)),
    record(11, new Fields().int(100, 50)),
];

describe('emfToSvg', () => {
    it('draws lines in device units, in the frame of the picture', () => {
        const svg = emfToSvg(
            createEmf(
                ...MAPPING,
                record(38, new Fields().int(1, 0x10000, 20, 0, 0x0000ff)), // pen: red, 20 units wide
                record(37, new Fields().int(1)),
                // Two lines in one record
                record(90, new Fields().int(0, 0, 0, 0, 2, 4, 2, 2).short(0, 0, 1000, 500, 0, 500, 1000, 0))
            )
        );
        expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 100 50"/);
        expect(svg).toContain('<path d="M0 0L100 50M0 50L100 0" fill="none" stroke="#ff0000" stroke-width="2"');
    });

    it('places text by the world transform, its alignment and its font', () => {
        const font = new Fields().int(1, -100, 0, 900, 0, 700).int(0).int(0).text('Arial', 32);
        const svg = emfToSvg(
            createEmf(
                ...MAPPING,
                // Moved 100 units to the right
                record(36, new Fields().float(1, 0, 0, 1, 100, 0).int(4)),
                record(82, font),
                record(37, new Fields().int(1)),
                record(22, new Fields().int(24 | 6)), // on the baseline, centred
                record(24, new Fields().int(0x00ff00)),
                record(
                    84,
                    new Fields()
                        .int(0, 0, 0, 0, 1)
                        .float(0, 0)
                        .int(0, 250, 2, 76, 0, 0, 0, 0, 0, 0) // reference point, 2 letters at 76, no widths
                        .text('Hi')
                )
            )
        );
        expect(svg).toContain(
            `<text x="10" y="25" font-family="'Arial', sans-serif" font-size="10" fill="#00ff00" font-weight="bold" text-anchor="middle" transform="rotate(-90 10 25)" xml:space="preserve">Hi</text>`
        );
    });

    it('clips to the rectangles it is given, and lets go of them', () => {
        const svg = emfToSvg(
            createEmf(
                ...MAPPING,
                record(33),
                record(30, new Fields().int(0, 0, 500, 250)),
                record(87, new Fields().int(0, 0, 0, 0, 2).short(0, 0, 1000, 500)),
                record(34, new Fields().int(-1)),
                record(87, new Fields().int(0, 0, 0, 0, 2).short(0, 500, 1000, 0))
            )
        );
        expect(svg).toContain('<clipPath id="c0"><rect x="0" y="0" width="50" height="25"/></clipPath>');
        expect(svg).toContain(
            '<path d="M0 0L100 50" fill="none" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke"'
        );
        expect(svg).toMatch(/M0 0L100 50"[^>]*clip-path="url\(#c0\)"/);
        expect(svg).toMatch(/M0 50L100 0"(?![^>]*clip-path)[^>]*\/>/);
    });

    it("leaves files it can't draw to pptx-svg", () => {
        // EMF+ records only: the header's dual flag is off
        const emfPlusOnly = record(70, new Fields().int(28, 0x2b464d45).short(0x4001, 0).int(28, 16));
        expect(emfToSvg(createEmf(emfPlusOnly, ...MAPPING))).toBeUndefined();
        expect(emfToSvg(createEmf(...MAPPING))).toBeUndefined();
        expect(emfToSvg(new Uint8Array([1, 2, 3]))).toBeUndefined();
        const cut = createEmf(...MAPPING, record(87, new Fields().int(0, 0, 0, 0, 2).short(0, 0, 1000, 500)));
        expect(emfToSvg(cut.slice(0, cut.length - 24))).toBeUndefined();
    });
});
