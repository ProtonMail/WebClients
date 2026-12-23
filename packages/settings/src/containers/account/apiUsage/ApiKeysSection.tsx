import { useState } from 'react';

import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Prompt from '@proton/components/components/prompt/Prompt';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableRow from '@proton/components/components/table/TableRow';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { useLumoPlanState } from '@proton/lumo-plans/useLumoPlanState';
import {
    type TokenStatus,
    formatDate,
    getCreationDisabledNotice,
    getExpiryLabel,
    getNoSeatNotice,
    getTokenStatus,
} from '@proton/lumo-usage/apiKeysHelpers';
import { isLumoNativeMobileApp } from '@proton/lumo-usage/nativeMobileApp';
import type { PersonalAccessToken } from '@proton/lumo-usage/personalAccessToken';
import { usePersonalAccessTokens } from '@proton/lumo-usage/usePersonalAccessTokens';
import { LUMO_APP_NAME, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

import CreateApiKeyModal from './CreateApiKeyModal';
import { type ApiUsageApp, getShowsCharacters } from './apiUsageApp';

const STATUS_BADGES: Record<TokenStatus, { status: StatusBadgeStatus; getText: () => string }> = {
    active: { status: StatusBadgeStatus.Success, getText: () => c('collider_2025: Status').t`Active` },
    expiring: { status: StatusBadgeStatus.Warning, getText: () => c('collider_2025: Status').t`Expiring soon` },
    expired: { status: StatusBadgeStatus.Off, getText: () => c('collider_2025: Status').t`Expired` },
};

const getIntro = (app: ApiUsageApp) =>
    // The Translate API is part of the Lumo API, so it takes the same keys
    getShowsCharacters(app)
        ? c('Info')
              .t`Keys give your scripts and tools access to the ${LUMO_APP_NAME} API, the ${TRANSLATE_APP_NAME} API included. Each key is shown only once, when you create it.`
        : c('Info')
              .t`Keys give your scripts and tools access to the ${LUMO_APP_NAME} API. Each key is shown only once, when you create it.`;

/** The user's own API keys: creating, listing and deleting them */
const ApiKeysSection = ({ app, isOrganizationAdmin }: { app: ApiUsageApp; isOrganizationAdmin: boolean }) => {
    const [organization, isOrganizationLoading] = useOrganization();
    const { state: lumoPlan } = useLumoPlanState({ isNativeMobileApp: isLumoNativeMobileApp() });
    const { tokens, isLoading, deletingIds, deleteToken, reload } = usePersonalAccessTokens();
    const [createModalProps, setCreateModalOpen, renderCreateModal] = useModalState();
    const [tokenToDelete, setTokenToDelete] = useState<PersonalAccessToken>();

    const isCreationDisabled = !!organization?.Settings?.PersonalAccessTokenCreationDisabled;
    const hasLumoPlus = !!lumoPlan?.hasLumoPlus;
    const canCreate = !!lumoPlan && !isOrganizationLoading && hasLumoPlus && !isCreationDisabled;

    const getNotice = () => {
        if (!lumoPlan || isOrganizationLoading) {
            return undefined;
        }
        if (!hasLumoPlus) {
            return getNoSeatNotice(isOrganizationAdmin);
        }
        if (isCreationDisabled) {
            return getCreationDisabledNotice(isOrganizationAdmin);
        }
        return undefined;
    };
    const notice = getNotice();

    const getList = () => {
        if (isLoading) {
            return (
                <DashboardCardContent>
                    <p className="m-0 color-weak">{c('Info').t`Loading API keys…`}</p>
                </DashboardCardContent>
            );
        }
        if (tokens.length === 0) {
            return (
                <DashboardCardContent>
                    <p className="m-0 color-weak">{c('collider_2025: Title').t`No API keys yet`}</p>
                </DashboardCardContent>
            );
        }
        return (
            // The card has no padding of its own: the cells carry it, also once rows stack
            <Table {...getSettingsCardTableProps()} hasActions>
                <TableHeader
                    cells={[c('Label').t`Name`, c('Label').t`Status`, c('Label').t`Created`, c('Label').t`Expires`, '']}
                />
                <TableBody colSpan={5}>
                    {tokens.map((token) => {
                        const status = getTokenStatus(token.ExpireTime);
                        const badge = STATUS_BADGES[status];
                        return (
                            <TableRow
                                key={token.PersonalAccessTokenID}
                                labels={[
                                    c('Label').t`Name`,
                                    c('Label').t`Status`,
                                    c('Label').t`Created`,
                                    c('Label').t`Expires`,
                                    '',
                                ]}
                                cells={[
                                    <Tooltip title={token.Name}>
                                        <span className="block text-semibold text-ellipsis">{token.Name}</span>
                                    </Tooltip>,
                                    <StatusBadge status={badge.status} text={badge.getText()} />,
                                    formatDate(token.CreateTime),
                                    getExpiryLabel(token.ExpireTime),
                                    <Button
                                        size="small"
                                        shape="outline"
                                        color="danger"
                                        loading={deletingIds.has(token.PersonalAccessTokenID)}
                                        onClick={() => setTokenToDelete(token)}
                                        aria-label={c('Action').t`Delete ${token.Name}`}
                                    >
                                        {c('Action').t`Delete`}
                                    </Button>,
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
                title={c('Title').t`API keys`}
                subtitle={getIntro(app)}
                cta={
                    canCreate && (
                        <Button color="norm" className="shrink-0" onClick={() => setCreateModalOpen(true)}>
                            {c('Action').t`Create API key`}
                        </Button>
                    )
                }
            />
            <DashboardCard>
                {notice && (
                    <DashboardCardContent className="border-bottom border-weak">
                        <p className="m-0 color-weak">{notice}</p>
                    </DashboardCardContent>
                )}
                {getList()}
            </DashboardCard>

            {renderCreateModal && <CreateApiKeyModal {...createModalProps} onCreated={reload} />}
            {tokenToDelete && (
                <Prompt
                    open
                    onClose={() => setTokenToDelete(undefined)}
                    title={c('collider_2025: Title').t`Delete API key?`}
                    buttons={[
                        <Button
                            color="danger"
                            onClick={() => {
                                void deleteToken(tokenToDelete.PersonalAccessTokenID);
                                setTokenToDelete(undefined);
                            }}
                        >
                            {c('Action').t`Delete key`}
                        </Button>,
                        <Button onClick={() => setTokenToDelete(undefined)}>{c('Action').t`Cancel`}</Button>,
                    ]}
                >
                    <p className="m-0">
                        {
                            // translator: ${tokenToDelete.Name} is the name of the API key being deleted.
                            c('collider_2025: Info')
                                .t`"${tokenToDelete.Name}" will stop working immediately. This cannot be undone.`
                        }
                    </p>
                </Prompt>
            )}
        </>
    );
};

export default ApiKeysSection;
