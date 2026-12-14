import type { FC } from 'react';

import type { FormikContextType } from 'formik';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcUser } from '@proton/icons/icons/IcUser';
import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import { Field } from '@proton/pass/components/Form/Field/Field';
import { FieldsetCluster } from '@proton/pass/components/Form/Field/Layout/FieldsetCluster';
import { TextField } from '@proton/pass/components/Form/Field/TextField';
import { TitleField } from '@proton/pass/components/Form/Field/TitleField';
import { Card } from '@proton/pass/components/Layout/Card/Card';
import { ItemIcon } from '@proton/pass/components/Layout/Icon/ItemIcon';
import { MAX_ITEM_NAME_LENGTH } from '@proton/pass/constants';
import type { AutosaveTelemetryDimensions } from '@proton/pass/types/data/telemetry';
import { TelemetryEventName } from '@proton/pass/types/data/telemetry';
import type { AutosaveFormValues, AutosavePayload } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import { BRAND_NAME, PASS_APP_NAME } from '@proton/shared/lib/constants';

import { useIFrameAppController, useIFrameAppState } from '../../../../../../../lib/components/Inline/IFrameApp';

type Props = {
    busy: boolean;
    disabled?: boolean;
    data: AutosavePayload;
    form: FormikContextType<AutosaveFormValues>;
    telemetry: AutosaveTelemetryDimensions;
};

export const AutosaveForm: FC<Props> = ({ data, busy, disabled = false, form, telemetry }) => {
    const { onTelemetry } = usePassCore();
    const { settings, domain } = useIFrameAppState();
    const controller = useIFrameAppController();

    /** if the autosave prompt was shown before an actual form
     * submission : do not discard the form data */
    const shouldDiscard = data.submittedAt !== null;

    return (
        <>
            <FieldsetCluster className="mt-2">
                <Field
                    lengthLimiters
                    name="name"
                    component={TitleField}
                    spellCheck={false}
                    autoComplete={'off'}
                    placeholder={c('Placeholder').t`Untitled`}
                    maxLength={MAX_ITEM_NAME_LENGTH}
                    className="items-center"
                    label={c('Label').t`Title`}
                    dense
                    icon={
                        <ItemIcon
                            url={domain}
                            icon={IcUser}
                            size={5}
                            alt=""
                            className="shrink-0"
                            loadImage={settings.loadDomainImages}
                        />
                    }
                />
                <Field
                    name="userIdentifier"
                    component={TextField}
                    className="shrink-0"
                    label={c('Label').t`Username/email`}
                />
                <Field
                    hidden
                    name="password"
                    component={TextField}
                    className="shrink-0"
                    label={c('Label').t`Password`}
                />
            </FieldsetCluster>
            {data.isCurrentProtonAccount && (
                <Card type="danger" className="text-sm">
                    {c('Warning')
                        .t`${BRAND_NAME} does not recommend saving your ${BRAND_NAME} password only in ${PASS_APP_NAME}. If you forget it, you won't be able to sign in to ${PASS_APP_NAME}.`}
                </Card>
            )}
            <div className="flex justify-space-between gap-3 mt-1">
                <Button
                    pill
                    color="norm"
                    shape="outline"
                    onClick={() => {
                        onTelemetry(
                            TelemetryEventName.AutosaveDismissed,
                            {},
                            { dismissReason: 'not_now', ...telemetry }
                        );
                        controller.close({ discard: shouldDiscard });
                    }}
                >
                    {c('Action').t`Not now`}
                </Button>
                <Button
                    pill
                    color="norm"
                    type="submit"
                    loading={busy}
                    disabled={busy || disabled}
                    className="flex-auto"
                >
                    <span className="text-ellipsis">
                        {(() => {
                            const { type } = form.values;
                            if (type === AutosaveMode.NEW) {
                                return busy ? c('Action').t`Saving` : c('Action').t`Add`;
                            }
                            return busy ? c('Action').t`Updating` : c('Action').t`Update`;
                        })()}
                    </span>
                </Button>
            </div>
        </>
    );
};
