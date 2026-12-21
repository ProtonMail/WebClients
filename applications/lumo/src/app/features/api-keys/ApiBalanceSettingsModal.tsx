import { type ReactNode, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Input } from '@proton/atoms/Input/Input';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import Toggle from '@proton/components/components/toggle/Toggle';
import {
    type ApiBalanceSettings,
    getBalanceSettingsSaveErrorMessage,
    useBalanceSettingsForm,
} from '@proton/lumo-usage/balanceSettings';

const SettingSection = ({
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
    <section className="api-usage-settings-section">
        <div className="flex flex-nowrap items-start justify-space-between gap-4">
            <label htmlFor={id} className="flex flex-column gap-1">
                <strong className="lumo-color-glyph">{title}</strong>
                <span className="lumo-body-small lumo-color-glyph-mid">{description}</span>
            </label>
            <Toggle
                id={id}
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
                className="shrink-0 mt-0.5"
            />
        </div>
        {checked && <div className="api-usage-settings-fields gap-3 mt-4">{children}</div>}
    </section>
);

const AmountField = ({
    id,
    label,
    value,
    onValue,
    invalid = false,
}: {
    id: string;
    label: string;
    value: string;
    onValue?: (value: string) => void;
    invalid?: boolean;
}) => (
    <div className="api-usage-settings-field lumo-body-medium lumo-color-glyph">
        <label htmlFor={id}>{label}</label>
        <Input
            id={id}
            type="number"
            min="0"
            step="1"
            value={value}
            onValue={onValue}
            suffix={<span className="lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Unit').t`credits`}</span>}
            error={invalid}
        />
    </div>
);

interface Props extends ModalStateProps {
    settings: ApiBalanceSettings;
    balance?: number;
    spent: number;
    canChargeAutoTopUp: boolean;
    onSave: (settings: ApiBalanceSettings) => Promise<void>;
}

export const ApiBalanceSettingsModal = ({
    settings,
    balance,
    spent,
    canChargeAutoTopUp,
    onSave,
    ...modalProps
}: Props) => {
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
                <SettingSection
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
                        invalid={form.thresholdError !== undefined}
                    />
                    {form.thresholdError && (
                        <p className="m-0 lumo-body-small lumo-color-signal-danger">{form.thresholdError}</p>
                    )}
                    <AmountField
                        id="api-auto-top-up-amount"
                        label={c('collider_2025: Label').t`Top up by`}
                        value={fields.amount}
                        onValue={fields.setAmount}
                        invalid={!form.isAmountValid}
                    />
                    {form.autoTopUpSummary && (
                        <p className="api-usage-settings-summary py-2.5 m-0 radius-8 lumo-body-small lumo-color-glyph-brand-text lumo-bg-control-fill">
                            {form.autoTopUpSummary}
                        </p>
                    )}
                    {form.amountError && (
                        <p className="m-0 lumo-body-small lumo-color-signal-danger">{form.amountError}</p>
                    )}
                    {!canChargeAutoTopUp && (
                        <p className="m-0 lumo-body-small lumo-color-signal-warning">
                            {c('collider_2025: Warning')
                                .t`Automatic top-up needs a card or PayPal set as default payment method with automatic payments on.`}
                        </p>
                    )}

                    <SettingSection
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
                            invalid={!form.isLimitValid}
                        />
                        {form.limitSummary ? (
                            <p className="api-usage-settings-summary py-2.5 m-0 radius-8 lumo-body-small lumo-color-glyph-brand-text lumo-bg-control-fill">
                                {form.limitSummary}
                            </p>
                        ) : (
                            <p className="m-0 lumo-body-small lumo-color-signal-danger">{form.limitError}</p>
                        )}
                        {form.spendingLimitSummary?.isLimitReached && (
                            <p className="m-0 lumo-body-small lumo-color-signal-warning">
                                {form.spendingLimitSummary.text}
                            </p>
                        )}
                    </SettingSection>
                </SettingSection>
                {form.immediateTopUpWarning && (
                    <p className="m-0 mt-4 lumo-body-small lumo-color-signal-warning">{form.immediateTopUpWarning}</p>
                )}
                {saveError !== undefined && (
                    <p className="m-0 mt-4 lumo-body-small lumo-color-signal-danger">
                        {getBalanceSettingsSaveErrorMessage(saveError)}
                    </p>
                )}
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button color="weak" onClick={modalProps.onClose}>
                    {c('collider_2025: Action').t`Cancel`}
                </Button>
                <Button color="norm" disabled={!form.isValid} loading={saving} onClick={handleSave}>
                    {c('collider_2025: Action').t`Save settings`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};
