/**
 * Wire shape of `GET /v1/widgets/{widget}` and `GET /v1/{product}/widgets/{widget}` on Slim-API's
 * OrganizationConsole app (https://gitlab.protontech.ch/ProtonMail/Slim-API/-/merge_requests/48617), and of
 * their `/details` drill-downs, all behind the `OrganizationConsoleWidgets` flag. Slim-API serializes every
 * key in PascalCase, the body discriminator included, and dates as ISO 8601 with an offset
 * (`2026-01-01T00:00:00+00:00`).
 *
 * Errors, the same on every route:
 * - 404 when the flag is off for the organisation, the widget is unknown, the product is unknown, or the
 *   widget is not served under that product (or at organisation level).
 * - 403 when the session has no active organisation, the user is not its owner, or a product widget's
 *   organisation lacks the product's entitlement (`flags-inbox`, `flags-vpn`).
 * - 422 when the query is invalid, see `WidgetQueryParameters` and `WidgetDetailsQueryParameters`.
 */

export type WidgetState = 'ok' | 'empty' | 'stale' | 'error';

export type Resolution = 'day' | 'week' | 'month';

/** Slim-API's `ProductGroup` name in lower case, both in the route and in `Source`. Mail is `inbox`. */
export type ProductGroup = 'inbox' | 'pass' | 'vpn';

/** Served by `GET /v1/widgets/{widget}`. */
type ServedOrganizationWidgetId = 'active_users' | 'seat_utilisation';

/** Served by `GET /v1/{product}/widgets/{widget}`, each under the product it belongs to. */
interface ServedProductWidgetIds {
    inbox: 'phishing_attempts';
    pass: never;
    vpn: 'threats_blocked';
}

// The dashboard prototype's widgets that Slim-API does not serve yet: requesting them returns 404.
type ProposedOrganizationWidgetId =
    | 'inactive_users'
    | 'invited_users'
    | 'available_seats'
    | 'users_without_2fa'
    | 'failed_sign_ins';

interface ProposedProductWidgetIds {
    inbox: 'phishing_blocked' | 'mail_volume';
    pass: 'users_at_risk';
    vpn: 'active_vpn_users';
}

export type OrganizationWidgetId = ServedOrganizationWidgetId | ProposedOrganizationWidgetId;

export type ProductWidgetIds = {
    [Product in ProductGroup]: ServedProductWidgetIds[Product] | ProposedProductWidgetIds[Product];
};

export type ProductWidgetId = ProductWidgetIds[ProductGroup];

export type WidgetId = OrganizationWidgetId | ProductWidgetId;

/**
 * The query string. The organisation always comes from the session, never from here. Slim-API answers 422
 * when `From` is not before `To`, when the period spans more than 90 day, 52 week or 24 month buckets (half
 * that with `Compare`), or when `From` is older than the widget's retention. Buckets are counted in fixed
 * steps from `From`: 1 day, 7 days, and 30 days for a month, not calendar months.
 */
export interface WidgetQueryParameters {
    /** ISO 8601. Slim-API does not check the alignment: send the start of a `Resolution` bucket in UTC. */
    From: string;
    /** ISO 8601. Slim-API does not check the alignment: send the start of a `Resolution` bucket in UTC. */
    To: string;
    Resolution: Resolution;
    Compare?: boolean;
}

export interface Hero {
    Value: number;
    Label: string;
    Unit: string | null;
}

export interface SeriesPoint {
    /** ISO 8601, the start of the bucket. */
    Time: string;
    Value: number;
}

export interface Series {
    Name: string;
    Points: SeriesPoint[];
}

export interface TimeSeriesBody {
    Type: 'timeSeries';
    Series: Series[];
}

export interface Segment {
    Key: string;
    Label: string;
    Value: number;
    Percentage: number | null;
    /** Sent as `[]` when there is none. */
    Meta: Record<string, string | number | boolean | null> | [];
}

export interface BreakdownBody {
    Type: 'breakdown';
    Segments: Segment[];
    /** Total rows available, when `Segments` is a Top-N subset. */
    Total: number | null;
}

export type WidgetBody = TimeSeriesBody | BreakdownBody;

/** Measured on the hero value, and only sent with `Compare`. `DeltaPct` is null when `PreviousValue` is 0. */
export interface Comparison {
    PreviousValue: number;
    Delta: number;
    DeltaPct: number | null;
}

export type AlertLevel = 'info' | 'warning' | 'critical';

export interface Alert {
    Level: AlertLevel;
    Code: string;
    Message: string;
}

export interface Threshold {
    Value: number;
    HigherIsBetter: boolean;
}

export interface WidgetResponse {
    Code: number;
    Widget: WidgetId;
    /** `null` for organisation-level widgets. */
    Source: ProductGroup | null;
    Resolution: Resolution;
    Period: { From: string; To: string };
    State: WidgetState;
    /** ISO 8601, when the data was computed. `null` on an `empty` or `error` result. */
    UpdatedAt: string | null;
    /** `null` when there is neither a hero nor a body, as on every `empty` and `error` result. */
    Data: {
        Hero: Hero | null;
        Body: WidgetBody | null;
    } | null;
    /** Slim-API computes alerts but does not send them yet. */
    Alerts?: Alert[];
    Comparison: Comparison | null;
    Threshold: Threshold | null;
}

export type SortDirection = 'asc' | 'desc';

/**
 * The query string of the `/details` drill-downs. The period follows the same rules as
 * `WidgetQueryParameters`, without `Compare`. Slim-API also answers 422 when `Page` is below 1, `PageSize`
 * is outside 1 to 100, `SortDirection` is neither `asc` nor `desc`, or `SortKey` is not a sortable column of
 * the widget.
 */
export interface WidgetDetailsQueryParameters {
    /** ISO 8601. Slim-API does not check the alignment: send the start of a `Resolution` bucket in UTC. */
    From: string;
    /** ISO 8601. Slim-API does not check the alignment: send the start of a `Resolution` bucket in UTC. */
    To: string;
    Resolution: Resolution;
    /** 1-based, 1 by default. */
    Page?: number;
    /** 25 by default, at most 100. */
    PageSize?: number;
    /** The `Key` of a column; unsorted when omitted. */
    SortKey?: string;
    /** `asc` by default. */
    SortDirection?: SortDirection;
}

export interface WidgetDetailsColumn {
    Key: string;
    Label: string;
}

/**
 * One table row, keyed by column `Key`. The keys are the provider's own and are not converted to PascalCase,
 * so they read as in `Columns` (`label`, `value` on the current placeholder providers).
 */
export type WidgetDetailsRow = Record<string, string | number | boolean | null>;

/**
 * Served by `GET /v1/widgets/{widget}/details` and `GET /v1/{product}/widgets/{widget}/details`. There is no
 * `State`: when the data is unavailable, `Columns` and `Rows` are empty and `TotalRows` is 0.
 */
export interface WidgetDetailsResponse {
    Code: number;
    Widget: WidgetId;
    /** `null` for organisation-level widgets. */
    Source: ProductGroup | null;
    Resolution: Resolution;
    Period: { From: string; To: string };
    Page: number;
    PageSize: number;
    TotalRows: number;
    Columns: WidgetDetailsColumn[];
    Rows: WidgetDetailsRow[];
}
