import { MEMBER_ROLE } from '@proton/shared/lib/constants';
import { MEMBER_STATE, type Member } from '@proton/shared/lib/interfaces/Member';

import type { UsageMemberRow } from '../../remote/usage';
import type { UsageRow } from './apiUsage';
import {
    getApiMemberUsage,
    isApiAccessOnForEveryone,
    getModelUsage,
    getAverageDailySpend,
    getCostLabel,
    getApiAccessHint,
    getMemberApiAccess,
    filterMembersBySearch,
    filterRowsBySource,
    filterUsageRows,
    getUsageCsv,
    getPeriodDates,
    isChatHiddenByModelFilter,
    getShownModelUsage,
    getSourceUsageDays,
    getUsageRows,
    getUsageSourceLabel,
    getUsageByModel,
    shouldShowChatUsage,
    sumUsage,
} from './apiUsage';

const row = (overrides: Partial<UsageRow>): UsageRow => ({
    Date: '2026-11-01',
    Model: 'lumo-lite',
    ClientType: 'api',
    InputTokens: 0,
    OutputTokens: 0,
    Calls: 0,
    CostMicros: 0,
    ...overrides,
});

describe('getUsageByModel', () => {
    it('lists the priced models in price list order, then the others as they come', () => {
        const usage = ['lumo-next', 'lumo-max', 'lumo-beta', 'lumo-lite'].map((Model) => row({ Model }));

        expect(getUsageByModel(usage).map(({ model }) => model)).toEqual([
            'lumo-lite',
            'lumo-max',
            'lumo-next',
            'lumo-beta',
        ]);
    });
});

describe('getUsageRows', () => {
    it('dates every entry with its day and skips days without usage', () => {
        const { Date: _, ...lite } = row({ InputTokens: 4 });
        const { Date: __, ...max } = row({ Model: 'lumo-max', InputTokens: 9 });

        expect(
            getUsageRows(
                [
                    { Date: '2026-11-01', Usage: [] },
                    { Date: '2026-11-02', Usage: [lite, max] },
                ],
                [{ ClientType: 'api', Billed: true }]
            )
        ).toEqual([
            { ...lite, Date: '2026-11-02' },
            { ...max, Date: '2026-11-02' },
        ]);
    });

    it('leaves out usage the plan does not bill', () => {
        const [api, chat, unlisted] = [
            row({ InputTokens: 4 }),
            row({ ClientType: 'frontend', CostMicros: 400_000 }),
            row({ ClientType: 'scribe', CostMicros: null }),
        ].map(({ Date: _, ...entry }) => entry);

        const rows = getUsageRows(
            [{ Date: '2026-11-02', Usage: [api, chat, unlisted] }],
            [
                { ClientType: 'api', Billed: true },
                { ClientType: 'frontend', Billed: false },
            ]
        );

        expect(rows).toEqual([{ ...api, Date: '2026-11-02' }]);
    });

    it('keeps the cost of billed chat usage', () => {
        const { Date: _, ...chat } = row({ ClientType: 'lumo_mail', CostMicros: 400_000 });

        const [chatRow] = getUsageRows(
            [{ Date: '2026-11-02', Usage: [chat] }],
            [{ ClientType: 'lumo_mail', Billed: true }]
        );

        expect(chatRow.CostMicros).toBe(400_000);
    });
});

describe('filterRowsBySource', () => {
    const rows = ['api', 'frontend', 'lumo_desktop', 'lumo_mail', 'scribe'].map((ClientType) => row({ ClientType }));

    it.each([
        ['all', ['api', 'frontend', 'lumo_desktop', 'lumo_mail', 'scribe']],
        ['api', ['api']],
        ['chat', ['frontend', 'lumo_desktop', 'lumo_mail', 'scribe']],
    ] as const)('%s keeps %j', (source, clientTypes) => {
        expect(filterRowsBySource(rows, source).map(({ ClientType }) => ClientType)).toEqual(clientTypes);
    });
});

