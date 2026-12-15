import type { ReactNode } from 'react';

import { c, msgid } from 'ttag';

import { LastChanged } from '@proton/account-recovery/recovery/LastChanged';
import { getFormattedAccessibleAtDate } from '@proton/account/delegatedAccess/emergencyContact/date';
import { ContactCell } from '@proton/account/delegatedAccess/shared/ContactCell';
import {
    type OutgoingDelegatedAccessProviderValue,
    useOutgoingController,
} from '@proton/account/delegatedAccess/shared/OutgoingDelegatedAccessProvider';
import { getMetaOutgoingDelegatedAccess } from '@proton/account/delegatedAccess/shared/outgoing/helper';
import type { MetaIncomingDelegatedAccess } from '@proton/account/delegatedAccess/shared/outgoing/interface';
import { useHasSentinelRecoveryRules } from '@proton/account/recovery/sentinelHooks';
import { Banner } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import { Loader } from '@proton/atoms/Loader/Loader';
import { Pill } from '@proton/atoms/Pill/Pill';
import DropdownActions from '@proton/components/components/dropdown/DropdownActions';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableHeaderCell from '@proton/components/components/table/TableHeaderCell';
import TableRow from '@proton/components/components/table/TableRow';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import { DelegatedAccessStateEnum } from '@proton/shared/lib/interfaces/DelegatedAccess';
import isTruthy from '@proton/utils/isTruthy';

import {
    OutgoingLockedDataWarning,
    useShouldShowLockedDataWarning,
} from '../../shared/outgoing/OutgoingLockedDataWarning';

type ItemValue = OutgoingDelegatedAccessProviderValue['outgoingDelegatedAccess']['recoveryContacts']['items'][0];

interface OutgoingItemProps {
    labels: string[];
    value: ItemValue;
    notify: OutgoingDelegatedAccessProviderValue['notify'];
    meta: MetaIncomingDelegatedAccess;
}

const getStatusCell = ({
    value: {
        parsedOutgoingDelegatedAccess: { isDisabled, recoverableAtDate },

        outgoingDelegatedAccess,
    },
    meta: { canRecoverStep2 },
}: Pick<OutgoingItemProps, 'value' | 'meta'>) => {
    if (canRecoverStep2) {
        const formattedTime = getFormattedAccessibleAtDate(recoverableAtDate);
        return (
            <div className="flex items-center justify-start gap-1">
                <Pill color="#164616" backgroundColor="#C9E9C9" rounded="rounded-sm" className="text-semibold">
                    {c('emergency_access').t`Approved request`}
                </Pill>
                {formattedTime}
            </div>
        );
    }
    if (outgoingDelegatedAccess.State === DelegatedAccessStateEnum.Recoverable) {
        return (
            <Pill color="#5C3700" backgroundColor="#F5D4A2" rounded="rounded-sm" className="text-semibold">
                {c('emergency_access').t`Pending request`}
            </Pill>
        );
    }
    if (isDisabled) {
        return (
            <Pill color="#5C5958" backgroundColor="#E5E4E1" rounded="rounded-sm" className="text-semibold">
                {c('emergency_access').t`Disabled`}
            </Pill>
        );
    }
};

const OutgoingItem = ({
    notify,
    labels,
    value,
    value: {
        parsedOutgoingDelegatedAccess: { contact, createdAtDate },
        loading,
    },
    meta,
    meta: { canReEnable, canDelete, canRecoverStep1, canRecoverStep2 },
}: OutgoingItemProps) => {
    const statusCell = getStatusCell({ value, meta });
    const hasStatusCell = Boolean(statusCell);

    return (
        <TableRow labels={labels}>
            <TableCell colSpan={hasStatusCell ? undefined : 2}>
                <ContactCell {...contact} createdAtDate={createdAtDate} />
            </TableCell>
            {hasStatusCell && <TableCell>{statusCell}</TableCell>}
            <TableCell>
                <div className="inline-flex">
                    <DropdownActions
                        list={[
                            canRecoverStep1 && {
                                text: c('emergency_access').t`Send recovery request`,
                                onClick: () => notify({ type: 'recover', value }),
                                loading: loading.recover,
                            },
                            canRecoverStep2 && {
                                text: c('emergency_access').t`Recover data`,
                                onClick: () => notify({ type: 'recover-token', value }),
                                loading: loading.recoverToken,
                            },
                            canReEnable && {
                                text: c('emergency_access').t`Enable`,
                                onClick: () => notify({ type: 'enable-recovery-contact', value }),
                                loading: loading.enable,
                            },
                            canDelete && {
                                text: c('Action').t`Remove`,
                                onClick: () => notify({ type: 'delete-recovery-contact', value }),
                            },
                        ].filter(isTruthy)}
                        size="small"
                    />
                </div>
            </TableCell>
        </TableRow>
    );
};

