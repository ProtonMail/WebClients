import { resetOauthDraft } from '../../../../logic/draft/oauthDraft/oauthDraft.actions';
import {
    selectOauthImportStateHasOAuthError,
    selectOauthImportStateStep,
} from '../../../../logic/draft/oauthDraft/oauthDraft.selector';
import { useEasySwitchDispatch, useEasySwitchSelector } from '../../../../logic/store';
import { EasySwitchStepModalHost } from '../../EasySwitchStepModal/EasySwitchStepModalHost';
import { DriveImportGenericErrorStep } from './DriveImportGenericErrorStep';
import { DriveImportProcessModal } from './DriveImportProcessModal';
import { DriveInstructionsStep } from './DriveInstructionsStep';

interface Props {
    /** Passed by OAuthModal on the instructions step only */
    triggerOAuth?: (scopes?: string[]) => void;
    /** Passed by OAuthModal on the LoadingImporter slot; unused, each step closes through its own handler */
    onClose?: () => void;
}

/**
 * Every Drive step of the OAuth flow, in one dialog. OAuthModal keeps this component mounted while
 * it fills the slots it is used for, so the host's dialog stays open from the intro to "Import
 * started" instead of closing and reopening (with its animation) at each step.
 */
export const DriveImportFlow = ({ triggerOAuth }: Props) => {
    const dispatch = useEasySwitchDispatch();
    const step = useEasySwitchSelector(selectOauthImportStateStep);
    const hasOAuthError = useEasySwitchSelector(selectOauthImportStateHasOAuthError);

    let content;
    if (hasOAuthError) {
        content = <DriveImportGenericErrorStep onClose={() => dispatch(resetOauthDraft())} />;
    } else if (step === 'instructions' && triggerOAuth) {
        content = <DriveInstructionsStep triggerOAuth={triggerOAuth} />;
    } else {
        content = <DriveImportProcessModal />;
    }

    return <EasySwitchStepModalHost>{content}</EasySwitchStepModalHost>;
};