describe('shouldShowChatUsage', () => {
    it('shows chat when the plan bills it, even before any chat usage', () => {
        expect(shouldShowChatUsage(true, [row({})])).toBe(true);
    });

    it('shows chat when there is billed chat usage', () => {
        expect(shouldShowChatUsage(false, [row({ ClientType: 'frontend' })])).toBe(true);
    });

    it('hides chat when the plan does not bill it and there is no chat usage', () => {
        expect(shouldShowChatUsage(false, [row({})])).toBe(false);
    });
});

describe('isChatHiddenByModelFilter', () => {
    const rows = [row({}), row({ ClientType: 'frontend', Model: 'bff6c543' })];

    it('is true when a model is selected and chat usage is recorded under another model', () => {
        expect(isChatHiddenByModelFilter(rows, 'lumo-lite', 'all')).toBe(true);
        expect(isChatHiddenByModelFilter(rows, 'lumo-max', 'chat')).toBe(true);
    });

    it('is false for all models, the API source, or without chat usage', () => {
        expect(isChatHiddenByModelFilter(rows, 'all', 'all')).toBe(false);
        expect(isChatHiddenByModelFilter(rows, 'lumo-lite', 'api')).toBe(false);
        expect(isChatHiddenByModelFilter([row({})], 'lumo-lite', 'all')).toBe(false);
    });

    it('is false when chat usage is recorded under public model IDs', () => {
        expect(isChatHiddenByModelFilter([row({ ClientType: 'frontend' })], 'lumo-lite', 'all')).toBe(false);
        expect(
            isChatHiddenByModelFilter([row({ ClientType: 'frontend', Model: 'lumo-max' })], 'lumo-lite', 'all')
        ).toBe(false);
    });
});

describe('sumUsage', () => {
    it('adds the tokens and converts the cost to credits', () => {
        expect(
            sumUsage([
                row({ InputTokens: 15, OutputTokens: 20, CostMicros: 1_500_000 }),
                row({ InputTokens: 1, OutputTokens: 2, CostMicros: 500_000 }),
            ])
        ).toEqual({ inputTokens: 16, uncachedInputTokens: 16, cachedInputTokens: 0, outputTokens: 22, cost: 2 });
    });

    it('leaves out the rows of a model with no known price', () => {
        expect(sumUsage([row({ CostMicros: null }), row({ CostMicros: 250_000 })]).cost).toBe(0.25);
    });

    it('has no cost only when none of the rows is priced', () => {
        expect(sumUsage([row({ CostMicros: null }), row({ CostMicros: null })]).cost).toBeNull();
        expect(sumUsage([]).cost).toBe(0);
    });

    it('counts cached input tokens as input, and apart from the uncached input', () => {
        expect(sumUsage([row({ InputTokens: 10, CachedInputTokens: 5 }), row({ InputTokens: 1 })])).toMatchObject({
            inputTokens: 16,
            uncachedInputTokens: 11,
            cachedInputTokens: 5,
        });
    });
});

describe('getAverageDailySpend', () => {
    it('averages the priced spend over the days, an unpriced row adding nothing', () => {
        expect(
            getAverageDailySpend(
                [row({ CostMicros: 5_000_000 }), row({ CostMicros: null }), row({ CostMicros: 1_000_000 })],
                3
            )
        ).toBe(2);
    });

    it('is zero without days', () => {
        expect(getAverageDailySpend([], 0)).toBe(0);
    });
});

describe('getSourceUsageDays', () => {
    it('splits each day between API and chat tokens, uncached input apart from cached input', () => {
        const [quietDay, busyDay] = getSourceUsageDays(
            [
                row({
                    Date: '2026-11-02',
                    InputTokens: 3,
                    CachedInputTokens: 4,
                    OutputTokens: 1,
                    CostMicros: 1_000_000,
                }),
                row({
                    Date: '2026-11-02',
                    ClientType: 'frontend',
                    InputTokens: 5,
                    CachedInputTokens: 6,
                    OutputTokens: 2,
                }),
            ],
            ['2026-11-01', '2026-11-02']
        );

        expect(quietDay).toEqual({
            date: '2026-11-01',
            apiUncachedInputTokens: 0,
            apiCachedInputTokens: 0,
            apiOutputTokens: 0,
            chatUncachedInputTokens: 0,
            chatCachedInputTokens: 0,
            chatOutputTokens: 0,
            cost: 0,
        });
        expect(busyDay).toEqual({
            date: '2026-11-02',
            apiUncachedInputTokens: 3,
            apiCachedInputTokens: 4,
            apiOutputTokens: 1,
            chatUncachedInputTokens: 5,
            chatCachedInputTokens: 6,
            chatOutputTokens: 2,
            cost: 1,
        });
    });
});

