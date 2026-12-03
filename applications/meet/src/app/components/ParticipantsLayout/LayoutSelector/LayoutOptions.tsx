import { c } from 'ttag';

import clsx from '@proton/utils/clsx';

import { OptionButton, type OptionButtonProps } from '../../../atoms/OptionButton/OptionButton';
import type { LayoutOption } from './useLayoutOptions';

interface Props extends Pick<OptionButtonProps, 'size'> {
    options: LayoutOption[];
    onClose: () => void;
    className: string;
}

export const LayoutOptions = ({ options, onClose, className, size }: Props) => (
    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div role="listbox" aria-label={c('Aria').t`Layouts`} className={clsx('flex flex-column', className)}>
        {options.map(({ key, label, Icon, isSelected, onSelect }) => (
            // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
            <OptionButton
                key={key}
                label={label}
                LabelIcon={Icon}
                showIcon={isSelected}
                // oxlint-disable-next-line jsx-a11y/role-has-required-aria-props -- aria-selected is set by OptionButton from ariaSelected
                role="option"
                ariaSelected={isSelected}
                variant="menu"
                size={size}
                onClick={() => {
                    onSelect();
                    onClose();
                }}
            />
        ))}
    </div>
);
