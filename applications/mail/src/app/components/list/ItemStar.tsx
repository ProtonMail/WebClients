import type { MouseEvent } from 'react';
import { memo, useMemo } from 'react';

import { c } from 'ttag';

import { Kbd } from '@proton/atoms/Kbd/Kbd';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useLoading from '@proton/hooks/useLoading';
import { IcStar } from '@proton/icons/icons/IcStar';
import { IcStarFilled } from '@proton/icons/icons/IcStarFilled';
import type { IconSize } from '@proton/icons/types';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { isElementMessage, isInDeletedFolder, isStarred as testIsStarred } from '../../helpers/elements';
import { APPLY_LOCATION_TYPES } from '../../hooks/actions/applyLocation/interface';
import { useApplyLocation } from '../../hooks/actions/applyLocation/useApplyLocation';
import type { Element } from '../../models/element';
import { SOURCE_ACTION } from './list-telemetry/useListTelemetry';

interface Props {
    element?: Element;
    labelID: string;
    size?: IconSize;
}

const ItemStar = ({ element, size, labelID }: Props) => {
    const [loading, withLoading] = useLoading();
    const { applyLocation } = useApplyLocation();
    const [{ Shortcuts }] = useMailSettings();
    const isRetentionPoliciesEnabled = useFlag('DataRetentionPolicy');

    const isStarred = testIsStarred(element || ({} as Element));

    const title = isElementMessage(element)
        ? isStarred
            ? c('Alt').t`Unstar message`
            : c('Alt').t`Star message`
        : isStarred
          ? c('Alt').t`Unstar conversation`
          : c('Alt').t`Star conversation`;

    const tooltipTitle = useMemo(
        () =>
            Shortcuts ? (
                <>
                    {title}
                    <br />
                    <Kbd shortcut="*" />
                </>
            ) : (
                title
            ),
        [Shortcuts, title]
    );

    const buttonTxt = isElementMessage(element) ? c('Alt').t`Star message` : c('Alt').t`Star conversation`;

    const handleClick = async (event: MouseEvent) => {
        event.stopPropagation();

        if (loading) {
            return;
        }

        void withLoading(
            applyLocation({
                type: APPLY_LOCATION_TYPES.STAR,
                removeLabel: isStarred,
                elements: [element || ({} as Element)],
                destinationLabelID: MAILBOX_LABEL_IDS.STARRED,
                showSuccessNotification: false,
                sourceAction: SOURCE_ACTION.ITEM_STAR,
            })
        );
    };

    if (isInDeletedFolder(isRetentionPoliciesEnabled, labelID)) {
        return null;
    }

    return (
        <Tooltip title={tooltipTitle}>
            <button
                data-testid={`item-star-${isStarred}`}
                type="button"
                className={clsx([
                    'starbutton relative item-star flex stop-propagation',
                    isStarred && 'starbutton--is-starred',
                ])}
                onClick={handleClick}
                aria-pressed={isStarred}
            >
                {isStarred ? <IcStarFilled size={size} /> : <IcStar size={size} />}
                <span className="sr-only">{buttonTxt}</span>
            </button>
        </Tooltip>
    );
};

export default memo(ItemStar);
