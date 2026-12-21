import type { ReactNode } from 'react';

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useMembers } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useApi } from '@proton/app-context/useApi';
import { fillColorVariable } from '@proton/charts/palette';
import { useApiUsageMembers } from '@proton/lumo-usage/useApiUsageMembers';
import { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';
import { useMembersLumoApi } from '@proton/lumo-usage/useMembersLumoApi';
import { MOCK_LUMO_CREDIT_RESPONSE } from '@proton/payments/testing/lumo-credit';
import { MEMBER_ROLE } from '@proton/shared/lib/constants';
import { MEMBER_STATE } from '@proton/shared/lib/interfaces/Member';

import { ApiUsageDashboard } from './ApiUsageDashboard';

vi.mock('@proton/account/paymentStatus/hooks');
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-lumo' }) }));
vi.mock('@proton/lumo-usage/ApiTokenUsageChart', () => ({
    ApiTokenUsageChart: ({ days, series }: { days: Record<string, number>[]; series: { key: string }[] }) => (
        <div data-testid="token-usage-chart" data-days={days.length} data-series={series.map(({ key }) => key).join()}>
            {days.reduce(
                (sum, day) =>
                    sum +
                    day.apiUncachedInputTokens +
                    day.apiCachedInputTokens +
                    day.chatUncachedInputTokens +
                    day.chatCachedInputTokens,
                0
            )}
        </div>
    ),
}));
vi.mock('@proton/components/components/link/SettingsLink', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <a href="/users-addresses">{children}</a>,
}));
vi.mock('@proton/payments-ui/ui/containers/LumoCreditsModal', () => ({
    LumoCreditsModal: ({ open }: { open: boolean }) => (open ? <div>Credits modal</div> : null),
}));

vi.mock('@proton/lumo-usage/useApiUsageSummary');
vi.mock('@proton/lumo-usage/useApiUsageMembers');
vi.mock('@proton/lumo-usage/useMembersLumoApi');
vi.mock('@proton/account/members/hooks');
vi.mock('@proton/account/organization/hooks');

const noTotals = { TokensIn: 0, TokensInCached: 0, TokensGenerated: 0, ApiCalls: 0, CostMicros: 0 };
const organizationMembers = [
    { ID: 'member-alice', Name: 'Alice', Role: MEMBER_ROLE.ORGANIZATION_ADMIN, State: MEMBER_STATE.STATUS_ENABLED },
    { ID: 'member-bob', Name: 'Bob', Role: MEMBER_ROLE.ORGANIZATION_MEMBER, State: MEMBER_STATE.STATUS_ENABLED },
];
const modelUsage = (
    model: string,
    inputTokens: number,
    outputTokens: number,
    costMicros: number | null,
    clientType = 'api'
) => ({
    ClientType: clientType,
    Model: model,
    InputTokens: inputTokens,
    OutputTokens: outputTokens,
    Calls: 1,
    CostMicros: costMicros,
});
const memberUsageRows = [
    {
        MemberID: 'member-alice',
        Totals: noTotals,
        Usage: [
            { ...modelUsage('lumo-lite', 600_000, 25_000, 1_000_000), CachedInputTokens: 200_000 },
            modelUsage('lumo-max', 400_000, 0, null),
        ],
    },
    { MemberID: 'member-bob', Totals: noTotals, Usage: [] },
    { MemberID: null, Totals: noTotals, Usage: [modelUsage('lumo-lite', 100_000, 0, 0)] },
];

const setApiAccess = vi.fn();
const setApiAccessForEveryone = vi.fn();
const usageDates = Array.from({ length: 90 }, (_, index) => `day-${index}`);
const usageRow = (
    date: string,
    model: string,
    inputTokens: number,
    outputTokens: number,
    costMicros: number | null,
    clientType = 'api'
) => ({
    Date: date,
    Model: model,
    ClientType: clientType,
    InputTokens: inputTokens,
    OutputTokens: outputTokens,
    Calls: 1,
    CostMicros: costMicros,
});
const usageRows = [
    { ...usageRow('day-89', 'lumo-lite', 1_500_000, 2_000_000, 3_000_000), CachedInputTokens: 500_000 },
    usageRow('day-80', 'lumo-max', 2_000_000, 1_000_000, 4_500_000),
    usageRow('day-40', 'lumo-lite', 9_000_000, 0, 10_000_000),
];

