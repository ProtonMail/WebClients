import { useId } from 'react';

import { c } from 'ttag';

import { RadioGroup } from '@proton/atoms/RadioGroup/RadioGroup';
import type { MissedRunPolicy } from '@proton/lumo-api-client/core/desktop-schedules';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

interface Props {
    value?: MissedRunPolicy;
    onChange: (value: MissedRunPolicy) => void;
}

export const MissedRunPolicyField = ({ value = 'skip', onChange }: Props) => {
    const id = useId();

    return (
        <fieldset className="min-w-0 m-0 p-0 border-none">
            <legend className="mb-2 p-0 lumo-label-large">{
                // translator: How a scheduled task should handle runs missed while the app was unavailable.
                c('collider_2025:Label').t`Missed runs`
            }</legend>
            <div className="flex gap-x-6 gap-y-2">
                <RadioGroup<MissedRunPolicy>
                    name={id}
                    className="mr-0 mb-0"
                    ariaDescribedBy={`${id}-description`}
                    value={value}
                    onChange={onChange}
                    options={[
                        // translator: Skip missed runs of a scheduled task.
                        { value: 'skip', label: c('collider_2025:Option').t`Skip` },
                        // translator: Run a scheduled task once even if several runs were missed.
                        { value: 'run_once', label: c('collider_2025:Option').t`Run once` },
                    ]}
                />
            </div>
            <p id={`${id}-description`} className="m-0 mt-2 lumo-body-small lumo-color-glyph-mid">
                {value === 'skip'
                    ? // translator: Missed runs of a scheduled task are skipped.
                      c('collider_2025:Info').t`Skip missed runs and wait for the next scheduled time.`
                    : // translator: Only one run is attempted when the app becomes available again.
                      c('collider_2025:Info').t`Run the task once when ${LUMO_SHORT_APP_NAME} is available again`}
            </p>
        </fieldset>
    );
};
