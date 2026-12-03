import type {
    Alert,
    Comparison,
    Hero,
    ProductGroup,
    ProductWidgetId,
    Segment,
    SeriesPoint,
    Threshold,
    WidgetBody,
    WidgetId,
    WidgetQueryParameters,
    WidgetResponse,
    WidgetState,
} from './widgetContract';

const DAY = 24 * 60 * 60 * 1000;

const DEFAULT_RANGE_IN_DAYS = 30;

const startOfUTCDay = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

/** The last 30 days, today included, on day buckets: the range the dashboard opens with. */
export const getDefaultWidgetQuery = (now: Date): WidgetQueryParameters => {
    const to = startOfUTCDay(now) + DAY;
    return {
        from: new Date(to - DEFAULT_RANGE_IN_DAYS * DAY).toISOString(),
        to: new Date(to).toISOString(),
        resolution: 'day',
        compare: true,
    };
};

const getDays = ({ from, to }: WidgetQueryParameters) => {
    const days: string[] = [];
    for (let time = Date.parse(from); time < Date.parse(to); time += DAY) {
        days.push(new Date(time).toISOString());
    }
    return days;
};

const withPercentages = (segments: Omit<Segment, 'percentage'>[]): Segment[] => {
    const total = segments.reduce((sum, { value }) => sum + value, 0);
    return segments.map((segment) => ({
        ...segment,
        percentage: total === 0 ? 0 : Math.round((segment.value / total) * 1000) / 10,
    }));
};

const getComparison = (value: number, previousValue: number): Comparison => ({
    previousValue,
    delta: value - previousValue,
    deltaPct: previousValue === 0 ? null : Math.round(((value - previousValue) / previousValue) * 1000) / 10,
});

interface StubResult {
    hero: Hero | null;
    body: WidgetBody;
    alerts?: Alert[];
    comparison?: Comparison;
    threshold?: Threshold;
}

const ACTIVE_USERS = [
    90, 90, 91, 91, 91, 90, 91, 92, 92, 93, 93, 94, 94, 94, 95, 95, 94, 94, 95, 95, 96, 96, 95, 95, 95, 96, 95, 95, 95,
    95,
];
const AVAILABLE_SEATS = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
const FAILED_SIGN_INS = [3, 4, 2, 5, 3, 4, 6, 3, 2, 5, 38, 21, 6, 4, 3, 5, 4, 2, 3, 6, 4, 3, 5, 4, 2, 3, 5, 4, 3, 5];
const PHISHING_BLOCKED = [
    38, 45, 41, 52, 36, 30, 28, 44, 47, 39, 55, 48, 33, 29, 46, 51, 42, 38, 57, 49, 250, 62, 40, 35, 44, 48, 37, 31, 39,
    42,
];
const MAIL_RECEIVED = [
    2900, 3100, 2700, 1200, 1100, 3300, 3000, 3200, 2800, 3400, 1000, 900, 3100, 3300, 3000, 3500, 2900, 1300, 1000,
    3200, 3400, 3100, 2800, 3000, 1100, 1200, 3300, 3100, 3600, 3000,
];
const MAIL_SENT = [
    600, 650, 580, 200, 180, 700, 640, 690, 610, 720, 170, 160, 650, 700, 630, 750, 620, 210, 190, 680, 720, 660, 600,
    640, 180, 200, 700, 670, 9200, 640,
];
const ACTIVE_VPN_USERS = [
    46, 48, 47, 45, 8, 6, 47, 49, 48, 46, 44, 7, 5, 46, 48, 47, 49, 45, 9, 6, 47, 48, 46, 44, 43, 8, 7, 46, 48, 12,
];

const PRODUCTS: Record<ProductWidgetId, ProductGroup> = {
    'phishing-blocked': 'mail',
    'mail-volume': 'mail',
    'users-at-risk': 'pass',
    'active-vpn-users': 'vpn',
};

const getProduct = (widget: WidgetId): ProductGroup | null =>
    widget in PRODUCTS ? PRODUCTS[widget as ProductWidgetId] : null;

/** Cycles a sample over the range so a stub fills any number of days, ending on `last`. */
const fill = (days: string[], sample: number[], last: number) =>
    days.map((time, index) => ({
        time,
        value: index === days.length - 1 ? last : sample[index % sample.length],
    }));

const formatDay = (time: string) =>
    new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const sumOf = (points: SeriesPoint[]) => points.reduce((sum, { value }) => sum + value, 0);

const highestOf = (points: SeriesPoint[]) =>
    points.reduce((highest, point) => (point.value > highest.value ? point : highest));

