import { c } from 'ttag';

import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { ButtonNumberInput } from '@proton/components/containers/payments/planCustomizer/ButtonNumberInput';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import LegacyLicensesInput from './LegacyLicensesInput';
import { useCompanyModalContext } from './context';

const LICENSES_INPUT_ID = 'msp-company-licenses';

const GeneralSettings = () => {
    const { name, setName, assignedSeats, setAssignedSeats, minSeats } = useCompanyModalContext();
    const isMspV2 = useFlag('MspV2');

    return (
        <>
            {isMspV2 && <p className="mt-0 mb-4 color-weak">{c('Info').t`Set the name and allocated licenses`}</p>}
            <InputFieldTwo
                className="mb-6"
                label={c('Label').t`Company name`}
                placeholder={c('Placeholder').t`Enter company name`}
                value={name}
                onValue={setName}
                autoFocus
            />

            <div className="flex flex-column gap-2">
                <div className="flex flex-column gap-1">
                    <label className="text-semibold" htmlFor={LICENSES_INPUT_ID}>{c('Label')
                        .t`Allocated licenses`}</label>
                    <div className="flex items-center gap-4">
                        {isMspV2 ? (
                            <ButtonNumberInput
                                id={LICENSES_INPUT_ID}
                                value={assignedSeats}
                                min={minSeats}
                                max={Number.MAX_SAFE_INTEGER}
                                onChange={setAssignedSeats}
                                decreaseBlockedReasons={[]}
                                increaseBlockedReasons={[]}
                            />
                        ) : (
                            <LegacyLicensesInput
                                id={LICENSES_INPUT_ID}
                                value={assignedSeats}
                                min={minSeats}
                                onChange={setAssignedSeats}
                            />
                        )}
                        <span>{c('Info').t`${BRAND_NAME} Pass Professional`}</span>
                    </div>
                </div>
                <p className="m-0 color-weak msp-helper-text">
                    {c('Info')
                        .t`We bill you monthly by averaging the peak allocated licenses from each day over the month.`}
                </p>
            </div>
        </>
    );
};

export default GeneralSettings;
