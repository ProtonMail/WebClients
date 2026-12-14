import type { FormType } from '@protontech/autofill/types';

import type { URLComponents } from '../../lib/urls/types';
import type { MaybeNull, RequiredNonNull } from '../utils';
import type { WithAutosavePrompt } from './autosave';
import type { FrameId } from './runtime';

export enum FormEntryStatus {
    STAGING = 0,
    COMMITTED = 1,
}

export type FormStatusPayload = { formId: string; status: 'loading' | 'submitted' | 'error' };

export type FormSubmission = {
    /** form identifier */
    formId: string;
    /** the form action data */
    action?: string;
    /** the intercepted form submission data */
    data: FormCredentials;
    /** wether the form can be considered as loading */
    loading?: boolean;
    /** wether the form was submitted */
    submit: boolean;
    /** form type for this submission */
    type: `${FormType}`;
};

export type FormSubmitPayload = FormSubmission & { reason: string };

export type FormCredentials = { userIdentifier: string; password: string };
export type FormEntryBase = FormSubmission &
    RequiredNonNull<URLComponents, 'domain' | 'protocol'> & {
        /** full URL of the page the form was filled on */
        url: string;
    };

export type FormEntry<T extends FormEntryStatus = FormEntryStatus> = FormEntryBase & {
    status: T;
    submittedAt: MaybeNull<number>;
    updatedAt: number;
    /** Stored for future cross-frame autosave reconciliation. The tracker
     * currently keys entries by tab ID only; frameId is not used for lookup
     * until sub-frame field clustering is implemented. */
    frameId: FrameId;
    /** whether the autosave prompt was shown after submit */
    displayed?: boolean;
};

export type AutosaveFormEntry<T extends FormEntryStatus = FormEntryStatus> = WithAutosavePrompt<FormEntry<T>>;