const chatClientTypes = ['api', 'frontend', 'lumo_mail', 'scribe'];

const setup = ({
    isOrgAdmin = false,
    showBalance = true,
    creditResponse = new Promise(() => {}),
    showAutoTopUp = false,
    isChatBilled = false,
    usage = {},
    memberUsage = {},
    isLoadingMembers = false,
    apiAccess = {},
    isOrganizationApiEnabled = true,
    isLoadingOrganization = false,
    members = organizationMembers,
}: {
    isOrgAdmin?: boolean;
    showBalance?: boolean;
    creditResponse?: Promise<unknown>;
    showAutoTopUp?: boolean;
    isChatBilled?: boolean;
    usage?: {
        isLoading?: boolean;
        error?: boolean;
        rows?: ReturnType<typeof usageRow>[];
        billedClientTypes?: string[];
    };
    memberUsage?: { isLoading?: boolean; error?: boolean; rows?: typeof memberUsageRows };
    isLoadingMembers?: boolean;
    apiAccess?: { error?: boolean; enabledByMemberId?: Record<string, boolean> };
    isOrganizationApiEnabled?: boolean;
    isLoadingOrganization?: boolean;
    members?: typeof organizationMembers;
} = {}) => {
    setApiAccess.mockReset().mockResolvedValue(undefined);
    setApiAccessForEveryone.mockReset().mockResolvedValue(undefined);
    (useMembersLumoApi as Mock).mockReturnValue({
        enabledByMemberId: { 'member-alice': true, 'member-bob': false },
        error: false,
        setApiAccess,
        setApiAccessForEveryone,
        ...apiAccess,
    });
    (useOrganization as Mock).mockReturnValue([
        isLoadingOrganization ? undefined : { Settings: { LumoApiEnabled: isOrganizationApiEnabled } },
        isLoadingOrganization,
    ]);
    (useApi as Mock).mockReturnValue(vi.fn(() => creditResponse));
    (useApiUsageSummary as Mock).mockReturnValue({
        dates: usageDates,
        rows: usageRows,
        billedClientTypes: ['api'],
        isLoading: false,
        error: false,
        ...usage,
    });
    (useApiUsageMembers as Mock).mockReturnValue({
        rows: memberUsageRows,
        isLoading: false,
        error: false,
        ...memberUsage,
    });
    (useMembers as Mock).mockReturnValue([members, isLoadingMembers]);
    (usePaymentStatus as Mock).mockReturnValue([{ CountryCode: 'DE', VendorStates: {} }, false]);
    render(
        <ApiUsageDashboard
            isOrgAdmin={isOrgAdmin}
            showBalance={showBalance}
            showAutoTopUp={showAutoTopUp}
            isChatBilled={isChatBilled}
        />
    );
};

const getMetric = (label: string) => screen.getAllByText(label)[0].parentElement?.textContent;
const getMembersSection = () => screen.getByText('Member usage').closest('section') as HTMLElement;
const selectPeriod = (label: string) => {
    fireEvent.click(screen.getByLabelText('Usage period'));
    fireEvent.click(within(screen.getByTestId('select-list')).getByText(label));
};
const exportCsv = async () => {
    const createObjectURL = vi.fn((_: Blob) => 'blob:usage');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
    return (await createObjectURL.mock.calls[0][0].text()).split('\n');
};

