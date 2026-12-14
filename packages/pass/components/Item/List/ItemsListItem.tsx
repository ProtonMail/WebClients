import type { DragEvent, DragEventHandler, MouseEvent } from 'react';
import { memo } from 'react';
import { useSelector } from 'react-redux';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import Marks from '@proton/components/components/text/Marks';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcClock } from '@proton/icons/icons/IcClock';
import { IcPinAngledFilled } from '@proton/icons/icons/IcPinAngledFilled';
import { IcUsersFilled } from '@proton/icons/icons/IcUsersFilled';
import clsx from '@proton/utils/clsx';

import { useAccessExpiryLabel } from '../../../hooks/useAccessExpiryLabel';
import { useItemOptimisticState } from '../../../hooks/useItem';
import type { DraggableItem } from '../../../hooks/useItemDrag';
import { useItemLoading } from '../../../hooks/useItemLoading';
import { isDisabledAliasItem } from '../../../lib/items/item.predicates';
import { matchChunks } from '../../../lib/search/match-chunks';
import { isVaultShare } from '../../../lib/shares/share.predicates';
import { isWritableVault } from '../../../lib/vaults/vault.predicates';
import { selectShare } from '../../../store/selectors/shares';
import type { ItemRevision } from '../../../types/data/items';
import { IconBox } from '../../Layout/Icon/IconBox';
import { ItemIcon, ItemIconIndicators, SafeItemIcon } from '../../Layout/Icon/ItemIcon';
import { itemTypeToSubThemeClassName } from '../../Layout/Theme/types';
import { MaybeTooltip } from '../../Layout/Tooltip/MaybeTooltip';
import { VaultIcon } from '../../Vault/VaultIcon';
import { presentListItem } from './utils';

import './ItemsListItem.scss';

type Props = {
    active?: boolean;
    bulk?: boolean;
    draggable?: boolean;
    id: string;
    item: ItemRevision;
    search?: string;
    selected?: boolean;
    onDragEnd?: DragEventHandler;
    onDragStart?: (event: DragEvent, item: DraggableItem) => void;
    onSelect: (item: ItemRevision, metaKey: boolean) => void;
    onContextMenu?: (event: MouseEvent, item: ItemRevision) => void;
};

export const ItemsListItem = memo(
    ({
        id,
        bulk,
        item,
        active = false,
        search = '',
        draggable = false,
        selected,
        onDragStart,
        onDragEnd,
        onSelect,
        onContextMenu,
    }: Props) => {
        const { data, shareId, itemId } = item;
        const { heading, subheading } = presentListItem(item);

        const share = useSelector(selectShare(shareId));
        const { failed, optimistic } = useItemOptimisticState(shareId, itemId);
        const expiresIn = useAccessExpiryLabel(share);

        const loading = useItemLoading(item) || optimistic;
        const writable = (share && isWritableVault(share)) ?? false;
        const aliasDisabled = isDisabledAliasItem(item);
        const shared = Boolean(item.shareCount);
        const isVault = share && isVaultShare(share);

        const canDrag = draggable && !loading && !failed;

        return (
            <div className={clsx(bulk && 'px-1 py-0.5')}>
                <ButtonLike
                    as="a"
                    href="#"
                    id={id}
                    draggable={canDrag}
                    className={clsx([
                        'pass-item-list--item interactive-pseudo w-full',
                        bulk && 'pass-item-list--item-bulk',
                        bulk && selected && 'pass-item-list--item-bulk-selected',
                        bulk && (!writable || loading) && 'pointer-events-none opacity-50',
                        active && 'is-active',
                    ])}
                    color={failed ? 'warning' : 'weak'}
                    shape="ghost"
                    style={{ '--anime-opacity': loading ? '0.5' : '1' }}
                    onClick={(e) => {
                        e.preventDefault();
                        onSelect(item, e.ctrlKey || e.metaKey);
                    }}
                    onDragStart={(evt) => canDrag && onDragStart?.(evt, { ID: id })}
                    onDragEnd={onDragEnd}
                    onContextMenu={(evt) => onContextMenu?.(evt, item)}
                >
                    <div className={clsx('flex-nowrap flex w-full items-center', bulk ? 'px-2 py-1.5' : 'px-3 py-2')}>
                        <SafeItemIcon
                            item={item}
                            size={5}
                            className={clsx(
                                'mr-3 shrink-0 relative',
                                itemTypeToSubThemeClassName[data.type],
                                aliasDisabled && 'pass-item-icon--disabled'
                            )}
                            iconClassName={clsx(loading && 'opacity-50')}
                            renderIndicators={(size) => (
                                <>
                                    {bulk ? (
                                        <ItemIcon
                                            alt=""
                                            className={
                                                'ui-standard absolute bulk-select-check pass-item-list--checkmark'
                                            }
                                            icon={IcCheckmark}
                                            loadImage={false}
                                            normColor={false}
                                            pill
                                            size={5}
                                        />
                                    ) : (
                                        <ItemIconIndicators size={size} loading={loading} error={failed} />
                                    )}

                                    {item.pinned && (
                                        <IconBox
                                            size={2.5}
                                            mode="transparent"
                                            className={clsx(
                                                'pass-item-list--item--pin absolute bottom-custom right-custom flex items-center justify-center',
                                                itemTypeToSubThemeClassName[data.type]
                                            )}
                                            style={{ '--bottom-custom': '-6px', '--right-custom': '-6px' }}
                                        >
                                            <IcPinAngledFilled size={2.75} className="absolute inset-center" />
                                        </IconBox>
                                    )}
                                </>
                            )}
                        />

                        <div className={clsx('text-left', loading && !failed && 'opacity-50')}>
                            <span className="flex items-center gap-x-1 flex-nowrap">
                                {search && isVault && (
                                    <VaultIcon
                                        size={3}
                                        icon={share?.content.display.icon}
                                        className="color-weak shrink-0"
                                    />
                                )}
                                <span className="text-ellipsis">
                                    <Marks chunks={matchChunks(heading, search)}>{heading}</Marks>
                                </span>
                                {shared && <IcUsersFilled size={3.5} className="shrink-0" />}
                                {expiresIn && (
                                    <MaybeTooltip active title={expiresIn}>
                                        <IcClock size={3.5} className="shrink-0" />
                                    </MaybeTooltip>
                                )}
                            </span>
                            <div
                                className={clsx([
                                    'pass-item-list--subtitle block color-weak text-sm text-ellipsis',
                                    item.data.type === 'note' &&
                                        item.data.metadata.note.v.length === 0 &&
                                        'text-italic',
                                ])}
                            >
                                <Marks chunks={matchChunks(subheading, search)}>{subheading}</Marks>
                            </div>
                        </div>
                    </div>
                </ButtonLike>
            </div>
        );
    }
);

ItemsListItem.displayName = 'ItemsListItemMemo';
