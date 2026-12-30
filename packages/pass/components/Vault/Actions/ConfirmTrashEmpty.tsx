import type { FC } from 'react';
import { useSelector } from 'react-redux';

import { c, msgid } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';

import { selectTrashedAliasCount } from '../../../store/selectors/alias';
import { selectHasTrashedSharedItems } from '../../../store/selectors/shared';
import { ConfirmationPrompt, type ConfirmationPromptHandles } from '../../Confirmation/ConfirmationPrompt';

export const ConfirmTrashEmpty: FC<ConfirmationPromptHandles> = ({ onCancel, onConfirm }) => {
    const aliasCount = useSelector(selectTrashedAliasCount);
    const hasSharedItems = useSelector(selectHasTrashedSharedItems);

    return (
        <ConfirmationPrompt
            danger
            onCancel={onCancel}
            onConfirm={onConfirm}
            title={c('Title').t`Permanently remove all items?`}
            confirmText={c('Action').t`Delete all`}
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

                    <span>
                        {c('Warning')
                            .t`All your trashed items will be permanently deleted. You cannot undo this action.`}
                    </span>
                </div>
            }
        />
    );
};
