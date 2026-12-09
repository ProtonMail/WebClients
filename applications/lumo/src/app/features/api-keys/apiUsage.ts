import { c } from 'ttag';

import { LUMO_APP_NAME, MEMBER_ROLE } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { getIsMemberDisabled, getIsMemberInvited } from '@proton/shared/lib/keys/memberHelper';

import {
    type BilledClientType,
    type UsageDay,
    type UsageEntry,
    type UsageMemberRow,
    getInputTokens,
} from '../../remote/usage';
import {
    API_TOKEN_CREDITS_PER_MILLION,
    API_TOKEN_PRICING_MODEL_IDS,
    type ApiTokenPricingModelId,
    formatCredits,
} from '../api-docs/apiTokenPricing';

export type UsageRow = UsageEntry & { Date: string };

type ApiUsageTotals = {
    inputTokens: number;
    uncachedInputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    cost: number | null;
};

export type ApiModelUsage = {
    model: string;
    uncachedInputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    cost: number | null;
};

export type UsageSource = 'api' | 'chat';

const getUsageSource = (clientType: string): UsageSource => (clientType === 'api' ? 'api' : 'chat');

export const getUsageSourceLabel = (source: 'all' | UsageSource) =>
    ({
        all: c('collider_2025: Label').t`All sources`,
        api: c('collider_2025: Label').t`API`,
        chat: c('collider_2025: Label').t`Chat`,
    })[source];

export const filterRowsBySource = (rows: UsageRow[], source: 'all' | UsageSource) =>
    source === 'all' ? rows : rows.filter((row) => getUsageSource(row.ClientType) === source);

export const filterUsageRows = (rows: UsageRow[], source: 'all' | UsageSource, model: string) =>
    filterRowsBySource(model === 'all' ? rows : rows.filter((row) => row.Model === model), source);

/** Chat usage is recorded under internal model IDs, so a model filter hides it. */
export const isChatHiddenByModelFilter = (rows: UsageRow[], model: string, source: 'all' | UsageSource) =>
    model !== 'all' &&
    source !== 'api' &&
    filterRowsBySource(rows, 'chat').some((row) => !(row.Model in API_TOKEN_CREDITS_PER_MILLION));

export type UsagePeriod = 'last-7-days' | 'last-30-days' | 'previous-30-days' | 'last-90-days';

const PERIOD_DATE_SLICES: Record<UsagePeriod, [number, number?]> = {
    'last-7-days': [-7],
    'last-30-days': [-30],
    'previous-30-days': [-60, -30],
    'last-90-days': [-90],
};

export const getPeriodDates = (dates: string[], period: UsagePeriod) => dates.slice(...PERIOD_DATE_SLICES[period]);

export const getBilledClientTypes = (clientTypes: BilledClientType[]) =>
    clientTypes.filter(({ Billed }) => Billed).map(({ ClientType }) => ClientType);

const withBilledCost = (entry: UsageEntry, billedClientTypes: string[]): UsageEntry => ({
    ...entry,
    CostMicros: billedClientTypes.includes(entry.ClientType) ? entry.CostMicros : 0,
});

export const getUsageRows = (days: UsageDay[], clientTypes: BilledClientType[]): UsageRow[] => {
    const billedClientTypes = getBilledClientTypes(clientTypes);
    return days.flatMap((day) =>
        day.Usage.map((entry) => ({ ...withBilledCost(entry, billedClientTypes), Date: day.Date }))
    );
};

const CREDIT_MICROS = 1_000_000;

const sumCostMicros = (rows: UsageEntry[]) =>
    rows.reduce<number | null>(
        (sum, row) => (sum === null || row.CostMicros === null ? null : sum + row.CostMicros),
        0
    );

