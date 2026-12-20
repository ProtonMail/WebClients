import { getUsageSourceLabel } from '@proton/lumo-usage/apiUsage';
import {
    type TokenSeries,
    getSwatchClassName,
    getSwatchStyle,
    groupTokenSeriesBySource,
} from '@proton/lumo-usage/tokenSeries';

/** Lumo's text and surface classes for the shared token usage chart's tooltip */
export const LUMO_CHART_TOOLTIP_CLASS_NAME =
    'lumo-body-small lumo-color-glyph-mid lumo-bg-panel-elevated lumo-elevation-3';

export const ApiTokenUsageLegend = ({ series }: { series: TokenSeries[] }) => (
    <div className="api-usage-chart-legend flex flex-wrap justify-end gap-3 lumo-color-glyph-mid">
        {groupTokenSeriesBySource(series).map(({ source, series: sourceSeries }) => (
            <span key={source} className="inline-flex flex-wrap items-center gap-3">
                <strong className="lumo-color-glyph">{getUsageSourceLabel(source)}</strong>
                {sourceSeries.map(({ key, fill, light, hatched, getLabel }) => (
                    <span
                        key={key}
                        className={`${getSwatchClassName(hatched)} inline-flex items-center gap-1.5`}
                        style={getSwatchStyle(fill, light)}
                    >
                        {getLabel()}
                    </span>
                ))}
            </span>
        ))}
    </div>
);
