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

const SUCCESS_CODE = 1000;

const startOfUTCDay = (date: Date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

/** How Slim-API writes dates: second precision, with an offset rather than `Z`. */
const toWireDate = (time: number | string) => new Date(time).toISOString().replace(/\.\d{3}Z$/, '+00:00');

/** The last 30 days, today included, on day buckets: the range the dashboard opens with. */
export const getDefaultWidgetQuery = (now: Date): WidgetQueryParameters => {
    const to = startOfUTCDay(now) + DAY;
    return {
        From: new Date(to - DEFAULT_RANGE_IN_DAYS * DAY).toISOString(),
        To: new Date(to).toISOString(),
        Resolution: 'day',
        Compare: true,
    };
};

const getDays = ({ From, To }: WidgetQueryParameters) => {
    const days: string[] = [];
    for (let time = Date.parse(From); time < Date.parse(To); time += DAY) {
        days.push(toWireDate(time));
    }
    return days;
};

type StubSegment = Pick<Segment, 'Key' | 'Label' | 'Value'> & Partial<Pick<Segment, 'Meta'>>;

const toSegment = ({ Meta = [], ...segment }: StubSegment, percentage: number | null): Segment => ({
    ...segment,
    Percentage: percentage,
    Meta,
});

const withPercentages = (segments: StubSegment[]): Segment[] => {
    const total = segments.reduce((sum, { Value }) => sum + Value, 0);
    return segments.map((segment) =>
        toSegment(segment, total === 0 ? 0 : Math.round((segment.Value / total) * 1000) / 10)
    );
};

const getComparison = (value: number, previousValue: number): Comparison => ({
    PreviousValue: previousValue,
    Delta: value - previousValue,
    DeltaPct: previousValue === 0 ? null : Math.round(((value - previousValue) / previousValue) * 1000) / 10,
});

const hero = (value: number, label: string): Hero => ({ Value: value, Label: label, Unit: null });

const timeSeries = (...series: [name: string, points: SeriesPoint[]][]): WidgetBody => ({
    Type: 'timeSeries',
    Series: series.map(([name, points]) => ({ Name: name, Points: points })),
});

const breakdown = (segments: Segment[], total: number | null = null): WidgetBody => ({
    Type: 'breakdown',
    Segments: segments,
    Total: total,
});

const alert = (level: Alert['Level'], code: string, message: string): Alert => ({
    Level: level,
    Code: code,
    Message: message,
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
const THREATS_BLOCKED = [
    12, 15, 9, 14, 11, 4, 3, 13, 16, 12, 10, 5, 4, 14, 15, 13, 17, 12, 6, 3, 14, 13, 12, 11, 15, 5, 4, 13, 16, 14,
];

const PRODUCTS: Record<ProductWidgetId, ProductGroup> = {
    phishing_attempts: 'inbox',
    phishing_blocked: 'inbox',
    mail_volume: 'inbox',
    users_at_risk: 'pass',
    threats_blocked: 'vpn',
    active_vpn_users: 'vpn',
};

const getProduct = (widget: WidgetId): ProductGroup | null =>
    widget in PRODUCTS ? PRODUCTS[widget as ProductWidgetId] : null;

/** Cycles a sample over the range so a stub fills any number of days, ending on `last`. */
const fill = (days: string[], sample: number[], last: number): SeriesPoint[] =>
    days.map((time, index) => ({
        Time: time,
        Value: index === days.length - 1 ? last : sample[index % sample.length],
    }));

const formatDay = (time: string) =>
    new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const sumOf = (points: SeriesPoint[]) => points.reduce((sum, { Value }) => sum + Value, 0);

const highestOf = (points: SeriesPoint[]) =>
    points.reduce((highest, point) => (point.Value > highest.Value ? point : highest));

const stubs: Record<WidgetId, (query: WidgetQueryParameters) => StubResult> = {
    active_users: (query) => {
        const points = fill(getDays(query), ACTIVE_USERS, 95);
        return {
            hero: hero(95, 'As of today'),
            body: timeSeries(['Active users', points]),
            comparison: getComparison(95, points[0].Value),
        };
    },
    seat_utilisation: () => ({
        hero: hero(42, 'Seats used'),
        body: breakdown(
            withPercentages([
                { Key: 'used', Label: 'Used', Value: 42 },
                { Key: 'available', Label: 'Available', Value: 18 },
            ]),
            60
        ),
        comparison: getComparison(42, 40),
    }),
    inactive_users: () => ({
        hero: hero(10, 'Today'),
        body: breakdown(
            withPercentages([
                { Key: '30-59-days', Label: '30 to 59 days', Value: 5, Meta: { admins: 1 } },
                { Key: '60-89-days', Label: '60 to 89 days', Value: 3, Meta: { admins: 1 } },
                { Key: '90-days-or-more', Label: '90 or more days', Value: 2, Meta: { admins: 0 } },
            ])
        ),
        alerts: [alert('warning', 'inactive-90-days', '2 users inactive for more than 90 days')],
    }),
    invited_users: () => ({
        hero: hero(14, 'Today'),
        body: breakdown(
            withPercentages([
                { Key: 'under-3-days', Label: 'Under 3 days', Value: 7, Meta: { admins: 1 } },
                { Key: '3-7-days', Label: '3 to 7 days', Value: 4, Meta: { admins: 0 } },
                { Key: '7-30-days', Label: '7 to 30 days', Value: 2, Meta: { admins: 0 } },
                { Key: '30-days-or-more', Label: '30+ days', Value: 1, Meta: { admins: 0 } },
            ])
        ),
        comparison: getComparison(14, 12),
    }),
    available_seats: (query) => {
        const points = fill(getDays(query), AVAILABLE_SEATS, 2);
        return {
            hero: hero(2, 'Today'),
            body: timeSeries(['Available seats', points]),
            comparison: getComparison(2, points[0].Value),
        };
    },
    users_without_2fa: () => ({
        hero: hero(22, 'Today'),
        body: breakdown(
            withPercentages([
                { Key: 'users', Label: 'Users', Value: 18 },
                { Key: 'admins', Label: 'Admins', Value: 3 },
                { Key: 'organization-admins', Label: 'Organization admins', Value: 1 },
            ])
        ),
        comparison: getComparison(22, 19),
    }),
    failed_sign_ins: (query) => {
        const points = fill(getDays(query), FAILED_SIGN_INS, 5);
        const total = sumOf(points);
        const spike = highestOf(points);
        return {
            hero: hero(total, `Last ${points.length} days`),
            body: timeSeries(['Failed sign-ins', points]),
            alerts: [alert('warning', 'failed-sign-ins-spike', `Unusual activity, ${formatDay(spike.Time)}`)],
            comparison: getComparison(total, 112),
            threshold: { Value: 15, HigherIsBetter: false },
        };
    },
    phishing_attempts: () => ({
        hero: hero(267, 'Phishing attempts'),
        body: breakdown(
            withPercentages([
                { Key: 'credential', Label: 'Credential theft', Value: 120 },
                { Key: 'malware', Label: 'Malware', Value: 80 },
                { Key: 'other', Label: 'Other', Value: 67 },
            ]),
            267
        ),
        comparison: getComparison(267, 240),
    }),
    phishing_blocked: (query) => {
        const points = fill(getDays(query), PHISHING_BLOCKED, 42);
        const spike = highestOf(points);
        return {
            hero: hero(sumOf(points), `Last ${points.length} days`),
            body: timeSeries(['Phishing', points]),
            alerts: [alert('warning', 'phishing-campaign', `Phishing campaign, ${formatDay(spike.Time)}`)],
            threshold: { Value: 120, HigherIsBetter: false },
        };
    },
    mail_volume: (query) => {
        const days = getDays(query);
        const received = fill(days, MAIL_RECEIVED, 3000);
        const sent = fill(days, MAIL_SENT, 640);
        const spike = highestOf(sent);
        return {
            hero: hero(sumOf(received) + sumOf(sent), `Last ${days.length} days`),
            body: timeSeries(['Received', received], ['Sent', sent]),
            alerts: [alert('warning', 'unusual-sent-volume', `Unusual sent volume, ${formatDay(spike.Time)}`)],
            threshold: { Value: 9000, HigherIsBetter: false },
        };
    },
    users_at_risk: () => ({
        hero: hero(33, 'Today'),
        // A user can have several issues, so the segments overlap and carry no percentage.
        body: breakdown(
            [
                { Key: 'compromised', Label: 'Compromised passwords', Value: 12 },
                { Key: 'reused', Label: 'Reused passwords', Value: 10 },
                { Key: 'weak', Label: 'Weak passwords', Value: 14 },
                { Key: 'missing-2fa', Label: 'Missing 2FA for login', Value: 17 },
            ].map((segment) => toSegment(segment, null))
        ),
        alerts: [alert('critical', 'passwords-compromised', '12 passwords compromised')],
    }),
    threats_blocked: (query) => {
        const points = fill(getDays(query), THREATS_BLOCKED, 14);
        return {
            hero: hero(14, 'Threats blocked'),
            body: timeSeries(['Threats blocked', points]),
            comparison: getComparison(14, points[0].Value),
        };
    },
    active_vpn_users: (query) => {
        const points = fill(getDays(query), ACTIVE_VPN_USERS, 12);
        return {
            hero: hero(12, 'Now'),
            body: timeSeries(['Peak connected', points]),
            comparison: getComparison(12, 13),
        };
    },
};

/**
 * What the backend would answer for `widget` and `query`, until the endpoint exists. `state` forces the
 * degraded results Slim-API can send, so each card state can be rendered.
 */
export const getWidgetStub = (
    widget: WidgetId,
    query: WidgetQueryParameters,
    state: WidgetState = 'ok'
): WidgetResponse => {
    const envelope = {
        Code: SUCCESS_CODE,
        Widget: widget,
        Source: getProduct(widget),
        Resolution: query.Resolution,
        Period: { From: toWireDate(query.From), To: toWireDate(query.To) },
    };

    if (state === 'empty' || state === 'error') {
        return {
            ...envelope,
            State: state,
            UpdatedAt: null,
            Data: null,
            Comparison: null,
            Threshold: null,
        };
    }

    const { hero, body, alerts, comparison, threshold } = stubs[widget](query);
    const updatedAt = state === 'stale' ? Date.parse(query.To) - 2 * DAY : Date.now();

    return {
        ...envelope,
        State: state,
        UpdatedAt: toWireDate(updatedAt),
        Data: { Hero: hero, Body: body },
        ...(alerts && { Alerts: alerts }),
        Comparison: query.Compare && hero ? (comparison ?? null) : null,
        Threshold: threshold ?? null,
    };
};
