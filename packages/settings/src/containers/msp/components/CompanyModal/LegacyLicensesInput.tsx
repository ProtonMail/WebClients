import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Vr } from '@proton/atoms/Vr/Vr';
import { IcMinus } from '@proton/icons/icons/IcMinus';
import { IcPlus } from '@proton/icons/icons/IcPlus';

interface Props {
    id: string;
    value: number;
    min: number;
    onChange: (value: number) => void;
}

const LegacyLicensesInput = ({ id, value, min, onChange }: Props) => {
    const [text, setText] = useState(String(value));

    const setLicenses = (nextText: string) => {
        setText(nextText);
        onChange(Math.max(min, parseInt(nextText, 10) || min));
    };

    return (
        <div
            className="flex items-center gap-1 p-1 rounded-lg border border-norm w-custom"
            style={{ '--w-custom': '8rem' }}
        >
            <Button
                shape="ghost"
                icon
                size="small"
                disabled={value <= min}
                onClick={() => setLicenses(String(value - 1))}
                aria-label={c('Action').t`Decrease licenses`}
            >
                <IcMinus size={4} />
            </Button>
            <Vr className="msp-stepper-divider" />
            <input
                id={id}
                type="number"
                min={min}
                value={text}
                onChange={(e) => setLicenses(e.target.value)}
                onBlur={() => setText(String(value))}
                className="msp-seats-input"
            />
            <Vr className="msp-stepper-divider" />
            <Button
                shape="ghost"
                icon
                size="small"
                onClick={() => setLicenses(String(value + 1))}
                aria-label={c('Action').t`Increase licenses`}
            >
                <IcPlus size={4} />
            </Button>
        </div>
    );
};

export default LegacyLicensesInput;
