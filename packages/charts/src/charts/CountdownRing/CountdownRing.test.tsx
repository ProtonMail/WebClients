import { createRef } from 'react';

import { render } from '@testing-library/react';

import { CountdownRing, type CountdownRingHandle } from './CountdownRing';

const createContext = () => {
    const strokes: string[] = [];
    const ctx = {
        strokeStyle: '',
        lineWidth: 0,
        scale: vi.fn(),
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        drawImage: vi.fn(),
        stroke: vi.fn(() => strokes.push(ctx.strokeStyle)),
    };
    return { ctx, strokes };
};

describe('<CountdownRing />', () => {
    let context: ReturnType<typeof createContext>;

    beforeEach(() => {
        context = createContext();
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
            context.ctx as unknown as CanvasRenderingContext2D
        );
        // Resolves each colour to its variable name, so the assertions read which one was used.
        vi.spyOn(window, 'getComputedStyle').mockReturnValue({
            getPropertyValue: (name: string) => name,
        } as CSSStyleDeclaration);
    });

    afterEach(() => vi.restoreAllMocks());

    it('renders no canvas while disabled', () => {
        const ref = createRef<CountdownRingHandle>();
        const { container } = render(<CountdownRing ref={ref} enabled={false} />);

        expect(container.querySelector('canvas')).toBeNull();
        expect(ref.current?.getCanvas()).toBeNull();
    });

    it.each([
        [0.9, '--signal-success'],
        [10 / 30, '--signal-warning'],
        [5 / 30, '--signal-danger'],
    ])('draws %s of the period in %s over the empty track', (percent, filled) => {
        const ref = createRef<CountdownRingHandle>();
        const { container } = render(<CountdownRing ref={ref} enabled />);

        ref.current?.draw(percent, 30);

        expect(context.strokes).toEqual([filled, '--text-hint']);
        expect(
            container.querySelector<HTMLElement>('.countdown-ring')?.style.getPropertyValue('--countdown-value')
        ).toBe(`"${Math.round(percent * 30)}"`);
    });

    it('draws a whole filled ring at the start of a period', () => {
        const ref = createRef<CountdownRingHandle>();
        render(<CountdownRing ref={ref} enabled />);

        ref.current?.draw(1, 30);

        expect(context.ctx.arc).toHaveBeenNthCalledWith(1, 18, 18, 15, -Math.PI / 2, (3 * Math.PI) / 2);
    });

    it('marks its canvas rendered only once it has drawn', () => {
        const ref = createRef<CountdownRingHandle>();
        const { container } = render(<CountdownRing ref={ref} enabled />);
        const canvas = container.querySelector('canvas');

        expect(canvas?.hasAttribute('data-chart-rendered')).toBe(false);

        ref.current?.draw(0.9, 30);

        expect(canvas?.getAttribute('data-chart-rendered')).toBe('true');
    });

    it('uses the colours it is given', () => {
        const ref = createRef<CountdownRingHandle>();
        render(
            <CountdownRing
                ref={ref}
                enabled
                colors={{ empty: '--empty', filled: '--filled', warning: '--warning', danger: '--danger' }}
            />
        );

        ref.current?.draw(0.9, 30);

        expect(context.strokes).toEqual(['--filled', '--empty']);
    });

    it('copies another ring and writes its own countdown', () => {
        const ref = createRef<CountdownRingHandle>();
        const { container } = render(<CountdownRing ref={ref} enabled />);
        const source = document.createElement('canvas');

        ref.current?.drawFrom(12, source);

        expect(context.ctx.drawImage).toHaveBeenCalledWith(source, 0, 0, 36, 36);
        expect(
            container.querySelector<HTMLElement>('.countdown-ring')?.style.getPropertyValue('--countdown-value')
        ).toBe('"12"');
    });
});
