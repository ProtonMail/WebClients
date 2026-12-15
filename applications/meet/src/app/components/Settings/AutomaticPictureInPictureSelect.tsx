import { useRef } from 'react';

import { c } from 'ttag';

import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import DropdownCaret from '@proton/components/components/dropdown/DropdownCaret';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import type { AutomaticPictureInPicture } from '@proton/meet/store/slices/settings';
import { selectMeetSettings, setAutomaticPictureInPicture } from '@proton/meet/store/slices/settings';
import clsx from '@proton/utils/clsx';

import { ConditionalTooltip } from '../../atoms/ConditionalTooltip/ConditionalTooltip';
import { OptionButton } from '../../atoms/OptionButton/OptionButton';

import './SettingSelect.scss';

const LABEL_ID = 'automatic-picture-in-picture-label';
const BUTTON_ID = 'automatic-picture-in-picture-button';
const REASON_ID = 'automatic-picture-in-picture-reason';

export const AutomaticPictureInPictureSelect = () => {
    const dispatch = useMeetDispatch();
    const { automaticPictureInPicture } = useMeetSelector(selectMeetSettings);
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);

    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const rowRef = useRef<HTMLDivElement>(null);

    const options: { value: AutomaticPictureInPicture; label: string }[] = [
        { value: 'never', label: c('Option').t`Never` },
        { value: 'tabSwitch', label: c('Option').t`When I switch tabs` },
        { value: 'screenShare', label: c('Option').t`When I share my screen` },
        { value: 'always', label: c('Option').t`Always` },
    ];
    const selectedOption = options.find((option) => option.value === automaticPictureInPicture);

    const handleSelect = (value: AutomaticPictureInPicture) => {
        close();
        dispatch(setAutomaticPictureInPicture(value));
    };

    const disabledReason = isLocalScreenShare
        ? c('Tooltip').t`Stop sharing your screen to change this setting`
        : undefined;

    return (
        <div
            ref={rowRef}
            className="setting-select-row flex items-center justify-space-between flex-nowrap gap-2 w-full"
        >
            <span
                id={LABEL_ID}
                className={clsx('text-rg shrink-0 max-w-full', isLocalScreenShare ? 'color-disabled' : 'color-norm')}
            >
                {c('Label').t`Automatic picture-in-picture`}
            </span>
            <ConditionalTooltip
                title={
                    disabledReason ? (
                        <>
                            {selectedOption?.label}
                            <br />
                            {disabledReason}
                        </>
                    ) : (
                        selectedOption?.label
                    )
                }
                describeChild={false}
            >
                <button
                    ref={anchorRef}
                    id={BUTTON_ID}
                    type="button"
                    className={clsx(
                        'flex items-center flex-nowrap max-w-full meet-font-weight',
                        isLocalScreenShare ? 'color-disabled' : 'color-weak'
                    )}
                    onClick={toggle}
                    disabled={isLocalScreenShare}
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    aria-labelledby={`${LABEL_ID} ${BUTTON_ID}`}
                    aria-describedby={disabledReason ? REASON_ID : undefined}
                >
                    <span className="text-ellipsis">{selectedOption?.label}</span>
                    <DropdownCaret className="setting-select-caret shrink-0 ml-1" isOpen={isOpen} />
                </button>
            </ConditionalTooltip>
            {disabledReason && (
                <span id={REASON_ID} className="sr-only">
                    {disabledReason}
                </span>
            )}
            <Dropdown
                anchorRef={rowRef}
                isOpen={isOpen}
                onClose={close}
                size={{ width: '21.5rem', maxWidth: '21.5rem' }}
                className="setting-select-dropdown rounded-xxl"
                originalPlacement="bottom-end"
            >
                {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
                <div role="listbox" aria-labelledby={LABEL_ID} className="flex flex-column flex-nowrap p-2">
                    {options.map((option) => {
                        const isSelected = option.value === automaticPictureInPicture;

                        return (
                            // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                            <OptionButton
                                key={option.value}
                                iconOnTheRight
                                showIcon={isSelected}
                                Icon={IcCheckmark}
                                label={option.label}
                                onClick={() => handleSelect(option.value)}
                                className={clsx('setting-select-option', isSelected && 'is-selected')}
                                // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- aria-selected is set by OptionButton from ariaSelected
                                role="option"
                                ariaSelected={isSelected}
                            />
                        );
                    })}
                </div>
            </Dropdown>
        </div>
    );
};
