// The real Excalidraw needs a canvas 2D context, Path2D and fonts, which happy-dom lacks.
const canvasContext = new Proxy(
    {},
    {
        get: (_target, property) => {
            switch (property) {
                case 'measureText':
                    return (text: string) => ({
                        width: text.length * 8,
                        actualBoundingBoxAscent: 8,
                        actualBoundingBoxDescent: 2,
                    });
                case 'getImageData':
                case 'createImageData':
                    return () => ({ data: new Uint8ClampedArray(4) });
                case 'getTransform':
                    return () => ({ a: 1, d: 1 });
                case 'createLinearGradient':
                case 'createPattern':
                    return () => ({ addColorStop: () => {} });
                default:
                    return () => {};
            }
        },
        set: () => true,
    }
);
HTMLCanvasElement.prototype.getContext = (() => canvasContext) as unknown as HTMLCanvasElement['getContext'];
Object.assign(globalThis, {
    Path2D: class {
        addPath() {}
        moveTo() {}
        lineTo() {}
        closePath() {}
        rect() {}
        arc() {}
        bezierCurveTo() {}
        quadraticCurveTo() {}
    },
    FontFace: class {
        status = 'loaded';
        constructor(public family: string) {}
        load() {
            return Promise.resolve(this);
        }
    },
});
Object.defineProperty(document, 'fonts', {
    value: {
        add: () => {},
        check: () => true,
        load: () => Promise.resolve([]),
        has: () => true,
        ready: Promise.resolve(),
        addEventListener: () => {},
        removeEventListener: () => {},
        *[Symbol.iterator]() {},
    },
});

// Excalidraw switches to its mobile layout below 730 px, and happy-dom lays everything out at 0 px.
HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 1148, 784);
