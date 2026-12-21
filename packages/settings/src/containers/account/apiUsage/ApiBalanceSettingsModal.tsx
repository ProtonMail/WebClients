import { type ReactNode, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import Toggle from '@proton/components/components/toggle/Toggle';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import {
    type ApiBalanceSettings,
    getBalanceSettingsSaveErrorMessage,
    useBalanceSettingsForm,
} from '@proton/lumo-usage/balanceSettings';

const ToggledSetting = ({
    id,
    checked,
    onChange,
    title,
    description,
    children,
}: {
    id: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    title: string;
    description: string;
    children: ReactNode;
}) => (
    <div className="mb-4">
        <div className="flex flex-nowrap items-start justify-space-between gap-4">
            <label htmlFor={id} className="flex flex-column gap-1">
                <span className="text-semibold">{title}</span>
                <span className="text-sm color-weak">{description}</span>
            </label>
            <Toggle
                id={id}
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
                className="shrink-0"
            />
        </div>
        {checked && <div className="mt-4">{children}</div>}
    </div>
);

const AmountField = ({
    id,
    label,
    value,
    onValue,
    error,
}: {
    id: string;
    label: string;
    value: string;
    onValue: (value: string) => void;
    error: string | undefined;
}) => (
    <InputFieldTwo
        id={id}
        label={label}
        type="number"
        min="0"
        step="1"
        value={value}
        onValue={onValue}
        suffix={c('collider_2025: Unit').t`credits`}
        error={error}
    />
);

interface Props extends ModalStateProps {
    settings: ApiBalanceSettings;
    balance: number | undefined;
    spent: number;
    canChargeAutoTopUp: boolean;
    onSave: (settings: ApiBalanceSettings) => Promise<void>;
}

/** Automatic top-up and its monthly spending limit */
const ApiBalanceSettingsModal = ({ settings, balance, spent, canChargeAutoTopUp, onSave, ...modalProps }: Props) => {
    const form = useBalanceSettingsForm({ settings, balance, spent, canChargeAutoTopUp });
    const { fields } = form;
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<unknown>();

    const handleSave = async () => {
        if (!form.isValid) {
            return;
        }
        if (!form.hasChanges) {
            modalProps.onClose?.();
            return;
        }
        setSaving(true);
        setSaveError(undefined);
        try {
            await onSave(form.edited);
            modalProps.onClose?.();
        } catch (error) {
            setSaveError(error);
        } finally {
            setSaving(false);
        }
    };

    return (
        <ModalTwo {...modalProps} size="medium">
            <ModalTwoHeader title={c('collider_2025: Title').t`Balance settings`} />
            <ModalTwoContent>
                <ToggledSetting
                    id="api-auto-top-up-enabled"
                    checked={fields.autoTopUpEnabled}
                    onChange={fields.setAutoTopUpEnabled}
                    title={c('collider_2025: Label').t`Automatic top-up`}
                    description={c('collider_2025: Info')
                        .t`Top up from your default payment method when your balance runs low.`}
                >
                    <AmountField
                        id="api-auto-top-up-threshold"
                        label={c('collider_2025: Label').t`When balance reaches`}
                        value={fields.threshold}
                        onValue={fields.setThreshold}
                        error={form.thresholdError}
                    />
                    <AmountField
                        id="api-auto-top-up-amount"
                        label={c('collider_2025: Label').t`Top up by`}
                        value={fields.amount}
                        onValue={fields.setAmount}
                        error={form.amountError}
                    />
                    {form.autoTopUpSummary && <p className="mt-0 mb-4 text-sm color-weak">{form.autoTopUpSummary}</p>}
                    {!canChargeAutoTopUp && (
                        <p className="mt-0 mb-4 text-sm color-warning">
                            {c('collider_2025: Warning')
                                .t`Automatic top-up needs a card or PayPal set as default payment method with automatic payments on.`}
                        </p>
                    )}

                    <ToggledSetting
                        id="api-spending-limit-enabled"
                        checked={fields.limitEnabled}
                        onChange={fields.setLimitEnabled}
                        title={c('collider_2025: Label').t`Monthly spending limit`}
                        description={c('collider_2025: Info')
                            .t`Pause automatic top-ups until next month once they reach this amount.`}
                    >
                        <AmountField
                            id="api-spending-limit-amount"
                            label={c('collider_2025: Label').t`Limit`}
                            value={fields.limit}
                            onValue={fields.setLimit}
                            error={form.limitError}
                        />
                        {form.limitSummary && <p className="m-0 text-sm color-weak">{form.limitSummary}</p>}
                        {form.spendingLimitSummary?.isLimitReached && (
                            <p className="m-0 text-sm color-warning">{form.spendingLimitSummary.text}</p>
                        )}
                    </ToggledSetting>
                </ToggledSetting>
                {form.immediateTopUpWarning && (
                    <p className="m-0 text-sm color-warning">{form.immediateTopUpWarning}</p>
                )}
                {saveError !== undefined && (
                    <p className="m-0 mt-4 text-sm color-danger">{getBalanceSettingsSaveErrorMessage(saveError)}</p>
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={modalProps.onClose}>{c('collider_2025: Action').t`Cancel`}</Button>
                <Button color="norm" disabled={!form.isValid} loading={saving} onClick={handleSave}>
                    {c('collider_2025: Action').t`Save settings`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default ApiBalanceSettingsModal;
