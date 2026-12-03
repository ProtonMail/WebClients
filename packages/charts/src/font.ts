import { useEffect, useState } from 'react';

/** chart.js's own text size, in pixels, which is what a chart's text measures at the default root font size. */
const DEFAULT_SIZE = 12;

/** The root font size `rem()` in `@proton/styles` is designed against. */
const DEFAULT_ROOT_SIZE = 16;

export interface ChartFont {
    size: number;
}

/** The size a chart's text is written in: chart.js's own, scaled with the root font size the user's text size sets. */
export const getChartFont = (): ChartFont => {
    if (typeof document === 'undefined' || !document.documentElement) {
        return { size: DEFAULT_SIZE };
    }

    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const scale = Number.isFinite(root) && root > 0 ? root / DEFAULT_ROOT_SIZE : 1;

    return { size: Math.round(DEFAULT_SIZE * scale * 10) / 10 };
};

/**
 * The font a chart writes its axes and tooltip in, kept in step with the root font size. chart.js has no
 * per-chart default, so each chart hands it to the text it draws.
 */
export const useChartFont = (): ChartFont => {
    const [font, setFont] = useState<ChartFont>(getChartFont);

    useEffect(() => {
        const apply = () =>
            requestAnimationFrame(() => {
                const applied = getChartFont();
                setFont((current) => (current.size === applied.size ? current : applied));
            });

        apply();

        const observer = new MutationObserver(apply);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });

        return () => observer.disconnect();
    }, []);

    return font;
};
