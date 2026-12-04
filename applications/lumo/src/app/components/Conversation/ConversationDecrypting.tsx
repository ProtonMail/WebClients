import { c } from 'ttag';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';

import { useDecryptingText } from '../../hooks/useDecryptingText';
import { LumoIcon } from '../LumoIcon/LumoIcon';

const getConversationDecryptingLabel = () => c('collider_2025:Info').t`Decrypting conversation`;

const getConversationDecryptingPhrases = () => [
    getConversationDecryptingLabel(),
    c('collider_2025:Info').t`Decrypting on your device`,
];

/** Shown in place of a conversation while its messages are fetched and decrypted. */
export const ConversationDecrypting = () => {
    const reducedMotion = useReducedMotion();
    const displayText = useDecryptingText(reducedMotion, getConversationDecryptingPhrases);

    return (
        <output
            className="conversation-decrypting flex flex-column flex-nowrap flex-1 items-center justify-center gap-3 p-6 lumo-color-glyph-mid"
            aria-busy="true"
            aria-label={getConversationDecryptingLabel()}
        >
            <LumoIcon name="LockKeyhole" size={32} aria-hidden="true" />
            <span className="lumo-body-medium lumo-font-mono text-center" aria-hidden="true">
                {displayText}
            </span>
        </output>
    );
};
