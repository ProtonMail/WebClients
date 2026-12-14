import { type FC, useEffect, useMemo, useRef, useState } from 'react';

import type { FormikErrors } from 'formik';
import { Field, Form, FormikProvider, useFormik } from 'formik';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import usePrevious from '@proton/hooks/usePrevious';
import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import { useMountedState } from '@proton/pass/hooks/useEnsureMounted';
import { useTelemetryEvent } from '@proton/pass/hooks/useTelemetryEvent';
import { validateItemName } from '@proton/pass/lib/validation/item';
import { TelemetryEventName } from '@proton/pass/types/data/telemetry';
import type { MaybeNull } from '@proton/pass/types/utils';
import type { AutosaveFormValues, AutosavePayload, RelatedLoginPreview } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import { withMerge } from '@proton/pass/utils/object/merge';
import { uniqueId } from '@proton/pass/utils/string/unique-id';
import noop from '@proton/utils/noop';

import { AutosaveVaultPicker } from '../../../../../../../lib/components/Inline/AutosaveVaultPicker';
import { useIFrameAppController, useIFrameAppState } from '../../../../../../../lib/components/Inline/IFrameApp';
import { PauseListDropdown } from '../../../../../../../lib/components/Inline/PauseListDropdown';
import { contentScriptMessage, sendMessage } from '../../../../../../../lib/message/send-message';
import { getRelatedMatchDimension } from '../../../../../../../lib/utils/autosave';
import { WorkerMessageType } from '../../../../../../../types/messages';
import type { InlineToastAction } from '../../../../../constants.runtime';
import type { InlineToastRequest } from '../../toast.app';
import { AutosaveAddWebsite } from '../components/AutosaveAddWebsite';
import { AutosaveForm } from '../components/AutosaveForm';
import { AutosaveSelect } from '../components/AutosaveSelect';
import { ToastHeader } from '../components/ToastHeader';

type Props = Extract<InlineToastRequest, { action: InlineToastAction.AUTOSAVE }>;

const getInitialValues = (
    { userIdentifier, password, type, iframeUrl, defaultItemName }: AutosavePayload,
    { domain, optimisticId }: { domain: string; optimisticId: string }
): AutosaveFormValues => {
    const name = defaultItemName ?? domain;

    return type === AutosaveMode.UPDATE
        ? { itemId: '', name, password, shareId: '', step: 'select', type, userIdentifier, iframeUrl }
        : {
              name,
              optimisticId,
              password,
              shareId: '',
              folderId: null,
              step: 'edit',
              type,
              userIdentifier,
              iframeUrl,
          };
};

