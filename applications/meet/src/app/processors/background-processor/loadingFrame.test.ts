import { drawLoadingFrame } from './loadingFrame';

const recordStrokes = (width: number, height: number) => {
    const strokes: { lineWidth: number; radius: number }[] = [];
    let radius = 0;
    const context = {
        lineWidth: 0,
        fillRect: () => {},
        beginPath: () => {},
        arc: (_x: number, _y: number, r: number) => {
            radius = r;
        },
        stroke() {
            strokes.push({ lineWidth: this.lineWidth, radius });
        },
    };
    drawLoadingFrame(context as unknown as CanvasRenderingContext2D, width, height, 0, '#9494ff');
    return strokes;
};

describe('drawLoadingFrame', () => {
    it('draws a 2px ring when the loader is 40px wide, like the joining spinner', () => {
        // The loader is 12% of the shorter edge: 40px on a 1000x(1000/3) frame
        const strokes = recordStrokes(1000, 1000 / 3);

        expect(strokes).toHaveLength(2);
        strokes.forEach(({ lineWidth, radius }) => {
            expect(lineWidth).toBeCloseTo(2);
            expect(radius).toBeCloseTo(17.5);
        });
    });
});