const OutgoingTable = ({ controller }: { controller: OutgoingDelegatedAccessProviderValue }) => {
    const headerCells = [
        { title: c('Title').t`Name`, className: 'w-1/3' },
        { title: c('Title').t`Status`, className: 'w-1/3' },
        { title: c('Title').t`Actions` },
    ];
    const labels = headerCells.map((column) => column.title);

    return (
        <Table
            hasActions
            responsive="stacked"
            className="mb-0"
            lastRowNoBorder
            noInlinePadding
            data-testid="outgoing-recovery-contact-table"
        >
            <TableHeader className="sr-only">
                <TableRow>
                    {headerCells.map(({ title, className }) => (
                        <TableHeaderCell key={title} className={className}>
                            {title}
                        </TableHeaderCell>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody loading={controller.outgoingDelegatedAccess.loading} colSpan={3}>
                {controller.outgoingDelegatedAccess.recoveryContacts.items.map((value) => {
                    const meta = getMetaOutgoingDelegatedAccess({
                        // `now` doesn't matter for recovery contacts, use 0
                        now: 0,
                        value,
                        hasKeysToReactivate: controller.outgoingDelegatedAccess.hasKeysToReactivate,
                    });
                    return (
                        <OutgoingItem
                            key={value.outgoingDelegatedAccess.DelegatedAccessID}
                            labels={labels}
                            value={value}
                            meta={meta}
                            notify={controller.notify}
                        />
                    );
                })}
            </TableBody>
        </Table>
    );
};

export const OutgoingRecoveryContactSettings = ({
    userHasNoAccountRecoveryMethodSet,
    passwordResetOptionRequiredWarning,
}: {
    userHasNoAccountRecoveryMethodSet: boolean;
    passwordResetOptionRequiredWarning?: ReactNode;
}) => {
    const controller = useOutgoingController();
    const [{ hasSentinelRecoveryRules }] = useHasSentinelRecoveryRules();
    const showLockedDataWarning = useShouldShowLockedDataWarning();

    if (!controller.outgoingDelegatedAccess.isAvailable) {
        return null;
    }

    const limit = controller.outgoingDelegatedAccess.recoveryContacts.limit;
    const canAddRecoveryContact =
        controller.outgoingDelegatedAccess.recoveryContacts.hasAccess &&
        !controller.outgoingDelegatedAccess.recoveryContacts.hasReachedLimit;
    // Non-sentinel users need to have a recovery method
    const addRecoveryContactDisabled = userHasNoAccountRecoveryMethodSet && !hasSentinelRecoveryRules;
    const addRecoveryContact = () => {
        controller.notify({ type: 'add', value: 'recovery-contact' });
    };

    if (controller.outgoingDelegatedAccess.loading) {
        return <Loader />;
    }

    return (
        <>
            {canAddRecoveryContact &&
                userHasNoAccountRecoveryMethodSet &&
                !hasSentinelRecoveryRules &&
                controller.outgoingDelegatedAccess.recoveryContacts.items.length === 0 && (
                    <DashboardCard>{passwordResetOptionRequiredWarning}</DashboardCard>
                )}

            {canAddRecoveryContact && showLockedDataWarning && (
                <OutgoingLockedDataWarning
                    title={c('emergency_access').t`Recover your data before adding a new contact.`}
                    description={c('emergency_access')
                        .t`Your data is still locked from a password reset. A contact added now won't be able to restore it.`}
                    addContactDisabled={addRecoveryContactDisabled}
                    onAddContact={addRecoveryContact}
                />
            )}

            {canAddRecoveryContact && !showLockedDataWarning && (
                <div>
                    <Button
                        disabled={addRecoveryContactDisabled}
                        color="norm"
                        className="inline-flex gap-2 items-center"
                        onClick={addRecoveryContact}
                    >
                        <IcPlus className="shrink-0" />
                        {c('emergency_access').t`Add recovery contact`}
                    </Button>
                </div>
            )}

            {controller.outgoingDelegatedAccess.recoveryContacts.items.length > 0 && (
                <DashboardCard>
                    {passwordResetOptionRequiredWarning}
                    <DashboardCardContent>
                        <h3 className="text-semibold text-rg mb-3">{c('emergency_access')
                            .t`Your recovery contacts`}</h3>
                        {controller.outgoingDelegatedAccess.recoveryContacts.hasReachedLimit && (
                            <Banner variant="info">
                                {c('emergency_access').ngettext(
                                    msgid`Maximum of ${limit} contact reached. To change, remove a contact and add a new one.`,
                                    `Maximum of ${limit} contacts reached. To change, remove a contact and add a new one.`,
                                    limit
                                )}
                            </Banner>
                        )}
                        <OutgoingTable controller={controller} />
                    </DashboardCardContent>
                </DashboardCard>
            )}
            <LastChanged
                className="block mt-2"
                date={controller.outgoingDelegatedAccess.recoveryContacts.lastModifiedTime}
                data-testid="account:recovery:recovery-contacts:last-changed-date"
            />
        </>
    );
};