describe('ApiUsageDashboard outside the balance amount', () => {
    it('shows the usage metrics for the last 30 days', () => {
        setup();

        expect(useApiUsageSummary).toHaveBeenCalledWith('self');
        expect(getMetric('Balance used')).toBe('Balance used7.5 creditsEstimated spend');
        expect(getMetric('Input tokens')).toBe('Input tokens3.5Muncached500.0kcachedPrompts and context');
        expect(getMetric('Output tokens')).toBe('Output tokens3.0MModel responses');
        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute('data-days', '30');
        expect(screen.getByRole('group', { name: 'lumo-max' })).toHaveTextContent('4.5 credits');
        expect(screen.getByRole('group', { name: 'lumo-lite' }).textContent).toMatch(
            /Uncached input1\.5M.*Cached input500\.0k/
        );
    });

    it('swatches the uncached and cached input figures in a neutral colour, cached hatched', () => {
        setup();

        expect(screen.getByText('uncached').style.getPropertyValue('--swatch')).toBe(fillColorVariable('neutral'));
        expect(screen.getByText('cached').style.getPropertyValue('--swatch')).toBe(fillColorVariable('neutral'));
        expect(screen.getByText('uncached')).toHaveClass('api-usage-swatch');
        expect(screen.getByText('uncached')).not.toHaveClass('api-usage-swatch--hatched');
        expect(screen.getByText('cached')).toHaveClass('api-usage-swatch', 'api-usage-swatch--hatched');
    });

    it('says the chart shows daily usage by source and token type, in UTC days', () => {
        setup();

        expect(screen.getByText('Daily usage by source and token type')).toBeInTheDocument();
        expect(screen.getByText('Days are in UTC.')).toBeInTheDocument();
    });

    it('puts the source and model filters above the usage cards', () => {
        setup({ isChatBilled: true });

        for (const filter of ['Filter token usage by source', 'Filter token usage by model']) {
            expect(
                screen
                    .getByRole('group', { name: filter })
                    .compareDocumentPosition(screen.getAllByText('Balance used')[0])
            ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        }
    });

    it('charts and lists by source the uncached input, cached input and output of the selected source', () => {
        setup({ isChatBilled: true });
        const legend = () => document.querySelector('.api-usage-chart-legend')?.textContent;

        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute(
            'data-series',
            'apiUncachedInputTokens,apiCachedInputTokens,apiOutputTokens,chatUncachedInputTokens,chatCachedInputTokens,chatOutputTokens'
        );
        expect(legend()).toBe('APIUncached inputCached inputOutputChatUncached inputCached inputOutput');

        fireEvent.click(screen.getByRole('button', { name: 'Chat' }));

        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute(
            'data-series',
            'chatUncachedInputTokens,chatCachedInputTokens,chatOutputTokens'
        );
        expect(legend()).toBe('ChatUncached inputCached inputOutput');
    });

    it('updates the usage for the selected period', () => {
        setup();

        selectPeriod('Last 7 days');

        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute('data-days', '7');
        expect(getMetric('Balance used')).toBe('Balance used3 creditsEstimated spend');

        selectPeriod('Previous 30 days');

        expect(getMetric('Balance used')).toBe('Balance used10 creditsEstimated spend');
    });

    it('charts only the selected model', () => {
        setup();

        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));

        expect(screen.getByTestId('token-usage-chart')).toHaveTextContent('2000000');
    });

    it('charts only the selected source, chat being every client but the API', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [
                    ...usageRows,
                    usageRow('day-89', 'lumo-lite', 600_000, 100_000, 0, 'frontend'),
                    usageRow('day-88', 'lumo-lite', 100_000, 100_000, 0, 'lumo_mail'),
                ],
            },
        });

        expect(screen.getByTestId('token-usage-chart')).toHaveTextContent('4700000');

        fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
        expect(screen.getByTestId('token-usage-chart').textContent).toBe('700000');

        fireEvent.click(screen.getByRole('button', { name: 'API' }));
        expect(screen.getByTestId('token-usage-chart')).toHaveTextContent('4000000');
    });

    it('charts the chat usage of the selected model only', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [
                    ...usageRows,
                    usageRow('day-89', 'lumo-lite', 600_000, 0, 0, 'frontend'),
                    usageRow('day-87', 'lumo-max', 50_000, 0, 0, 'scribe'),
                ],
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));
        fireEvent.click(screen.getByRole('button', { name: 'Chat' }));

        expect(screen.getByTestId('token-usage-chart').textContent?.replace(/\s+/g, ' ')).toMatch(/^50000$/);
    });

    it('adds the API and chat input and output tokens, without splitting them by source', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [...usageRows, usageRow('day-89', 'lumo-lite', 700_000, 200_000, 0, 'frontend')],
            },
        });

        expect(getMetric('Input tokens')).toBe('Input tokens4.2Muncached500.0kcachedPrompts and context');
        expect(getMetric('Output tokens')).toBe('Output tokens3.2MModel responses');
    });

    it('scopes the usage cards to the selected source and model', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [...usageRows, usageRow('day-89', 'lumo-lite', 700_000, 200_000, 2_000_000, 'frontend')],
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'Chat' }));

        expect(getMetric('Balance used')).toBe('Balance used2 creditsEstimated spend');
        expect(getMetric('Input tokens')).toBe('Input tokens700.0kuncached0cachedPrompts and context');
        expect(getMetric('Output tokens')).toBe('Output tokens200.0kModel responses');

        fireEvent.click(screen.getByRole('button', { name: 'API' }));
        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));

        expect(getMetric('Balance used')).toBe('Balance used4.5 creditsEstimated spend');
        expect(getMetric('Input tokens')).toBe('Input tokens2.0Muncached0cachedPrompts and context');
        expect(getMetric('Output tokens')).toBe('Output tokens1.0MModel responses');
    });

    it('shows only the selected model’s usage', () => {
        setup();

        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));

        expect(screen.queryByRole('group', { name: 'lumo-lite' })).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'lumo-max' }).textContent).toMatch(
            /Uncached input2\.0M.*Balance used4\.5 credits/
        );
    });

    it('says above the usage cards that a model filter leaves some chat usage out of them, and counts the rest', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [
                    ...usageRows,
                    usageRow('day-89', 'lumo-chat-internal', 700_000, 0, 0, 'frontend'),
                    usageRow('day-89', 'lumo-max', 300_000, 0, 0, 'frontend'),
                ],
            },
        });
        const note =
            "Some chat usage isn't broken down by model, so it's left out of the figures below. Select All models to include it.";

        expect(screen.queryByText(note)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));

        expect(screen.getByText(note).compareDocumentPosition(screen.getAllByText('Balance used')[0])).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
        expect(getMetric('Input tokens')).toBe('Input tokens2.3Muncached0cachedPrompts and context');
    });

    it('counts only the selected source in the model usage', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [...usageRows, usageRow('day-89', 'lumo-lite', 700_000, 0, 2_000_000, 'frontend')],
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'API' }));
        expect(screen.getByRole('group', { name: 'lumo-lite' }).textContent).toMatch(
            /Uncached input1\.5M.*Balance used3 credits/
        );

        fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
        expect(screen.getByRole('group', { name: 'lumo-lite' }).textContent).toMatch(
            /Uncached input700\.0k.*Balance used2 credits/
        );
    });

    it('shows no chat when the plan does not bill it and there is no chat usage', () => {
        setup();

        expect(screen.queryByRole('button', { name: 'Chat' })).not.toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Filter token usage by source' })).not.toBeInTheDocument();
        expect(screen.getByTestId('token-usage-chart')).toHaveAttribute(
            'data-series',
            'apiUncachedInputTokens,apiCachedInputTokens,apiOutputTokens'
        );
    });

    it('keeps chat shown for chat usage outside the selected period', () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [...usageRows, usageRow('day-40', 'lumo-lite', 100_000, 0, 0, 'frontend')],
            },
        });

        expect(screen.getByRole('button', { name: 'Chat' })).toBeInTheDocument();
    });

    it('shows chat at zero when the plan bills it, before any chat usage', () => {
        setup({ isChatBilled: true });

        expect(screen.getByRole('button', { name: 'Chat' })).toBeInTheDocument();
        expect(screen.getByTestId('token-usage-chart').getAttribute('data-series')).toContain('chatOutputTokens');
    });

    it('leaves a model with no known price out of the balance used', () => {
        setup();
        const pricedBalanceUsed = getMetric('Balance used');
        cleanup();
        setup({ usage: { rows: [...usageRows, usageRow('day-89', 'lumo-next', 1, 1, null)] } });

        expect(getMetric('Balance used')).toBe(pricedBalanceUsed);
        expect(getMetric('Balance used')).not.toContain('Not priced yet');
    });

    it('does not price the balance used when none of the usage has a known price', () => {
        setup({ usage: { rows: [usageRow('day-89', 'lumo-next', 1, 1, null)] } });

        expect(getMetric('Balance used')).toBe('Balance usedNot priced yetEstimated spend');
    });

    it('shows zero usage, not the first-request hint, for a period without usage', () => {
        setup({ usage: { rows: [usageRow('day-40', 'lumo-lite', 9_000_000, 0, 10_000_000)] } });

        expect(screen.queryByText('No API usage yet')).not.toBeInTheDocument();
        expect(getMetric('Balance used')).toBe('Balance used0 creditsEstimated spend');
    });

    it('shows the first-request hint when there is no usage at all', () => {
        setup({ usage: { rows: [] } });

        expect(screen.getByText('No API usage yet')).toBeInTheDocument();
    });

    it('shows the usage loading', () => {
        setup({ usage: { isLoading: true, rows: [] } });

        expect(screen.getByText('Loading usage…')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    });

    it('says when the usage could not be loaded', () => {
        setup({ usage: { error: true } });

        expect(screen.getByText('Could not load usage.')).toBeInTheDocument();
        expect(screen.queryByText('No API usage yet')).not.toBeInTheDocument();
    });

    it('reads the organization usage for an organization admin', () => {
        setup({ isOrgAdmin: true });

        expect(useApiUsageSummary).toHaveBeenCalledWith('organization');
    });

    it('shows an organization member only their own usage', () => {
        setup({ showBalance: false });

        expect(useApiUsageSummary).toHaveBeenCalledWith('self');
    });

    it('exports the usage as CSV', async () => {
        setup();

        expect(await exportCsv()).toEqual([
            '"date","source","model","input_tokens","input_cached_tokens","output_tokens","credits_used"',
            '"day-80","api","lumo-max","2000000","0","1000000","4.500000"',
            '"day-89","api","lumo-lite","2000000","500000","2000000","3.000000"',
        ]);
    });

    it('exports only the usage of the selected source and model', async () => {
        setup({
            usage: {
                billedClientTypes: chatClientTypes,
                rows: [...usageRows, usageRow('day-89', 'lumo-lite', 700_000, 0, 0, 'frontend')],
            },
        });

        fireEvent.click(screen.getByRole('button', { name: 'API' }));
        fireEvent.click(screen.getByRole('button', { name: 'lumo-lite' }));

        expect(await exportCsv()).toEqual([
            '"date","source","model","input_tokens","input_cached_tokens","output_tokens","credits_used"',
            '"day-89","api","lumo-lite","2000000","500000","2000000","3.000000"',
        ]);
    });

    it('does not export when the selected model has no usage', () => {
        setup({ usage: { rows: [usageRows[0]] } });

        fireEvent.click(screen.getByRole('button', { name: 'lumo-max' }));

        expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    });

    it('opens the credits modal from Top up balance', () => {
        setup();

        expect(screen.queryByText('Credits modal')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Top up balance' }));

        expect(screen.getByText('Credits modal')).toBeInTheDocument();
    });

    it('opens the balance settings from Manage', async () => {
        setup({ creditResponse: Promise.resolve(MOCK_LUMO_CREDIT_RESPONSE), showAutoTopUp: true });

        fireEvent.click(await screen.findByRole('button', { name: 'Manage automatic top-up and spending limit' }));

        expect(screen.getByText('Balance settings')).toBeInTheDocument();
    });

    it('shows each member’s usage over the selected period to an organization admin', () => {
        setup({ isOrgAdmin: true });

        expect(screen.getByText('Member usage')).toBeInTheDocument();
        expect(useApiUsageMembers).toHaveBeenLastCalledWith('day-60', 'day-89');
        expect(screen.getByText('Alice').closest('article')).toHaveTextContent('Admin');
        expect(screen.getByText('Alice').closest('article')).toHaveTextContent('1.2M');
        expect(screen.getByText('Alice').closest('article')).toHaveTextContent('Balance used1 credit');
        expect(screen.getByText('Bob').closest('article')).toHaveTextContent('Member');
        expect(screen.getByText('Former and disabled members')).toBeInTheDocument();

        selectPeriod('Last 7 days');

        expect(useApiUsageMembers).toHaveBeenLastCalledWith('day-83', 'day-89');
    });

    it('shows and changes each current member’s API access', () => {
        setup({ isOrgAdmin: true });

        expect(screen.getByLabelText('Toggle API access for Alice')).toBeChecked();
        expect(screen.getByLabelText('Toggle API access for Bob')).not.toBeChecked();
        expect(screen.getByLabelText('Toggle API access for Bob')).toBeEnabled();
        expect(screen.queryByLabelText('Toggle API access for Former and disabled members')).not.toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('Toggle API access for Bob'));

        expect(setApiAccess).toHaveBeenCalledWith('member-bob', true);

        fireEvent.click(screen.getByLabelText('Toggle API access for Alice'));

        expect(setApiAccess).toHaveBeenCalledWith('member-alice', false);
    });

    it('turns API access on or off for everyone at once', () => {
        setup({ isOrgAdmin: true });

        const everyone = screen.getByLabelText('Toggle API access for everyone');
        expect(everyone).not.toBeChecked();

        fireEvent.click(everyone);

        expect(setApiAccessForEveryone).toHaveBeenCalledWith(true);
    });

    it('shows API access as on for everyone when every member has it', () => {
        setup({
            isOrgAdmin: true,
            apiAccess: { enabledByMemberId: { 'member-alice': true, 'member-bob': true } },
        });

        fireEvent.click(screen.getByLabelText('Toggle API access for everyone'));

        expect(setApiAccessForEveryone).toHaveBeenCalledWith(false);
    });

    it('shows API access as on for everyone when only an invited member has it off', () => {
        setup({
            isOrgAdmin: true,
            members: [organizationMembers[0], { ...organizationMembers[1], State: MEMBER_STATE.STATUS_INVITED }],
        });

        expect(screen.getByLabelText('Toggle API access for everyone')).toBeChecked();
    });

    it('disables API access for everyone when the organization has the Lumo API off', () => {
        setup({ isOrgAdmin: true, isOrganizationApiEnabled: false });

        const everyone = screen.getByLabelText('Toggle API access for everyone');
        expect(everyone).toBeDisabled();
        expect(everyone.closest('[title]')).toHaveAttribute(
            'title',
            'The Lumo API is turned off for your organization.'
        );
        expect(everyone).not.toBeChecked();
        expect(screen.getByLabelText('Toggle API access for Alice')).not.toBeChecked();
    });

    it.each([
        [
            'the organization has the Lumo API off',
            { isOrganizationApiEnabled: false },
            'The Lumo API is turned off for your organization.',
        ],
        [
            'the member has not accepted the invitation',
            {
                members: [{ ...organizationMembers[0], State: MEMBER_STATE.STATUS_INVITED }, organizationMembers[1]],
            },
            "Pending invitation. Can't use the Lumo API until they accept.",
        ],
        [
            'the organization has the Lumo API off and the member has not accepted the invitation',
            {
                isOrganizationApiEnabled: false,
                members: [{ ...organizationMembers[0], State: MEMBER_STATE.STATUS_INVITED }, organizationMembers[1]],
            },
            'The Lumo API is turned off for your organization.',
        ],
        [
            'it could not be loaded',
            { apiAccess: { error: true, enabledByMemberId: {} } },
            'API access could not be loaded.',
        ],
    ])('disables API access when %s', (_, options, hint) => {
        setup({ isOrgAdmin: true, ...options });

        const accessToggle = screen.getByLabelText('Toggle API access for Alice');
        expect(accessToggle).toBeDisabled();
        expect(accessToggle.closest('[title]')).toHaveAttribute('title', hint);
    });

    it('shows a member’s usage per model on demand', () => {
        setup({ isOrgAdmin: true });
        const alice = screen.getByText('Alice').closest('article') as HTMLElement;
        const details = screen.getByRole('button', { name: 'Show usage details for Alice' });

        expect(details).toHaveAttribute('aria-expanded', 'false');
        expect(within(alice).queryByRole('group', { name: 'lumo-lite' })).not.toBeInTheDocument();

        fireEvent.click(details);

        expect(details).toHaveAttribute('aria-expanded', 'true');
        const liteUsage = within(alice).getByRole('group', { name: 'lumo-lite' });
        expect(liteUsage.textContent?.replace(/\s+/g, ' ')).toMatch(
            /Uncached input600\.0k.*Cached input200\.0k.*Output25\.0k.*Balance used1 credit(?!s)/
        );
        expect(within(alice).getByRole('group', { name: 'lumo-max' })).toHaveTextContent('Not priced yet');

        fireEvent.click(details);

        expect(within(alice).queryByRole('group', { name: 'lumo-lite' })).not.toBeInTheDocument();
    });

    it('offers usage per model only for a member who used a model', () => {
        setup({ isOrgAdmin: true });

        expect(screen.getByRole('button', { name: 'Show usage details for Alice' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Show usage details for Bob' })).toBeDisabled();
    });

    it('closes a member’s usage per model when the member no longer has any', () => {
        setup({ isOrgAdmin: true });
        const details = screen.getByRole('button', { name: 'Show usage details for Alice' });
        fireEvent.click(details);
        (useApiUsageMembers as Mock).mockReturnValue({
            rows: memberUsageRows.map((row) => ({ ...row, Usage: [] })),
            isLoading: false,
            error: false,
        });

        selectPeriod('Last 7 days');

        expect(details).toHaveAttribute('aria-expanded', 'false');
        expect(
            within(screen.getByText('Alice').closest('article') as HTMLElement).queryByRole('group', {
                name: 'lumo-lite',
            })
        ).not.toBeInTheDocument();
    });

    it('disables API access for a member whose access is not known', () => {
        setup({ isOrgAdmin: true, apiAccess: { enabledByMemberId: {} } });

        expect(screen.getByLabelText('Toggle API access for Alice')).toBeDisabled();
    });

    it('keeps the API access toggle busy until the change is saved', async () => {
        let resolveSave: () => void = () => {};
        setup({ isOrgAdmin: true });
        setApiAccess.mockReturnValueOnce(new Promise<void>((resolve) => (resolveSave = resolve)));

        fireEvent.click(screen.getByLabelText('Toggle API access for Bob'));

        expect(screen.getByLabelText('Toggle API access for Bob')).toBeDisabled();
        await act(async () => resolveSave());
        expect(screen.getByLabelText('Toggle API access for Bob')).toBeEnabled();
    });

    it('disables API access for everyone until the members’ access is loaded', () => {
        setup({ isOrgAdmin: true, apiAccess: { enabledByMemberId: {} } });

        expect(screen.getByLabelText('Toggle API access for everyone')).toBeDisabled();
    });

    it('keeps API access for everyone busy until the change is saved', async () => {
        let resolveSave: () => void = () => {};
        setup({ isOrgAdmin: true });
        setApiAccessForEveryone.mockReturnValueOnce(new Promise<void>((resolve) => (resolveSave = resolve)));

        fireEvent.click(screen.getByLabelText('Toggle API access for everyone'));

        expect(screen.getByLabelText('Toggle API access for everyone')).toBeDisabled();
        await act(async () => resolveSave());
        expect(screen.getByLabelText('Toggle API access for everyone')).toBeEnabled();
    });

    it('waits for the organization before showing member usage', () => {
        setup({ isOrgAdmin: true, isLoadingOrganization: true });

        expect(within(getMembersSection()).getByText('Loading usage…')).toBeInTheDocument();
        expect(screen.queryByText(/The Lumo API is turned off/)).not.toBeInTheDocument();
    });

    it('filters the members by name', () => {
        setup({ isOrgAdmin: true });

        fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'bo' } });

        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
        expect(screen.getByText('Bob')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'nobody' } });

        expect(screen.getByText('No members match your search.')).toBeInTheDocument();
        expect(screen.queryByText('No member usage yet')).not.toBeInTheDocument();
    });

    it('shows that member usage is loading, until the organization members are loaded too', () => {
        setup({ isOrgAdmin: true, isLoadingMembers: true });

        expect(within(getMembersSection()).getByText('Loading usage…')).toBeInTheDocument();
        expect(screen.queryByText('Unknown member')).not.toBeInTheDocument();
    });

    it.each([
        { billedClientTypes: ['api', 'frontend'], balanceUsed: '1.25 credits' },
        { billedClientTypes: ['api'], balanceUsed: '0 credits' },
    ])(
        'counts a member’s chat in the balance used only when chat is billed ($billedClientTypes)',
        ({ billedClientTypes, balanceUsed }) => {
            setup({
                isOrgAdmin: true,
                usage: { billedClientTypes },
                memberUsage: {
                    rows: [
                        {
                            MemberID: 'member-bob',
                            Totals: noTotals,
                            Usage: [modelUsage('lumo-max', 500_000, 0, 1_250_000, 'frontend')],
                        },
                    ],
                },
            });

            expect(screen.getByText('Bob').closest('article')).toHaveTextContent(`Balance used${balanceUsed}`);
        }
    );

    it('shows that member usage is loading until the usage summary is loaded', () => {
        setup({ isOrgAdmin: true, usage: { isLoading: true, rows: [] } });

        expect(within(getMembersSection()).getByText('Loading usage…')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    });

    it('says the member usage could not be loaded when the usage summary failed', () => {
        setup({ isOrgAdmin: true, usage: { error: true, rows: [] } });

        expect(within(getMembersSection()).getByText('Could not load usage.')).toBeInTheDocument();
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    });

    it('says when the member usage could not be loaded', () => {
        setup({ isOrgAdmin: true, memberUsage: { error: true, rows: [] } });

        expect(within(getMembersSection()).getByText('Could not load usage.')).toBeInTheDocument();
    });

    it('lists every member, at zero, so their API access can be changed before they use the API', () => {
        setup({ isOrgAdmin: true, memberUsage: { rows: [] } });

        expect(screen.getByText('Alice').closest('article')).toHaveTextContent('0 credits');
        expect(screen.getByLabelText('Toggle API access for Bob')).toBeEnabled();
        expect(screen.queryByText('No member usage yet')).not.toBeInTheDocument();
    });

    it('says when there is no member and no usage', () => {
        setup({ isOrgAdmin: true, memberUsage: { rows: [] }, members: [] });

        expect(screen.getByText('No member usage yet')).toBeInTheDocument();
        expect(screen.queryByText('No members match your search.')).not.toBeInTheDocument();
    });

    it('hides the member usage from a non-admin', () => {
        setup();

        expect(screen.queryByText('Member usage')).not.toBeInTheDocument();
    });
});
