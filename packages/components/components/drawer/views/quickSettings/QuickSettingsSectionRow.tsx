import type { ComponentPropsWithRef, ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

import './QuickSettingsSectionRow.scss';

interface Props {
    label: string;
    labelProps?: ComponentPropsWithRef<'label'>;
    labelInfo?: ReactNode;
    labelAdditionnalInfo?: ReactNode;
    action: ReactNode;
    ellipsisOnText?: boolean;
    isNgc?: boolean;
    hasBottomBorder?: boolean;
    className?: string;
}

const QuickSettingsSectionRow = ({
    label,
    labelProps,
    labelInfo,
    labelAdditionnalInfo,
    action,
    ellipsisOnText = true,
    isNgc,
    hasBottomBorder = true,
    className,
}: Props) => {
    const labelContent = (
        <>
            <span className={clsx('flex-1 text-left', ellipsisOnText && 'text-ellipsis')}>{label}</span>
            {labelInfo}
        </>
    );

    return (
        <label
            className={clsx(
                'quickSettingsSectionRow flex flex-nowrap justify-space-between items-center gap-2 w-full',
                isNgc && 'px-4',
                isNgc && hasBottomBorder && 'border-bottom',
                className
            )}
            {...labelProps}
        >
            <span className="flex items-center gap-2">
                {labelAdditionnalInfo ? (
                    <span className="flex flex-column gap-1 flex-nowrap">
                        <span className="flex items-center gap-2">{labelContent}</span>
                        {labelAdditionnalInfo}
                    </span>
                ) : (
                    labelContent
                )}
            </span>
            <span className="quickSettingsSectionRow-action shrink-0">{action}</span>
        </label>
    );
};

export default QuickSettingsSectionRow;
