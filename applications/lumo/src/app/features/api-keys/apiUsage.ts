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

const filterBilledUsage = (usage: UsageEntry[], billedClientTypes: string[]) =>
    usage.filter(({ ClientType }) => billedClientTypes.includes(ClientType));

export const toUsageRows = (days: UsageDay[]): UsageRow[] =>
    days.flatMap((day) => day.Usage.map((entry) => ({ ...entry, Date: day.Date })));

export const getUsageRows = (days: UsageDay[], clientTypes: BilledClientType[]): UsageRow[] => {
    const billedClientTypes = getBilledClientTypes(clientTypes);
    return toUsageRows(days).filter(({ ClientType }) => billedClientTypes.includes(ClientType));
};

export const shouldShowChatUsage = (isChatBilled: boolean, rows: UsageRow[]) =>
    isChatBilled || filterRowsBySource(rows, 'chat').length > 0;

const CREDIT_MICROS = 1_000_000;

/** Unpriced rows (legacy internal model IDs) are left out; null only when usage exists and none of it is priced. */
const sumCostMicros = (rows: UsageEntry[]) => {
    const isUnpriced = rows.length > 0 && rows.every((row) => row.CostMicros === null);
    return isUnpriced ? null : rows.reduce((sum, row) => sum + (row.CostMicros ?? 0), 0);
};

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

const getMemberName = (member: Member | undefined) => {
    if (!member) {
        return c('collider_2025: Label').t`Former and disabled members`;
    }
    return member.Name || c('collider_2025: Label').t`Unknown member`;
};

const getMemberRole = (member: Member | undefined) => {
    if (!member) {
        return c('collider_2025: Info').t`No longer active in the organization`;
    }
    return member.Role === MEMBER_ROLE.ORGANIZATION_ADMIN
        ? c('collider_2025: Label').t`Admin`
        : c('collider_2025: Label').t`Member`;
};

const getAccessUnavailableReason = (member: Member | undefined) => {
    if (getIsMemberInvited(member)) {
        return c('collider_2025: Info').t`Pending invitation. Can't use the ${LUMO_APP_NAME} API until they accept.`;
    }
    return undefined;
};

type MemberUsageRow = Pick<UsageMemberRow, 'MemberID' | 'Usage'>;

const getIdleMemberRows = (rows: MemberUsageRow[], members: Member[]): MemberUsageRow[] =>
    members
        .filter(({ ID }) => !rows.some(({ MemberID }) => MemberID === ID))
        .map(({ ID }) => ({ MemberID: ID, Usage: [] }));

const getPriceListIndex = (model: string) => {
    const index = API_TOKEN_PRICING_MODEL_IDS.indexOf(model as ApiTokenPricingModelId);
    return index === -1 ? API_TOKEN_PRICING_MODEL_IDS.length : index;
};

export const getUsageByModel = (usage: UsageEntry[]) =>
    [...new Set(usage.map(({ Model }) => Model))]
        .sort((a, b) => getPriceListIndex(a) - getPriceListIndex(b))
        .map((model) => getModelUsage(usage, model));

/** Usage of disabled, unknown or former members goes into one `MemberID: null` row, whether or not the API already merged it. */
const mergeFormerMemberRows = (rows: MemberUsageRow[], members: Member[]): MemberUsageRow[] => {
    const isCurrent = ({ MemberID }: MemberUsageRow) => members.some(({ ID }) => ID === MemberID);
    const formerUsage = rows.filter((row) => !isCurrent(row)).flatMap(({ Usage }) => Usage);
    return [...rows.filter(isCurrent), ...(formerUsage.length > 0 ? [{ MemberID: null, Usage: formerUsage }] : [])];
};

export const getApiMemberUsage = (
    rows: UsageMemberRow[],
    allMembers: Member[],
    billedClientTypes: string[]
): ApiMemberUsage[] => {
    const members = allMembers.filter((member) => !getIsMemberDisabled(member));
    const billedRows = mergeFormerMemberRows(
        rows.map(({ MemberID, Usage }) => ({ MemberID, Usage: filterBilledUsage(Usage, billedClientTypes) })),
        members
    ).filter(({ Usage }) => Usage.length > 0);
    return [...billedRows, ...getIdleMemberRows(billedRows, members)].map(({ MemberID, Usage }) => {
        const member = members.find(({ ID }) => ID === MemberID);
        const { inputTokens, outputTokens, cost } = sumUsage(Usage);
        return {
            id: MemberID ?? 'former-members',
            name: getMemberName(member),
            role: getMemberRole(member),
            isCurrentMember: member !== undefined,
            emails: member?.Addresses?.map(({ Email }) => Email) ?? [],
            accessUnavailableReason: getAccessUnavailableReason(member),
            totalTokens: inputTokens + outputTokens,
            cost,
            models: getUsageByModel(Usage),
        };
    });
};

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
