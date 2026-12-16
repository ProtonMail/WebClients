import { MEETING_CONTROLS_TOOLBAR_ID } from '../constants';

export const focusMeetingControlsToolbar = (ownerDocument = document) => {
    ownerDocument.getElementById(MEETING_CONTROLS_TOOLBAR_ID)?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
};
