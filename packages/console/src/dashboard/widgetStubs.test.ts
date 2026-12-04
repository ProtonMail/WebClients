import type { OrganizationWidgetId, ProductGroup, ProductWidgetId } from './widgetContract';
import { getDefaultWidgetQuery, getWidgetStub } from './widgetStubs';

const query = getDefaultWidgetQuery(new Date('2026-11-12T15:19:00Z'));

const widgets: OrganizationWidgetId[] = [
    'active_users',
    'seat_utilisation',
    'inactive_users',
    'invited_users',
    'available_seats',
    'users_without_2fa',
    'failed_sign_ins',
];

const productWidgets: [ProductWidgetId, ProductGroup][] = [
    ['phishing_attempts', 'inbox'],
    ['phishing_blocked', 'inbox'],
    ['mail_volume', 'inbox'],
    ['users_at_risk', 'pass'],
    ['threats_blocked', 'vpn'],
    ['active_vpn_users', 'vpn'],
];

describe('getDefaultWidgetQuery', () => {
    it('covers the last 30 days on day buckets, today included', () => {
        expect(query).toEqual({
            From: '2026-10-14T00:00:00.000Z',
            To: '2026-11-13T00:00:00.000Z',
            Resolution: 'day',
            Compare: true,
        });
    });
});

describe('getWidgetStub', () => {
    it.each(widgets)('echoes the query in the envelope of %s', (widget) => {
        const response = getWidgetStub(widget, query);

        expect(response).toMatchObject({
            Code: 1000,
            Widget: widget,
            Source: null,
            State: 'ok',
            Resolution: 'day',
            Period: { From: '2026-10-14T00:00:00+00:00', To: '2026-11-13T00:00:00+00:00' },
        });
        expect(response.Data?.Body).not.toBeNull();
    });

    it.each(productWidgets)('serves %s under the %s product', (widget, product) => {
        const response = getWidgetStub(widget, query);

        expect(response).toMatchObject({ Widget: widget, Source: product, State: 'ok' });
        expect(response.Data?.Body).not.toBeNull();
    });

    it('sends mail volume as received and sent series over the same days, totalled in the hero', () => {
        const { Data } = getWidgetStub('mail_volume', query);

        if (Data?.Body?.Type !== 'timeSeries') {
            throw new Error('Expected a time series');
        }
        const [received, sent] = Data.Body.Series;
        expect([received.Name, sent.Name]).toEqual(['Received', 'Sent']);
        expect(sent.Points.map(({ Time }) => Time)).toEqual(received.Points.map(({ Time }) => Time));
        const total = [...received.Points, ...sent.Points].reduce((sum, { Value }) => sum + Value, 0);
        expect(Data.Hero?.Value).toBe(total);
    });

    it('returns one point per day bucket in a time series', () => {
        const { Data } = getWidgetStub('active_users', query);

        if (Data?.Body?.Type !== 'timeSeries') {
            throw new Error('Expected a time series');
        }
        const { Points } = Data.Body.Series[0];
        expect(Points).toHaveLength(30);
        expect(Points[0].Time).toBe('2026-10-14T00:00:00+00:00');
        expect(Points.at(-1)?.Value).toBe(Data.Hero?.Value);
    });

    it('gives breakdown percentages that add up to 100', () => {
        const { Data } = getWidgetStub('users_without_2fa', query);

        if (Data?.Body?.Type !== 'breakdown') {
            throw new Error('Expected a breakdown');
        }
        const total = Data.Body.Segments.reduce((sum, { Percentage }) => sum + (Percentage ?? 0), 0);
        expect(total).toBeCloseTo(100, 0);
    });

    it('leaves out the comparison when it was not asked for', () => {
        expect(getWidgetStub('active_users', query).Comparison).not.toBeNull();
        expect(getWidgetStub('active_users', { ...query, Compare: false }).Comparison).toBeNull();
    });

    it('leaves out alerts, as Slim-API does not send them yet', () => {
        expect(getWidgetStub('active_users', query)).not.toHaveProperty('Alerts');
    });

    it.each(['empty', 'error'] as const)('returns no data on a %s result', (state) => {
        const response = getWidgetStub('active_users', query, state);

        expect(response).toMatchObject({ State: state, Data: null, UpdatedAt: null });
        expect(response).not.toHaveProperty('Alerts');
    });

    it('keeps the last known data on a stale result, dated before the period ends', () => {
        const response = getWidgetStub('inactive_users', query, 'stale');

        expect(response.State).toBe('stale');
        expect(response.Data?.Hero?.Value).toBe(10);
        expect(Date.parse(response.UpdatedAt ?? '')).toBeLessThan(Date.parse(query.To));
    });
});
