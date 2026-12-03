import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { Chart, ChartType, TooltipModel } from 'chart.js';

import clsx from '@proton/utils/clsx';

import './HtmlTooltip.scss';

/** What the pointer is over: the label's position along the chart, and the label itself. */
export interface TooltipHover {
    index: number;
    label: string;
}

/**
 * Renders the tooltip's content for the label under the pointer. The chart only positions it:
 * styling and copy are the caller's. Return `null` to show nothing for that label.
 */
export type RenderTooltip = (hover: TooltipHover) => ReactNode;

interface ExternalContext {
    chart: Chart;
    tooltip: TooltipModel<ChartType>;
}

interface Placement extends TooltipHover {
    x: number;
    y: number;
    /** Whether the tooltip sits left of the pointer, past the chart's midpoint, so it never runs off the right. */
    flip: boolean;
}

interface HtmlTooltipHandle {
    place: (context: ExternalContext) => void;
}

const samePlacement = (one: Placement | null, other: Placement | null) =>
    one?.index === other?.index && one?.x === other?.x && one?.y === other?.y && one?.flip === other?.flip;

const toPlacement = ({ chart, tooltip }: ExternalContext): Placement | null => {
    const [point] = tooltip.dataPoints ?? [];
    if (tooltip.opacity === 0 || point === undefined) {
        return null;
    }

    return {
        index: point.dataIndex,
        label: point.label,
        x: tooltip.caretX,
        y: tooltip.caretY,
        flip: tooltip.caretX > chart.width / 2,
    };
};

const HtmlTooltip = forwardRef<HtmlTooltipHandle, { render: RenderTooltip }>(({ render }, ref) => {
    const [placement, setPlacement] = useState<Placement | null>(null);

    useImperativeHandle(
        ref,
        () => ({
            place: (context) => {
                const next = toPlacement(context);
                setPlacement((current) => (samePlacement(current, next) ? current : next));
            },
        }),
        []
    );

    if (placement === null) {
        return null;
    }

    const content = render({ index: placement.index, label: placement.label });
    if (content === null || content === undefined) {
        return null;
    }

    return (
        <div
            className={clsx('chart-html-tooltip', placement.flip && 'chart-html-tooltip--flip')}
            style={{ left: placement.x, top: placement.y }}
            data-testid="chart-html-tooltip"
        >
            {content}
        </div>
    );
});

HtmlTooltip.displayName = 'HtmlTooltip';

/**
 * Swaps chart.js's canvas tooltip for one the caller renders. Spread `tooltipOptions` over the chart's
 * tooltip options, and render `tooltip` inside the chart's wrapper, which must be positioned.
 */
export const useHtmlTooltip = (render: RenderTooltip | undefined) => {
    const ref = useRef<HtmlTooltipHandle>(null);
    const external = useCallback((context: ExternalContext) => ref.current?.place(context), []);
    const enabled = render !== undefined;

    const tooltipOptions = useMemo(() => (enabled ? { enabled: false, external } : {}), [enabled, external]);

    return {
        tooltipOptions,
        tooltip: render === undefined ? null : <HtmlTooltip ref={ref} render={render} />,
    };
};