export const sumUsage = (rows: UsageEntry[]): ApiUsageTotals => {
    const costMicros = sumCostMicros(rows);
    return {
        inputTokens: rows.reduce((sum, row) => sum + getInputTokens(row), 0),
        uncachedInputTokens: rows.reduce((sum, row) => sum + row.InputTokens, 0),
        cachedInputTokens: rows.reduce((sum, row) => sum + (row.CachedInputTokens ?? 0), 0),
        outputTokens: rows.reduce((sum, row) => sum + row.OutputTokens, 0),
        cost: costMicros === null ? null : costMicros / CREDIT_MICROS,
    };
};

export const getModelUsage = (usage: UsageEntry[], model: string): ApiModelUsage => {
    const { uncachedInputTokens, cachedInputTokens, outputTokens, cost } = sumUsage(
        usage.filter((entry) => entry.Model === model)
    );
    return { model, uncachedInputTokens, cachedInputTokens, outputTokens, cost };
};

export const getShownModelUsage = (rows: UsageRow[], selectedModel: 'all' | ApiTokenPricingModelId) =>
    (selectedModel === 'all' ? API_TOKEN_PRICING_MODEL_IDS : [selectedModel]).map((model) =>
        getModelUsage(rows, model)
    );

export const getAverageDailySpend = (rows: UsageRow[], dayCount: number) =>
    dayCount === 0 ? 0 : rows.reduce((sum, row) => sum + (row.CostMicros ?? 0), 0) / CREDIT_MICROS / dayCount;

export const getSourceUsageDays = (rows: UsageRow[], dates: string[]) =>
    dates.map((date) => {
        const dayRows = rows.filter((row) => row.Date === date);
        const api = sumUsage(filterRowsBySource(dayRows, 'api'));
        const chat = sumUsage(filterRowsBySource(dayRows, 'chat'));
        return {
            date,
            apiUncachedInputTokens: api.uncachedInputTokens,
            apiCachedInputTokens: api.cachedInputTokens,
            apiOutputTokens: api.outputTokens,
            chatUncachedInputTokens: chat.uncachedInputTokens,
            chatCachedInputTokens: chat.cachedInputTokens,
            chatOutputTokens: chat.outputTokens,
            cost: sumUsage(dayRows).cost,
        };
    });

const escapeCsvValue = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;

const getUsageCsvLines = (rows: UsageRow[], date: string, source: UsageSource) => {
    const groupRows = filterRowsBySource(rows, source).filter((row) => row.Date === date);
    return [...new Set(groupRows.map(({ Model }) => Model))].map((model) => {
        const { inputTokens, cachedInputTokens, outputTokens, cost } = sumUsage(
            groupRows.filter((row) => row.Model === model)
        );
        return [date, source, model, inputTokens, cachedInputTokens, outputTokens, cost?.toFixed(6) ?? ''];
    });
};

export const getUsageCsv = (rows: UsageRow[], dates: string[]) =>
    [
        ['date', 'source', 'model', 'input_tokens', 'input_cached_tokens', 'output_tokens', 'credits_used'],
        ...dates.flatMap((date) => [...getUsageCsvLines(rows, date, 'api'), ...getUsageCsvLines(rows, date, 'chat')]),
    ]
        .map((line) => line.map(escapeCsvValue).join(','))
        .join('\n');

export type ApiMemberUsage = {
    id: string;
    name: string;
    role: string;
    isCurrentMember: boolean;
    emails: string[];
    accessUnavailableReason: string | undefined;
    totalTokens: number;
    cost: number | null;
    models: ApiModelUsage[];
};

const toCredits = (costMicros: number | null) => (costMicros === null ? null : costMicros / CREDIT_MICROS);

const getMemberName = (memberId: string | null, member: Member | undefined) => {
    if (memberId === null) {
        return c('collider_2025: Label').t`Former members`;
    }
    return member?.Name || c('collider_2025: Label').t`Unknown member`;
};

