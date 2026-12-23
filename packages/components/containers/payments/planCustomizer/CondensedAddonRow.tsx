import { type ReactElement, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import generateUID from '@proton/utils/generateUID';

import './CondensedAddonRow.scss';

interface CondensedAddonRowProps {
    icon: ReactElement;
    name: string;
    subtitle: string;
    price: ReactElement;
    description: string;
    onAdd: () => void;
    testId: string;
}

export const CondensedAddonRow = ({
    icon,
    name,
    subtitle,
    price,
    description,
    onAdd,
    testId,
}: CondensedAddonRowProps) => {
    const [open, setOpen] = useState(false);
    const [uid] = useState(() => generateUID('condensed-addon'));

    const label = c('Action').t`About ${name}`;
    const addLabel = c('Action').t`Add ${name}`;

    return (
        <div data-testid={testId}>
            <div className="flex flex-nowrap items-center gap-3">
                <span className="shrink-0 flex items-center justify-center rounded-lg bg-primary color-invert p-2">
                    {icon}
                </span>
                <span className="flex-1">
                    <strong className="block">{name}</strong>
                    <span className="text-sm color-weak">{subtitle}</span>
                </span>
                <span
                    className="condensed-addon-row-price shrink-0 text-right w-custom"
                    style={{ '--w-custom': '6em' }}
                >
                    {price}
                </span>
                <Button
                    shape="ghost"
                    size="small"
                    icon
                    pill
                    aria-expanded={open}
                    aria-controls={uid}
                    title={label}
                    onClick={() => setOpen((value) => !value)}
                >
                    <IcInfoCircle alt={label} />
                </Button>
                <Button
                    color="norm"
                    shape="outline"
                    className="shrink-0 flex items-center gap-1"
                    pill
                    aria-label={addLabel}
                    onClick={onAdd}
                >
                    <IcPlus className="shrink-0" />
                    <span data-testid={`${testId}-add-button`}>{c('Action').t`Add`}</span>
                </Button>
            </div>
            {open && (
                <p id={uid} className="m-0 mt-2 text-sm color-weak">
                    {description}
                </p>
            )}
        </div>
    );
};
