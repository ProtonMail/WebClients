import { type FC, useEffect, useMemo } from 'react';

import { c, msgid } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import noop from '@proton/utils/noop';

import { useMemoSelector } from '../../../hooks/useMemoSelector';
import { getBulkSelectionCount } from '../../../lib/items/item.utils';
import { selectBulkHasSecureLinks, selectBulkHasSharedItems } from '../../../store/selectors/bulk';
import { selectFolder } from '../../../store/selectors/folders';
import type { BulkSelectionDTO } from '../../../types/data/items.dto';
import type { MaybeNull } from '../../../types/utils';
import { useBulkSelectionAliasCount } from '../../Bulk/BulkSelectionState';
import { ConfirmationPrompt, type ConfirmationPromptHandles } from '../../Confirmation/ConfirmationPrompt';
import { WithVault } from '../../Vault/WithVault';

export const ConfirmTrashManyItems: FC<ConfirmationPromptHandles & { selected: BulkSelectionDTO }> = ({
    selected,
    onCancel,
    onConfirm,
}) => {
    const trashedItemsCount = getBulkSelectionCount(selected);
    const aliasCount = useBulkSelectionAliasCount();

    return (
        <ConfirmationPrompt
            danger
            onCancel={onCancel}
            onConfirm={onConfirm}
            title={c('Title').ngettext(
                msgid`Move ${trashedItemsCount} item to trash?`,
                `Move ${trashedItemsCount} items to trash?`,
                trashedItemsCount
            )}
            message={
                <div className="flex gap-y-4">
                    {aliasCount > 0 && (
                        <Banner className="mb-4" variant="danger">
                            {c('Warning').t`Aliases in trash will continue forwarding emails.`}
                        </Banner>
                    )}

                    {c('Warning').ngettext(
                        msgid`Are you sure you want to move ${trashedItemsCount} item to trash?`,
                        `Are you sure you want to move ${trashedItemsCount} items to trash?`,
                        trashedItemsCount
                    )}
                </div>
            }
        />
    );
};

export const ConfirmMoveManyItems: FC<
    ConfirmationPromptHandles & {
        selected: BulkSelectionDTO;
        targetShareId: string;
        targetFolderId?: MaybeNull<string>;
    }
> = ({ selected, targetShareId, targetFolderId, onCancel, onConfirm }) => {
    /** Don't show warning if moving to a different folder in the same vault (sharing unaffected).
     * Future TODO: change this when folder sharing is implemented */
    const crossVault = useMemo(
        () => Object.fromEntries(Object.entries(selected).filter(([shareId]) => shareId !== targetShareId)),
        [selected, targetShareId]
    );

    const hasSecureLinks = useMemoSelector(selectBulkHasSecureLinks, [crossVault]);
    const hasSharedItems = useMemoSelector(selectBulkHasSharedItems, [crossVault]);
    const folder = useMemoSelector(selectFolder, [targetShareId, targetFolderId ?? '']);
    const count = getBulkSelectionCount(selected);

    /** Auto-confirm on mount if no warnings should
     * be shown in the confirmation prompt */
    const autoConfirm = !(hasSecureLinks || hasSharedItems);
    useEffect(autoConfirm ? onConfirm : noop, []);

    return (
        !autoConfirm && (
            <WithVault shareId={targetShareId} onFallback={onCancel}>
                {({ content: { name: vaultName } }) => {
                    const target = folder ? `${vaultName} > ${folder.name}` : vaultName;

                    return (
                        <ConfirmationPrompt
                            onConfirm={onConfirm}
                            onCancel={onCancel}
                            title={c('Title').ngettext(
                                msgid`Move ${count} item to ${target}`,
                                `Move ${count} items to ${target}`,
                                count
                            )}
                            message={
                                <div className="flex gap-y-4">
                                    {hasSharedItems && (
                                        <Banner variant="danger">
                                            {c('Warning')
                                                .t`Some items are currently shared. Moving them to another vault will remove access for all other users.`}
                                        </Banner>
                                    )}

                                    {hasSecureLinks &&
                                        c('Bulk action info').ngettext(
                                            msgid`Moving an item to another vault will erase its secure links.`,
                                            `Moving items to another vault will erase their secure links.`,
                                            count
                                        )}
                                </div>
                            }
                        />
                    );
                }}
            </WithVault>
        )
    );
};

export const ConfirmDeleteManyItems: FC<ConfirmationPromptHandles & { selected: BulkSelectionDTO }> = ({
    selected,
    onConfirm,
    onCancel,
}) => {
    const deletedItemsCount = getBulkSelectionCount(selected);
    const aliasCount = useBulkSelectionAliasCount();
    const hasSharedItems = useMemoSelector(selectBulkHasSharedItems, [selected]);

    return (
        <ConfirmationPrompt
            danger
            onCancel={onCancel}
            onConfirm={onConfirm}
            title={c('Title').ngettext(
                msgid`Delete ${deletedItemsCount} item?`,
                `Delete ${deletedItemsCount} items?`,
                deletedItemsCount
            )}
            message={
                <div className="flex gap-y-4">
                    {hasSharedItems && (
                        <Banner variant="danger">
                            {c('Warning')
                                .t`Some items are currently shared. Deleting them will remove access for all other users.`}
                        </Banner>
                    )}

                    {aliasCount > 0 && (
                        <Banner variant="danger">
                            {c('Title').ngettext(
                                msgid`You’re about to permanently delete ${aliasCount} alias.`,
                                `You’re about to permanently delete ${aliasCount} aliases.`,
                                aliasCount
                            )}{' '}
                            {c('Title').ngettext(
                                msgid`Please note that once deleted, the alias can't be restored.`,
                                `Please note that once once deleted, the aliases can't be restored.`,
                                aliasCount
                            )}
                        </Banner>
                    )}

                    {c('Warning').ngettext(
                        msgid`Are you sure you want to permanently delete ${deletedItemsCount} item?`,
                        `Are you sure you want to permanently delete ${deletedItemsCount} items?`,
                        deletedItemsCount
                    )}
                </div>
            }
            confirmText={c('Action').ngettext(
                msgid`Understood, I will never need it`,
                `Understood, I will never need them`,
                deletedItemsCount
            )}
        />
    );
};