const getMemberRole = (memberId: string | null, member: Member | undefined) => {
    if (memberId === null) {
        return c('collider_2025: Info').t`No longer in the organization`;
    }
    if (!member) {
        return '';
    }
    return member.Role === MEMBER_ROLE.ORGANIZATION_ADMIN
        ? c('collider_2025: Label').t`Admin`
        : c('collider_2025: Label').t`Member`;
};

const getAccessUnavailableReason = (member: Member | undefined) => {
    if (getIsMemberInvited(member)) {
        return c('collider_2025: Info').t`Pending invitation. Can't use the ${LUMO_APP_NAME} API until they accept.`;
    }
    if (getIsMemberDisabled(member)) {
        return c('collider_2025: Info').t`Inactive. Can't use the ${LUMO_APP_NAME} API.`;
    }
    return undefined;
};

const NO_USAGE: UsageMemberRow['Totals'] = {
    TokensIn: 0,
    TokensInCached: 0,
    TokensGenerated: 0,
    ApiCalls: 0,
    CostMicros: 0,
};

const getIdleMemberRows = (rows: UsageMemberRow[], members: Member[]): UsageMemberRow[] =>
    members
        .filter(({ ID }) => !rows.some(({ MemberID }) => MemberID === ID))
        .map(({ ID }) => ({ MemberID: ID, Totals: NO_USAGE, Usage: [] }));

const getMemberModelUsage = (usage: UsageEntry[]) =>
    [...new Set(usage.map(({ Model }) => Model))].map((model) => getModelUsage(usage, model));

export const getApiMemberUsage = (
    rows: UsageMemberRow[],
    members: Member[],
    billedClientTypes: string[]
): ApiMemberUsage[] =>
    [...rows, ...getIdleMemberRows(rows, members)].map(({ MemberID, Totals, Usage }) => {
        const member = members.find(({ ID }) => ID === MemberID);
        const billedUsage = Usage.map((entry) => withBilledCost(entry, billedClientTypes));
        return {
            id: MemberID ?? 'former-members',
            name: getMemberName(MemberID, member),
            role: getMemberRole(MemberID, member),
            isCurrentMember: member !== undefined,
            emails: member?.Addresses?.map(({ Email }) => Email) ?? [],
            accessUnavailableReason: getAccessUnavailableReason(member),
            totalTokens: Totals.TokensIn + Totals.TokensInCached + Totals.TokensGenerated,
            cost: toCredits(sumCostMicros(billedUsage)),
            models: getMemberModelUsage(billedUsage),
        };
    });

export const filterMembersBySearch = (members: ApiMemberUsage[], search: string) =>
    members.filter((member) =>
        [member.name, ...member.emails].some((text) => text.toLowerCase().includes(search.toLowerCase()))
    );

export const getCostLabel = (cost: number | null) =>
    cost === null ? c('collider_2025: Info').t`Not priced yet` : formatCredits(cost);

export const isApiAccessOnForEveryone = (members: ApiMemberUsage[], enabledByMemberId: Record<string, boolean>) => {
    const accesses = members
        .filter(({ isCurrentMember, accessUnavailableReason }) => isCurrentMember && !accessUnavailableReason)
        .map(({ id }) => enabledByMemberId[id]);
    return accesses.length > 0 && accesses.every(Boolean);
};

export const getMemberApiAccess = (enabledByMemberId: Record<string, boolean>, isOrganizationApiEnabled: boolean) =>
    isOrganizationApiEnabled
        ? enabledByMemberId
        : Object.fromEntries(Object.keys(enabledByMemberId).map((memberId) => [memberId, false]));

export const getApiAccessHint = ({
    isOrganizationApiEnabled,
    error,
}: {
    isOrganizationApiEnabled: boolean;
    error: boolean;
}) => {
    if (!isOrganizationApiEnabled) {
        return c('collider_2025: Info').t`The ${LUMO_APP_NAME} API is turned off for your organization.`;
    }
    if (error) {
        return c('collider_2025: Error').t`API access could not be loaded.`;
    }
    return undefined;
};