export const Autosave: FC<Props> = ({ data }) => {
    const { visible, domain } = useIFrameAppState();
    const controller = useIFrameAppController();
    const { onTelemetry } = usePassCore();
    const { createNotification } = useNotifications();

    /** The page can send new data while the prompt is open: keep the values it opened with */
    const telemetry = useMemo(() => data.telemetry, [visible]);

    const [busy, setBusy] = useMountedState(false);
    const prev = usePrevious(data);

    /** Track failed auto-save attempts */
    const [attempts, setAttempt] = useState<number>(0);

    /** Deterministic optimistic ID per autosave payload in case of
     * creation failure (offline, network error etc..) - This avoids
     * creating multiple drafts for the same data when this happens */
    const optimisticId = useMemo(() => uniqueId(), [data]);

    const shouldUpdate = useMemo(() => {
        /** The autosave data may get revalidated in certain cases :
         * - during password autosuggesting with auto-prompt on regenerate
         * - if the autosave reconciliation re-triggers (can happen on resize) */
        return Boolean(
            prev &&
            (data.password !== prev?.password ||
                data.type !== prev?.type ||
                data.userIdentifier !== prev?.userIdentifier ||
                data.defaultItemName !== prev?.defaultItemName)
        );
    }, [data]);

    /** if the autosave prompt was shown before an actual form
     * submission : do not discard the form data */
    const shouldDiscard = data.submittedAt !== null;

    const save = (
        message: Parameters<typeof contentScriptMessage>[0],
        { onSuccess, onFailure }: { onSuccess?: () => void; onFailure?: () => void } = {}
    ) => {
        setBusy(true);

        return sendMessage(contentScriptMessage(message))
            .then((result) => {
                if (result.type === 'success') {
                    onTelemetry(TelemetryEventName.AutosaveDone, {}, telemetry);
                    onSuccess?.();
                    controller.close?.({ discard: true });
                } else {
                    onFailure?.();
                    createNotification({ text: c('Warning').t`Unable to save`, type: 'error' });
                }
            })
            .catch(noop)
            .finally(() => setBusy(false));
    };

    const form = useFormik<AutosaveFormValues>({
        initialValues: getInitialValues(data, { domain, optimisticId }),
        validateOnChange: true,
        validate: (values) => {
            const errors: FormikErrors<AutosaveFormValues> = {};

            if (values.step === 'select') return errors;

            switch (values.type) {
                case AutosaveMode.UPDATE: {
                    const { itemId, shareId } = values;
                    if (!(itemId && shareId)) errors.type = 'Invalid update request';
                    break;
                }
                case AutosaveMode.NEW: {
                    const { shareId } = values;
                    if (!shareId) errors.type = 'Invalid create request';
                }
            }

            const nameError = validateItemName(values.name);
            if (nameError) errors.name = nameError;

            return errors;
        },

        onSubmit: async (values, { setValues }) => {
            /** submit event from `select` step means the
             * user clicked the `create new login` button */
            if (values.step === 'select') {
                return setValues(
                    withMerge<AutosaveFormValues>({
                        step: 'edit',
                        type: AutosaveMode.NEW,
                        optimisticId,
                    })
                );
            }

            return save(
                { type: WorkerMessageType.AUTOSAVE_REQUEST, payload: values },
                { onFailure: () => setAttempt((prev) => prev + 1) }
            );
        },
    });

    useTelemetryEvent(TelemetryEventName.AutosaveDisplay, {}, telemetry)([visible]);

    useEffect(() => {
        if (shouldUpdate) {
            const nextValues = {
                ...getInitialValues(data, { domain, optimisticId }),
                shareId: form.values.shareId,
            };

            const prevDefaultName = prev ? getInitialValues(prev, { domain, optimisticId }).name : undefined;
            if (form.touched.name || form.values.name !== prevDefaultName) nextValues.name = form.values.name;

            form.setValues(nextValues).catch(noop);
        }
    }, [shouldUpdate, data]);

    /** Logins with the same credentials on a related website. Asked after the prompt
     * shows, so a malicious page can't time the lookup. Cleared by "Save as new". */
    const [relatedLogins, setRelatedLogins] = useMountedState<MaybeNull<RelatedLoginPreview[]>>(null);
    const lookingUp = data.type === AutosaveMode.NEW && relatedLogins === null;
    const showRelatedLogins = data.type === AutosaveMode.NEW && Boolean(relatedLogins?.length);

    useEffect(() => {
        setRelatedLogins(null);
        if (data.type !== AutosaveMode.NEW) return;

        let stale = false;

        void sendMessage(
            contentScriptMessage({
                type: WorkerMessageType.AUTOSAVE_RELATED_LOGINS,
                payload: { userIdentifier: data.userIdentifier, password: data.password, iframeUrl: data.iframeUrl },
            })
        )
            .then((response) => (response.type === 'success' ? response.candidates : []))
            .catch(() => [])
            .then((candidates) => {
                if (!stale) setRelatedLogins(candidates);
            });

        return () => {
            stale = true;
        };
    }, [data.type, data.userIdentifier, data.password, data.iframeUrl]);

    const relatedMatch = getRelatedMatchDimension(relatedLogins ?? []);

    useTelemetryEvent(
        TelemetryEventName.AutosaveRelatedDisplay,
        {},
        { relatedMatch, ...telemetry }
    )([visible, showRelatedLogins]);

    const dismissRelated = (dismissReason: 'close' | 'disable' | 'create_new') => {
        if (showRelatedLogins) {
            onTelemetry(TelemetryEventName.AutosaveRelatedDismissed, {}, { dismissReason, relatedMatch, ...telemetry });
        }
    };

    const dismiss = (dismissReason: 'close' | 'disable') => {
        onTelemetry(TelemetryEventName.AutosaveDismissed, {}, { dismissReason, ...telemetry });
        dismissRelated(dismissReason);
    };

    const addWebsite = (logins: RelatedLoginPreview[]) =>
        save(
            {
                type: WorkerMessageType.AUTOSAVE_ADD_URL,
                payload: {
                    items: logins.map(({ shareId, itemId }) => ({ shareId, itemId })),
                    iframeUrl: data.iframeUrl,
                },
            },
            {
                onSuccess: () =>
                    onTelemetry(
                        TelemetryEventName.AutosaveRelatedDone,
                        {},
                        { relatedMatch: getRelatedMatchDimension(logins), ...telemetry }
                    ),
            }
        );

    const vaultPickerAnchor = useRef<HTMLDivElement>(null);

    return (
        <FormikProvider value={form}>
            <Form className="ui-violet flex flex-column flex-nowrap *:shrink-0 justify-space-between h-full anime-fadein gap-2">
                <ToastHeader
                    discardOnClose={shouldDiscard}
                    ref={vaultPickerAnchor}
                    onClose={() => dismiss('close')}
                    title={(() => {
                        if (showRelatedLogins) return c('Info').t`Add ${domain}?`;

                        switch (form.values.type) {
                            case AutosaveMode.NEW:
                                return (
                                    <Field
                                        name="shareId"
                                        component={AutosaveVaultPicker}
                                        fallback={c('Info').t`Save login`}
                                        anchorRef={vaultPickerAnchor}
                                        attempt={attempts}
                                    />
                                );
                            case AutosaveMode.UPDATE:
                                return c('Info').t`Update login`;
                        }
                    })()}
                    extra={
                        <PauseListDropdown
                            criteria="Autosave"
                            hostname={domain}
                            label={c('Action').t`Disable autosave on this website`}
                            onPause={() => dismiss('disable')}
                        />
                    }
                />
                {(() => {
                    if (showRelatedLogins) {
                        return (
                            <AutosaveAddWebsite
                                busy={busy}
                                candidates={relatedLogins ?? []}
                                onAdd={addWebsite}
                                onSaveAsNew={() => {
                                    dismissRelated('create_new');
                                    setRelatedLogins([]);
                                }}
                            />
                        );
                    }

                    if (form.values.step === 'select' && data.type === AutosaveMode.UPDATE) {
                        return <AutosaveSelect data={data} busy={busy} form={form} />;
                    }

                    return (
                        <AutosaveForm data={data} busy={busy} disabled={lookingUp} form={form} telemetry={telemetry} />
                    );
                })()}
            </Form>
        </FormikProvider>
    );
};
