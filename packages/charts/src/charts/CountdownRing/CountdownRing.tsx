import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';

import { CHART_RENDERED_ATTRIBUTE } from '../../plugins/chartRenderState';

import './CountdownRing.scss';

type CSSVarColor = `--${string}`;

export type CountdownRingColors<T> = { empty: T; filled: T; warning: T; danger: T };

/** Drawn imperatively, so a ticking countdown never re-renders the component that holds it. */
export interface CountdownRingHandle {
    /** Draws the ring for the given percentage of the period */
    draw: (percent: number, period: number) => void;
    /** Draws from source canvas with updated countdown value */
    drawFrom: (countdown: number, canvas: HTMLCanvasElement) => void;
    /** Returns the underlying canvas element */
    getCanvas: () => HTMLCanvasElement | null;
}

type Props = {
    colors?: CountdownRingColors<CSSVarColor>;
    enabled: boolean;
    thickness?: number;
};

export const DEFAULT_COUNTDOWN_RING_COLORS: CountdownRingColors<CSSVarColor> = {
    empty: '--text-hint',
    filled: '--signal-success',
    warning: '--signal-warning',
    danger: '--signal-danger',
};

/** Should be customizable */
const size = 36;

export const CountdownRing = forwardRef<CountdownRingHandle, Props>(
    ({ colors = DEFAULT_COUNTDOWN_RING_COLORS, enabled, thickness = 3 }, ref) => {
        const wrapperRef = useRef<HTMLDivElement>(null);
        const canvasRef = useRef<HTMLCanvasElement>(null);
        const colorsRef = useRef<CountdownRingColors<string>>(undefined);

        const getColors = useCallback(
            (canvas: HTMLCanvasElement): CountdownRingColors<string> => {
                if (colorsRef.current) {
                    return colorsRef.current;
                }
                const computedStyle = window.getComputedStyle(canvas);

                colorsRef.current = {
                    empty: computedStyle.getPropertyValue(colors.empty),
                    filled: computedStyle.getPropertyValue(colors.filled),
                    warning: computedStyle.getPropertyValue(colors.warning),
                    danger: computedStyle.getPropertyValue(colors.danger),
                };

                return colorsRef.current;
            },
            [colors]
        );

        useImperativeHandle<CountdownRingHandle, CountdownRingHandle>(ref, () => {
            const setupCanvas = (countdown: number): CanvasRenderingContext2D | null => {
                const canvas = canvasRef.current;
                const ctx = canvas?.getContext('2d');
                if (!(canvas && ctx)) {
                    return null;
                }

                const dpr = window.devicePixelRatio || 1;
                canvas.width = size * dpr;
                canvas.height = size * dpr;
                ctx.scale(dpr, dpr);
                ctx.clearRect(0, 0, size, size);

                wrapperRef.current?.style.setProperty('--countdown-value', `"${countdown}"`);
                return ctx;
            };

            return {
                draw: (percent, period) => {
                    const countDown = Math.round(percent * period);
                    const ctx = setupCanvas(countDown);
                    if (!ctx) {
                        return;
                    }

                    const computedColors = getColors(canvasRef.current!);
                    const fillColor = (() => {
                        if (countDown <= 5) {
                            return computedColors.danger;
                        }
                        if (countDown <= 10) {
                            return computedColors.warning;
                        }
                        return computedColors.filled;
                    })();

                    const center = size / 2;
                    const radius = center - thickness;
                    const startAngle = -Math.PI / 2;
                    const endAngle = startAngle + (1 - percent) * (2 * Math.PI);

                    ctx.strokeStyle = fillColor;
                    ctx.lineWidth = thickness;
                    ctx.beginPath();
                    ctx.arc(center, center, radius, endAngle, startAngle + 2 * Math.PI);
                    ctx.stroke();

                    ctx.strokeStyle = computedColors.empty;
                    ctx.lineWidth = thickness;
                    ctx.beginPath();
                    ctx.arc(center, center, radius, startAngle, endAngle);
                    ctx.stroke();

                    canvasRef.current?.setAttribute(CHART_RENDERED_ATTRIBUTE, 'true');
                },

                drawFrom: (countdown, canvas) => {
                    const ctx = setupCanvas(countdown);
                    if (ctx) {
                        ctx.drawImage(canvas, 0, 0, size, size);
                        canvasRef.current?.setAttribute(CHART_RENDERED_ATTRIBUTE, 'true');
                    }
                },

                getCanvas: () => canvasRef.current ?? null,
            };
        }, [getColors]);

        useEffect(() => {
            const media = window.matchMedia('(prefers-color-scheme: dark)');
            const listener = () => (colorsRef.current = undefined);

            listener();
            media.addEventListener('change', listener);

            return () => media.removeEventListener('change', listener);
        }, [colors]);

        return (
            <div ref={wrapperRef} className="countdown-ring pointer-events-none anime-fade-in">
                {enabled && <canvas ref={canvasRef} className="countdown-ring" />}
            </div>
        );
    }
);

CountdownRing.displayName = 'CountdownRingForwarded';
