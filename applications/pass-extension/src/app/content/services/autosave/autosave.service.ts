import debounce from 'lodash/debounce';

import { urlEq } from '@proton/pass/lib/urls/utils/utils';
import type { AutosaveFormEntry } from '@proton/pass/types/worker/form';
import { FormEntryStatus } from '@proton/pass/types/worker/form';
import { logger } from '@proton/pass/utils/logger';
import noop from '@proton/utils/noop';

import { contentScriptMessage, sendMessage } from '../../../../lib/message/send-message';
import { getAutosavePromptTelemetryDimensions } from '../../../../lib/utils/autosave';
import { commit, isFormEntryPromptable, stash, validateFormCredentials } from '../../../../lib/utils/form-entry';
import { WorkerMessageType } from '../../../../types/messages';
import { InlineToastAction } from '../../constants.runtime';
import { withContext } from '../../context/context';
import { getAutofillPageTelemetryDimensions } from '../../utils/autofill-telemetry';
import { resolveDefaultAutosaveSiteNameForPage } from '../../utils/resolve-default-autosave-site-name';
import type { AutosaveService } from './autosave.abstract';

export const createAutosaveService = (): AutosaveService => {
    /** Checks the user's settings and prompts for autosave accordingly.
     * Returns wether the autosave prompt was shown or not. */
    const prompt: (submission: AutosaveFormEntry) => boolean = withContext((ctx, submission) => {
        const { autosave, data, submittedAt } = submission;
        if (!autosave.shouldPrompt || !ctx?.getFeatures().Autosave) return false;

        const defaultItemName = resolveDefaultAutosaveSiteNameForPage(ctx, document);

        ctx.service.inline.toast.open({
            action: InlineToastAction.AUTOSAVE,
            data: {
                ...autosave.data,
                ...data,
                submittedAt,
                ...(defaultItemName ? { defaultItemName } : {}),
                telemetry: {
                    ...getAutofillPageTelemetryDimensions(document.documentElement),
                    ...getAutosavePromptTelemetryDimensions(submission, autosave.data.type),
                },
            },
        });

        return true;
    });

    /** Autosave reconciliation is responsible for syncing the service worker state
     * with our local detection in order to take the appropriate action for auto-save. */
    const reconciliate = debounce(
        withContext<() => Promise<boolean>>(async (ctx) => {
            /* Resolve any on-going submissions for the current domain */
            const submission = await sendMessage.on(
                contentScriptMessage({ type: WorkerMessageType.FORM_ENTRY_REQUEST }),
                (response) => (response.type === 'success' ? response.submission : null)
            );

            /* no submissions : early return */
            if (!submission) return false;

            const { status, type, data, formId, submittedAt } = submission;
            const frameUrl = ctx?.getExtensionContext()?.frameUrl;
            const domainmatch = frameUrl && urlEq(frameUrl, submission);

            /** Check if any of the currently tracked forms match the
             * submission's form type and are not currently submitting.
             * The submit state is checked to avoid stashing form submission
             * data for `FORM_TYPE_PRESENT` in case reconciliation happens
             * as a result of a form submission. */
            const forms = ctx?.service.formManager.getForms() ?? [];
            const form = forms.find((form) => form.formId === formId);
            const typedForms = forms.filter(({ formType, detached }) => formType === type && !detached);
            const submissionTypeMatch = typedForms.length > 0;
            const loading = typedForms.some(({ tracker }) => tracker?.getState().processing);
            const submitted = submittedAt !== null;
            const valid = submitted && validateFormCredentials(data, { type, partial: false });
            const shouldCommit = status === FormEntryStatus.STAGING && domainmatch && !submissionTypeMatch && valid;

            logger.debug(`[Autosave] Reconciliating [formId:${formId}]`);

            if (loading) {
                logger.debug(`[Autosave] submission loading [formId:${formId}]`);
                return false;
            }

            /* if we have a non-partial staging form submission at
             * this stage either commit it if no forms of the same
             * type are present in the DOM - or stash it if it's the
             * case : we may be dealing with a failed login */
            if (shouldCommit) {
                const res = await commit('AUTOSAVE::FORM_REMOVED');
                return res.type === 'success' && res.submission ? prompt(res.submission) : false;
            }

            if (isFormEntryPromptable(submission) && !submissionTypeMatch) return prompt(submission);

            /* Stash the form submission if it meets the following conditions:
             * - The form type is still detected on the current page.
             * - The form is not currently submitting
             * - The submission is not "partial" or does not have a username/email value.
             * This prevents data loss on multi-step forms while properly stashing
             * when navigating back and forth on such forms. */
            if (submissionTypeMatch) {
                if (valid || !data.userIdentifier) {
                    /** If the exact form is still present : flag it as not submitted */
                    if (form) form.tracker?.processForm({ submit: false, partial: true, reset: true }).catch(noop);
                    else {
                        logger.debug(`[Autosave] Stashing for type match [type:${type}]`);
                        typedForms.forEach(({ tracker }) => tracker?.reset());
                        void stash('FORM_TYPE_PRESENT');
                    }
                }
            }

            return false;
        }),
        250
    );

    return {
        destroy: () => reconciliate.cancel(),
        prompt,
        reconciliate,
    };
};
