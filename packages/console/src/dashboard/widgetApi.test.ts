import { queryWidget, queryWidgetDetails } from './widgetApi';

const query = { From: '2026-01-01T00:00:00.000Z', To: '2026-01-31T00:00:00.000Z', Resolution: 'day' as const };

describe('queryWidget', () => {
    it('requests an organisation widget under /console/v1/widgets', () => {
        expect(queryWidget({ widget: 'active_users', product: null }, query)).toEqual({
            method: 'get',
            url: 'console/v1/widgets/active_users',
            params: query,
        });
    });

    it('requests a product widget under its product', () => {
        expect(queryWidget({ widget: 'threats_blocked', product: 'vpn' }, query).url).toBe(
            'console/v1/vpn/widgets/threats_blocked'
        );
    });

    it('sends Compare only when it is on', () => {
        const target = { widget: 'active_users', product: null } as const;

        expect(queryWidget(target, { ...query, Compare: true }).params).toEqual({ ...query, Compare: 1 });
        expect(queryWidget(target, { ...query, Compare: false }).params).toEqual(query);
    });
});

describe('queryWidgetDetails', () => {
    it('requests the drill-down of a widget', () => {
        const details = { ...query, Page: 2, PageSize: 10 };

        expect(queryWidgetDetails({ widget: 'phishing_attempts', product: 'inbox' }, details)).toEqual({
            method: 'get',
            url: 'console/v1/inbox/widgets/phishing_attempts/details',
            params: details,
        });
    });
});
