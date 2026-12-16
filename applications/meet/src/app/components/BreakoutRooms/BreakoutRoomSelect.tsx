import { type ReactNode, type Ref, useId } from 'react';

import { c } from 'ttag';

import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';

interface Props {
    participantName: string;
    roomLabels: string[];
    value: number | null;
    onChange: (roomIndex: number | null) => void;
    disabled?: boolean;
    labelRef?: Ref<HTMLLabelElement>;
    children?: ReactNode;
}

export const BreakoutRoomSelect = ({
    participantName,
    roomLabels,
    value,
    onChange,
    disabled,
    labelRef,
    children,
}: Props) => {
    const id = useId();
    const labelId = `${id}-label`;

    return (
        <div className="flex flex-nowrap items-center justify-space-between gap-2 py-1">
            <label
                ref={labelRef}
                htmlFor={id}
                id={labelId}
                className="flex-1 min-w-0 text-ellipsis"
                title={participantName}
            >
                {participantName}
            </label>
            <SelectTwo<number | null>
                id={id}
                aria-labelledby={labelId}
                className="w-custom shrink-0"
                style={{ '--w-custom': '9rem' }}
                fullWidth={false}
                value={value}
                disabled={disabled}
                onValue={onChange}
            >
                {[
                    <Option key="main" value={null} title={c('Label').t`Main room`} />,
                    ...roomLabels.map((label, index) => <Option key={index} value={index} title={label} />),
                ]}
            </SelectTwo>
            {children}
        </div>
    );
};
