import { useState } from 'react';

import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMembers } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { EMPTY_ORG_PERMISSIONS } from '@proton/account/userPermissions';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Input } from '@proton/atoms/Input/Input';
import { Toggle } from '@proton/atoms/Toggle/Toggle';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableRow from '@proton/components/components/table/TableRow';
import { getUsersPageAvailability } from '@proton/console/organization/getUsersPageAvailability';
import useLoading from '@proton/hooks/useLoading';
import {
    type ApiMemberUsage,
    filterMembersBySearch,
    getApiMemberUsage,
    getCostLabel,
    getPeriodDates,
    isApiAccessOnForEveryone,
} from '@proton/lumo-usage/apiUsage';
import { estimateCharacters, isLumoApiUsage, isTranslateUsage } from '@proton/lumo-usage/productUsage';
import type { UsageMemberRow } from '@proton/lumo-usage/usage';
import { formatTokenCount } from '@proton/lumo-usage/usageFormat';
import { useApiMemberAccess } from '@proton/lumo-usage/useApiMemberAccess';
import { useApiUsageMembers } from '@proton/lumo-usage/useApiUsageMembers';
import type { useApiUsageSummary } from '@proton/lumo-usage/useApiUsageSummary';

import { type ApiUsageApp, getShowsCharacters } from './apiUsageApp';

/** Keeps the usage of this page's product: Translate's calls on Translate's page, the Lumo API's own on Lumo's */
const filterMemberRowsByApp = (rows: UsageMemberRow[], app: ApiUsageApp) =>
    rows.map((row) => ({
        ...row,
        Usage: row.Usage.filter(getShowsCharacters(app) ? isTranslateUsage : isLumoApiUsage),
    }));

const AccessToggle = ({
    id,
    checked,
    disabled,
    hint,
    label,
    onChange,
}: {
    id: string;
    checked: boolean;
    disabled: boolean;
    hint: string | undefined;
    label: string;
    onChange: (enabled: boolean) => Promise<void>;
}) => {
    const [loading, withLoading] = useLoading();
    return (
        <span title={hint}>
            <Toggle
                id={id}
                checked={checked}
                disabled={disabled}
                loading={loading}
                onChange={() => withLoading(onChange(!checked))}
                aria-label={label}
            />
        </span>
    );
};