const stubs: Record<WidgetId, (query: WidgetQueryParameters) => StubResult> = {
    'active-users': (query) => {
        const points = fill(getDays(query), ACTIVE_USERS, 95);
        return {
            hero: { value: 95, label: 'As of today' },
            body: { type: 'timeSeries', series: [{ name: 'Active users', points }] },
            comparison: getComparison(95, points[0].value),
        };
    },
    'inactive-users': () => ({
        hero: { value: 10, label: 'Today' },
        body: {
            type: 'breakdown',
            segments: withPercentages([
                { key: '30-59-days', label: '30 to 59 days', value: 5, meta: { admins: 1 } },
                { key: '60-89-days', label: '60 to 89 days', value: 3, meta: { admins: 1 } },
                { key: '90-days-or-more', label: '90 or more days', value: 2, meta: { admins: 0 } },
            ]),
        },
        alerts: [{ level: 'warning', code: 'inactive-90-days', message: '2 users inactive for more than 90 days' }],
    }),
    'invited-users': () => ({
        hero: { value: 14, label: 'Today' },
        body: {
            type: 'breakdown',
            segments: withPercentages([
                { key: 'under-3-days', label: 'Under 3 days', value: 7, meta: { admins: 1 } },
                { key: '3-7-days', label: '3 to 7 days', value: 4, meta: { admins: 0 } },
                { key: '7-30-days', label: '7 to 30 days', value: 2, meta: { admins: 0 } },
                { key: '30-days-or-more', label: '30+ days', value: 1, meta: { admins: 0 } },
            ]),
        },
        comparison: getComparison(14, 12),
    }),
    'available-seats': (query) => {
        const points = fill(getDays(query), AVAILABLE_SEATS, 2);
        return {
            hero: { value: 2, label: 'Today' },
            body: { type: 'timeSeries', series: [{ name: 'Available seats', points }] },
            comparison: getComparison(2, points[0].value),
        };
    },
    'users-without-2fa': () => ({
        hero: { value: 22, label: 'Today' },
        body: {
            type: 'breakdown',
            segments: withPercentages([
                { key: 'users', label: 'Users', value: 18 },
                { key: 'admins', label: 'Admins', value: 3 },
                { key: 'organization-admins', label: 'Organization admins', value: 1 },
            ]),
        },
        comparison: getComparison(22, 19),
    }),
    'failed-sign-ins': (query) => {
        const points = fill(getDays(query), FAILED_SIGN_INS, 5);
        const total = sumOf(points);
        const spike = highestOf(points);
        return {
            hero: { value: total, label: `Last ${points.length} days` },
            body: { type: 'timeSeries', series: [{ name: 'Failed sign-ins', points }] },
            alerts: [
                {
                    level: 'warning',
                    code: 'failed-sign-ins-spike',
                    message: `Unusual activity, ${formatDay(spike.time)}`,
                },
            ],
            comparison: getComparison(total, 112),
            threshold: { value: 15, higherIsBetter: false },
        };
    },
    'phishing-blocked': (query) => {
        const points = fill(getDays(query), PHISHING_BLOCKED, 42);
        const spike = highestOf(points);
        return {
            hero: { value: sumOf(points), label: `Last ${points.length} days` },
            body: { type: 'timeSeries', series: [{ name: 'Phishing', points }] },
            alerts: [
                { level: 'warning', code: 'phishing-campaign', message: `Phishing campaign, ${formatDay(spike.time)}` },
            ],
            threshold: { value: 120, higherIsBetter: false },
        };
    },
    'mail-volume': (query) => {
        const days = getDays(query);
        const received = fill(days, MAIL_RECEIVED, 3000);
        const sent = fill(days, MAIL_SENT, 640);
        const spike = highestOf(sent);
        return {
            hero: { value: sumOf(received) + sumOf(sent), label: `Last ${days.length} days` },
            body: {
                type: 'timeSeries',
                series: [
                    { name: 'Received', points: received },
                    { name: 'Sent', points: sent },
                ],
            },
            alerts: [
                {
                    level: 'warning',
                    code: 'unusual-sent-volume',
                    message: `Unusual sent volume, ${formatDay(spike.time)}`,
                },
            ],
            threshold: { value: 9000, higherIsBetter: false },
        };
    },
    'users-at-risk': () => ({
        hero: { value: 33, label: 'Today' },
        body: {
            type: 'breakdown',
            // A user can have several issues, so the segments overlap and carry no percentage.
            segments: [
                { key: 'compromised', label: 'Compromised passwords', value: 12 },
                { key: 'reused', label: 'Reused passwords', value: 10 },
                { key: 'weak', label: 'Weak passwords', value: 14 },
                { key: 'missing-2fa', label: 'Missing 2FA for login', value: 17 },
            ],
        },
        alerts: [{ level: 'critical', code: 'passwords-compromised', message: '12 passwords compromised' }],
    }),
    'active-vpn-users': (query) => {
        const points = fill(getDays(query), ACTIVE_VPN_USERS, 12);
        return {
            hero: { value: 12, label: 'Now' },
            body: { type: 'timeSeries', series: [{ name: 'Peak connected', points }] },
            comparison: getComparison(12, 13),
        };
    },
};

/**
 * What the backend would answer for `widget` and `query`, until the endpoint exists. `state` forces the
 * degraded results the ADR allows, so each card state can be rendered.
 */
export const getWidgetStub = (
    widget: WidgetId,
    query: WidgetQueryParameters,
    state: WidgetState = 'ok'
): WidgetResponse => {
    const envelope = {
        widget,
        product: getProduct(widget),
        resolution: query.resolution,
        period: { from: query.from, to: query.to },
    };

    if (state === 'empty' || state === 'error') {
        return {
            ...envelope,
            state,
            updatedAt: state === 'empty' ? new Date().toISOString() : null,
            data: { hero: null, body: null },
            alerts: [],
            comparison: null,
            threshold: null,
        };
    }

    const { hero, body, alerts = [], comparison, threshold } = stubs[widget](query);
    const updatedAt = state === 'stale' ? new Date(Date.parse(query.to) - 2 * DAY) : new Date();

    return {
        ...envelope,
        state,
        updatedAt: updatedAt.toISOString(),
        data: { hero, body },
        alerts,
        comparison: query.compare ? (comparison ?? null) : null,
        threshold: threshold ?? null,
    };
};