describe('getShownModelUsage', () => {
    const rows = [
        row({ Model: 'lumo-lite', InputTokens: 1 }),
        row({ Model: 'lumo-max', InputTokens: 7, CachedInputTokens: 3 }),
    ];

    it('has the usage of every priced model when no model is selected', () => {
        expect(
            getShownModelUsage(rows, 'all').map(({ model, uncachedInputTokens }) => [model, uncachedInputTokens])
        ).toEqual([
            ['lumo-lite', 1],
            ['lumo-max', 7],
        ]);
    });

    it('has only the usage of the selected model', () => {
        expect(getShownModelUsage(rows, 'lumo-max')).toEqual([
            { model: 'lumo-max', uncachedInputTokens: 7, cachedInputTokens: 3, outputTokens: 0, cost: 0 },
        ]);
    });
});

describe('getUsageSourceLabel', () => {
    it('names every source', () => {
        expect((['all', 'api', 'chat'] as const).map(getUsageSourceLabel)).toEqual(['All sources', 'API', 'Chat']);
    });
});

describe('getModelUsage', () => {
    it('only counts the rows of that model', () => {
        expect(
            getModelUsage(
                [
                    row({ Model: 'lumo-lite', InputTokens: 1 }),
                    row({ Model: 'lumo-max', InputTokens: 7, CachedInputTokens: 3 }),
                ],
                'lumo-max'
            )
        ).toEqual({ model: 'lumo-max', uncachedInputTokens: 7, cachedInputTokens: 3, outputTokens: 0, cost: 0 });
    });
});

describe('filterUsageRows', () => {
    it('keeps the rows of the selected source and model', () => {
        const apiLite = row({ InputTokens: 1 });
        const apiMax = row({ Model: 'lumo-max', InputTokens: 2 });
        const chatLite = row({ ClientType: 'frontend', InputTokens: 3 });
        const rows = [apiLite, apiMax, chatLite];

        expect(filterUsageRows(rows, 'all', 'all')).toEqual(rows);
        expect(filterUsageRows(rows, 'api', 'lumo-lite')).toEqual([apiLite]);
        expect(filterUsageRows(rows, 'chat', 'all')).toEqual([chatLite]);
    });
});

describe('getUsageCsv', () => {
    it('has one line per day, source and model with usage, in date order', () => {
        expect(
            getUsageCsv(
                [
                    row({
                        Date: '2026-11-02',
                        InputTokens: 1,
                        CachedInputTokens: 1,
                        OutputTokens: 2,
                        CostMicros: 1_500_000,
                    }),
                    row({ Date: '2026-11-01', Model: 'lumo-max', InputTokens: 5, CostMicros: null }),
                    row({ Date: '2026-11-02', ClientType: 'frontend', InputTokens: 3 }),
                    row({ Date: '2026-11-02', ClientType: 'lumo_mail', InputTokens: 4 }),
                ],
                ['2026-11-01', '2026-11-02', '2026-11-03']
            ).split('\n')
        ).toEqual([
            '"date","source","model","input_tokens","input_cached_tokens","output_tokens","credits_used"',
            '"2026-11-01","api","lumo-max","5","0","0",""',
            '"2026-11-02","api","lumo-lite","2","1","2","1.500000"',
            '"2026-11-02","chat","lumo-lite","7","0","0","0.000000"',
        ]);
    });
});

describe('getPeriodDates', () => {
    const dates = Array.from({ length: 90 }, (_, index) => `day-${index}`);

    it.each([
        ['last-7-days', 'day-83', 'day-89', 7],
        ['last-30-days', 'day-60', 'day-89', 30],
        ['previous-30-days', 'day-30', 'day-59', 30],
        ['last-90-days', 'day-0', 'day-89', 90],
    ] as const)('%s runs from %s to %s', (period, first, last, length) => {
        const periodDates = getPeriodDates(dates, period);

        expect(periodDates).toHaveLength(length);
        expect(periodDates[0]).toBe(first);
        expect(periodDates.at(-1)).toBe(last);
    });
});