/** For organization admins: each member's API usage over the last 30 days, and who may use the API */
const ApiMembersSection = ({ app, summary }: { app: ApiUsageApp; summary: ReturnType<typeof useApiUsageSummary> }) => {
    const [organizationMembers = [], isLoadingMembers] = useMembers();
    const periodDates = getPeriodDates(summary.dates, 'last-30-days');
    const usage = useApiUsageMembers(periodDates[0], periodDates.at(-1));
    const memberAccess = useApiMemberAccess();
    const [search, setSearch] = useState('');
    const [organization] = useOrganization();
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const [{ permissions }] = useUserPermissions();
    // "Add user" leads to the users page, which settings only shows to an active multi-user organization
    // and to someone allowed to read its users: without that, the link would land on a redirect.
    const canOpenUsersPage = getUsersPageAvailability({
        organization,
        entitlements,
        permissions: permissions ?? EMPTY_ORG_PERMISSIONS,
    }).users;

    const showsCharacters = getShowsCharacters(app);
    const members = getApiMemberUsage(
        filterMemberRowsByApp(usage.rows, app),
        organizationMembers,
        summary.billedClientTypes
    );
    const { enabledByMemberId, hint: accessHint } = memberAccess;
    const isOnForEveryone = isApiAccessOnForEveryone(members, enabledByMemberId);
    const isLoading = summary.isLoading || usage.isLoading || isLoadingMembers || memberAccess.isLoadingOrganization;
    const usageLabel = showsCharacters ? c('Label').t`Characters` : c('Label').t`Tokens`;
    const labels = [c('Label').t`Member`, usageLabel, c('Label').t`Credits used`, c('Label').t`API access`];

    const getUsageValue = (member: ApiMemberUsage) =>
        formatTokenCount(showsCharacters ? estimateCharacters(member.totalTokens) : member.totalTokens);

    const getList = () => {
        if (isLoading) {
            return <p className="m-0 color-weak">{c('collider_2025: Info').t`Loading usage…`}</p>;
        }
        if (usage.error || summary.error) {
            return <p className="m-0 color-danger">{c('collider_2025: Error').t`Could not load usage.`}</p>;
        }
        const matchingMembers = filterMembersBySearch(members, search);
        if (matchingMembers.length === 0) {
            return <p className="m-0 color-weak">{c('collider_2025: Info').t`No members match your search.`}</p>;
        }
        return (
            <Table responsive="cards">
                <TableHeader cells={labels} />
                <TableBody colSpan={labels.length}>
                    {matchingMembers.map((member) => {
                        const enabled = enabledByMemberId[member.id];
                        const hint = accessHint ?? member.accessUnavailableReason;
                        return (
                            <TableRow
                                key={member.id}
                                labels={labels}
                                cells={[
                                    <div className="flex flex-column">
                                        <span className="text-semibold text-ellipsis">{member.name}</span>
                                        <span className="text-sm color-weak text-ellipsis">
                                            {member.emails[0] ?? member.role}
                                        </span>
                                    </div>,
                                    getUsageValue(member),
                                    getCostLabel(member.cost),
                                    member.isCurrentMember ? (
                                        <AccessToggle
                                            id={`api-access-${member.id}`}
                                            checked={!!enabled}
                                            disabled={enabled === undefined || hint !== undefined}
                                            hint={hint}
                                            label={c('collider_2025: Action').t`Toggle API access for ${member.name}`}
                                            onChange={(value) => memberAccess.setApiAccess(member.id, value)}
                                        />
                                    ) : (
                                        '–'
                                    ),
                                ]}
                            />
                        );
                    })}
                </TableBody>
            </Table>
        );
    };

    return (
        <>
            <DashboardGridSectionHeader
                title={c('Title').t`Members`}
                subtitle={
                    showsCharacters
                        ? c('Info')
                              .t`Characters translated and credits used by each member in the last 30 days, and who can use the API. Characters are estimated from the tokens billed.`
                        : c('Info')
                              .t`Tokens and credits used by each member in the last 30 days, and who can use the API.`
                }
            />
            <DashboardCard>
                <DashboardCardContent>
                    <div className="flex flex-wrap items-center gap-4 mb-4">
                        <label
                            className="flex flex-nowrap items-center gap-2"
                            htmlFor="api-access-everyone"
                            title={accessHint}
                        >
                            <AccessToggle
                                id="api-access-everyone"
                                checked={isOnForEveryone}
                                disabled={accessHint !== undefined || Object.keys(enabledByMemberId).length === 0}
                                hint={accessHint}
                                label={c('collider_2025: Action').t`Toggle API access for everyone`}
                                onChange={memberAccess.setApiAccessForEveryone}
                            />
                            <span>{c('collider_2025: Label').t`API access for everyone`}</span>
                        </label>
                        <Input
                            type="search"
                            value={search}
                            onValue={setSearch}
                            placeholder={c('collider_2025: Placeholder').t`Search members`}
                            aria-label={c('collider_2025: Label').t`Search members`}
                            className="flex-1 max-w-custom"
                            style={{ '--max-w-custom': '20em' }}
                        />
                        {canOpenUsersPage && (
                            <ButtonLike as={SettingsLink} path="/users-addresses" shape="outline">
                                {c('collider_2025: Action').t`Add user`}
                            </ButtonLike>
                        )}
                    </div>
                    {getList()}
                </DashboardCardContent>
            </DashboardCard>
        </>
    );
};

export default ApiMembersSection;
