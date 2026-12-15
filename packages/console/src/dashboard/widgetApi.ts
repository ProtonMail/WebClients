import type { ProductGroup, WidgetDetailsQueryParameters, WidgetId, WidgetQueryParameters } from './widgetContract';

/** Which widget to request, and the product it is served under, `null` for the organisation. */
export interface WidgetTarget {
    widget: WidgetId;
    product: ProductGroup | null;
}

// Slim-API mounts its OrganizationConsole app under `/console/`.
const getWidgetUrl = ({ widget, product }: WidgetTarget) =>
    product ? `console/v1/${product}/widgets/${widget}` : `console/v1/widgets/${widget}`;

/** `GET /v1/widgets/{widget}` or `GET /v1/{product}/widgets/{widget}`, answered with a `WidgetResponse`. */
export const queryWidget = (target: WidgetTarget, { Compare, ...query }: WidgetQueryParameters) => ({
    method: 'get',
    url: getWidgetUrl(target),
    // `Compare` defaults to false, so it is only sent when it is on.
    params: Compare ? { ...query, Compare: 1 } : query,
});

/** The `/details` drill-down of a widget, answered with a `WidgetDetailsResponse`. */
export const queryWidgetDetails = (target: WidgetTarget, query: WidgetDetailsQueryParameters) => ({
    method: 'get',
    url: `${getWidgetUrl(target)}/details`,
    params: query,
});