describe('getApiMemberUsage', () => {
    const totals = (overrides: Partial<UsageMemberRow['Totals']>): UsageMemberRow['Totals'] => ({
        TokensIn: 0,
        TokensInCached: 0,
        TokensGenerated: 0,
        ApiCalls: 0,
        CostMicros: 0,
        ...overrides,
    });
    const entry = (overrides: Partial<UsageRow>) => {
        const { Date: _, ...usageEntry } = row(overrides);
        return usageEntry;
    };
    const members = [
        { ID: 'member-alice', Name: 'Alice', Role: MEMBER_ROLE.ORGANIZATION_ADMIN },
        {
            ID: 'member-bob',
            Name: 'Bob',
            Role: MEMBER_ROLE.ORGANIZATION_MEMBER,
            Addresses: [{ Email: 'robert@example.com' }],
        },
        { ID: 'member-nameless', Name: '', Role: MEMBER_ROLE.ORGANIZATION_MEMBER },
    ] as Member[];
    const API_BILLED = ['api'];
    const ALL_BILLED = ['api', 'frontend'];

    it('joins each usage row to its member, with cached and output tokens in the total', () => {
        const [alice] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-alice',
                    Totals: totals({}),
                    Usage: [entry({ InputTokens: 10, CachedInputTokens: 5, OutputTokens: 2, CostMicros: 1_500_000 })],
                },
            ],
            members,
            API_BILLED
        );

        expect(alice).toEqual({
            id: 'member-alice',
            name: 'Alice',
            role: 'Admin',
            isCurrentMember: true,
            emails: [],
            totalTokens: 17,
            cost: 1.5,
            models: [{ model: 'lumo-lite', uncachedInputTokens: 10, cachedInputTokens: 5, outputTokens: 2, cost: 1.5 }],
        });
    });

    it('lists the members without usage after the others, at zero', () => {
        const usage = getApiMemberUsage(
            [{ MemberID: 'member-bob', Totals: totals({}), Usage: [entry({ InputTokens: 3 })] }],
            members,
            API_BILLED
        );

        expect(usage.map(({ name }) => name)).toEqual(['Bob', 'Alice', 'Unknown member']);
        expect(usage[1]).toMatchObject({ id: 'member-alice', isCurrentMember: true, totalTokens: 0, cost: 0 });
    });

    it('counts the balance a member used through chat when chat is billed', () => {
        const [alice] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-alice',
                    Totals: totals({}),
                    Usage: [
                        entry({ Model: 'lumo-max', InputTokens: 10, CostMicros: 1_000_000 }),
                        entry({ ClientType: 'frontend', Model: 'lumo-lite', InputTokens: 3, CostMicros: 500_000 }),
                        entry({ ClientType: 'frontend', Model: 'lumo-max', InputTokens: 5, CostMicros: 2_000_000 }),
                    ],
                },
            ],
            members,
            ALL_BILLED
        );

        expect(alice.cost).toBe(3.5);
        expect(alice.models).toEqual([
            { model: 'lumo-lite', uncachedInputTokens: 3, cachedInputTokens: 0, outputTokens: 0, cost: 0.5 },
            { model: 'lumo-max', uncachedInputTokens: 15, cachedInputTokens: 0, outputTokens: 0, cost: 3 },
        ]);
    });

    it('splits cached input from input in each model’s usage', () => {
        const [alice] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-alice',
                    Totals: totals({}),
                    Usage: [
                        entry({ InputTokens: 10, CachedInputTokens: 5 }),
                        entry({ ClientType: 'frontend', InputTokens: 2 }),
                    ],
                },
            ],
            members,
            API_BILLED
        );

        expect(alice.models).toEqual([
            { model: 'lumo-lite', uncachedInputTokens: 10, cachedInputTokens: 5, outputTokens: 0, cost: 0 },
        ]);
    });

    it('leaves out chat when only the API is billed', () => {
        const [alice] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-alice',
                    Totals: totals({}),
                    Usage: [
                        entry({ Model: 'lumo-max', InputTokens: 10, CostMicros: 1_000_000 }),
                        entry({ ClientType: 'frontend', Model: 'lumo-max', InputTokens: 5, CostMicros: 2_000_000 }),
                    ],
                },
            ],
            members,
            API_BILLED
        );

        expect(alice.cost).toBe(1);
        expect(alice.totalTokens).toBe(10);
        expect(alice.models).toEqual([
            { model: 'lumo-max', uncachedInputTokens: 10, cachedInputTokens: 0, outputTokens: 0, cost: 1 },
        ]);
    });

    it('leaves out former members who only used unbilled chat', () => {
        const usage = getApiMemberUsage(
            [{ MemberID: null, Totals: totals({}), Usage: [entry({ ClientType: 'frontend', InputTokens: 5 })] }],
            [],
            API_BILLED
        );

        expect(usage).toEqual([]);
    });

    it('lists each model the member used, an unpriced one without a cost', () => {
        const [alice] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-alice',
                    Totals: totals({}),
                    Usage: [
                        entry({ Model: 'lumo-lite', InputTokens: 15, OutputTokens: 2, CostMicros: 1_500_000 }),
                        entry({ Model: 'lumo-next', InputTokens: 4, OutputTokens: 1, CostMicros: null }),
                    ],
                },
            ],
            members,
            API_BILLED
        );

        expect(alice.models).toEqual([
            { model: 'lumo-lite', uncachedInputTokens: 15, cachedInputTokens: 0, outputTokens: 2, cost: 1.5 },
            { model: 'lumo-next', uncachedInputTokens: 4, cachedInputTokens: 0, outputTokens: 1, cost: null },
        ]);
    });

    it('names members, a nameless one as unknown', () => {
        const [bob, nameless] = getApiMemberUsage(
            [
                { MemberID: 'member-bob', Totals: totals({}), Usage: [entry({})] },
                { MemberID: 'member-nameless', Totals: totals({}), Usage: [entry({})] },
            ],
            members,
            API_BILLED
        );

        expect([bob.name, bob.role, bob.isCurrentMember]).toEqual(['Bob', 'Member', true]);
        expect(nameless.name).toBe('Unknown member');
    });

    it('merges former, unknown and disabled members into one former members row', () => {
        const usage = getApiMemberUsage(
            [
                { MemberID: 'member-bob', Totals: totals({}), Usage: [entry({ InputTokens: 1 })] },
                { MemberID: null, Totals: totals({}), Usage: [entry({ InputTokens: 2, CostMicros: 1_000_000 })] },
                { MemberID: 'member-gone', Totals: totals({}), Usage: [entry({ InputTokens: 4 })] },
                {
                    MemberID: 'member-disabled',
                    Totals: totals({}),
                    Usage: [entry({ InputTokens: 8, CostMicros: 500_000 })],
                },
            ],
            [...members, { ID: 'member-disabled', Name: 'Dan', State: MEMBER_STATE.STATUS_DISABLED } as Member],
            API_BILLED
        );
        const former = usage.find(({ id }) => id === 'former-members')!;

        expect(usage.map(({ name }) => name)).not.toContain('Dan');
        expect(usage.filter(({ id }) => id === 'former-members')).toHaveLength(1);
        expect([former.name, former.role, former.isCurrentMember]).toEqual([
            'Former and disabled members',
            'No longer active in the organization',
            false,
        ]);
        expect(former.totalTokens).toBe(14);
    });

    it('explains why an invited member cannot use the API, and leaves out disabled members', () => {
        const usage = getApiMemberUsage(
            [],
            [
                { ID: 'member-invited', Name: 'Ivy', State: MEMBER_STATE.STATUS_INVITED },
                { ID: 'member-disabled', Name: 'Dan', State: MEMBER_STATE.STATUS_DISABLED },
                { ID: 'member-enabled', Name: 'Eve', State: MEMBER_STATE.STATUS_ENABLED },
            ] as Member[],
            API_BILLED
        );
        const [invited, enabled] = usage;

        expect(usage.map(({ name }) => name)).toEqual(['Ivy', 'Eve']);
        expect(invited.accessUnavailableReason).toBe("Pending invitation. Can't use the Lumo API until they accept.");
        expect(enabled.accessUnavailableReason).toBeUndefined();
    });

    it('keeps a billed unpriced cost as unpriced, not zero, and ignores an unbilled one', () => {
        const [member] = getApiMemberUsage(
            [
                {
                    MemberID: 'member-bob',
                    Totals: totals({}),
                    Usage: [
                        entry({ Model: 'lumo-next', CostMicros: null }),
                        entry({ ClientType: 'frontend', Model: 'lumo-lite', CostMicros: null }),
                    ],
                },
            ],
            members,
            API_BILLED
        );

        expect(member.cost).toBeNull();
        expect(member.models.map(({ cost }) => cost)).toEqual([null]);
        expect(getCostLabel(member.cost)).toBe('Not priced yet');
        expect(getCostLabel(2.5)).toBe('2.5 credits');
    });

    it('filters members by name or email address, ignoring case', () => {
        const usage = getApiMemberUsage(
            [
                { MemberID: 'member-alice', Totals: totals({}), Usage: [] },
                { MemberID: 'member-bob', Totals: totals({}), Usage: [] },
            ],
            members,
            API_BILLED
        );

        expect(filterMembersBySearch(usage, 'BO').map(({ name }) => name)).toEqual(['Bob']);
        expect(filterMembersBySearch(usage, 'ROBERT@EXAMPLE').map(({ name }) => name)).toEqual(['Bob']);
    });
});

describe('isApiAccessOnForEveryone', () => {
    const [alice, bob] = getApiMemberUsage(
        [],
        [
            { ID: 'member-alice', Name: 'Alice', State: MEMBER_STATE.STATUS_ENABLED },
            { ID: 'member-bob', Name: 'Bob', State: MEMBER_STATE.STATUS_ENABLED },
        ] as Member[],
        []
    );
    const [, invited] = getApiMemberUsage(
        [],
        [
            { ID: 'member-alice', Name: 'Alice', State: MEMBER_STATE.STATUS_ENABLED },
            { ID: 'member-invited', Name: 'Ivy', State: MEMBER_STATE.STATUS_INVITED },
        ] as Member[],
        []
    );

    it('is on only when every member has API access', () => {
        expect(isApiAccessOnForEveryone([alice, bob], { 'member-alice': true, 'member-bob': true })).toBe(true);
        expect(isApiAccessOnForEveryone([alice, bob], { 'member-alice': true, 'member-bob': false })).toBe(false);
        expect(isApiAccessOnForEveryone([alice, bob], {})).toBe(false);
    });

    it('ignores the members who cannot use the API', () => {
        expect(isApiAccessOnForEveryone([alice, invited], { 'member-alice': true, 'member-invited': false })).toBe(
            true
        );
        expect(isApiAccessOnForEveryone([invited], { 'member-invited': true })).toBe(false);
    });
});

describe('getMemberApiAccess', () => {
    it('shows every member’s API access as off while the organization has the API off', () => {
        const enabledByMemberId = { 'member-alice': true, 'member-bob': false };

        expect(getMemberApiAccess(enabledByMemberId, true)).toEqual(enabledByMemberId);
        expect(getMemberApiAccess(enabledByMemberId, false)).toEqual({ 'member-alice': false, 'member-bob': false });
    });
});

describe('getApiAccessHint', () => {
    it('says the organization turned the API off, even when the access could not be loaded', () => {
        expect(getApiAccessHint({ isOrganizationApiEnabled: false, error: true })).toBe(
            'The Lumo API is turned off for your organization.'
        );
    });

    it('says when the access could not be loaded', () => {
        expect(getApiAccessHint({ isOrganizationApiEnabled: true, error: true })).toBe(
            'API access could not be loaded.'
        );
    });

    it('has no hint when the access can be changed', () => {
        expect(getApiAccessHint({ isOrganizationApiEnabled: true, error: false })).toBeUndefined();
    });
});
