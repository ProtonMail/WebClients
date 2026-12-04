import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useReducedMotion } from '@proton/hooks/useReducedMotion';

import { getDecryptingLabel, useDecryptingText } from '../../../../../hooks/useDecryptingText';
import { useLumoDispatch, useLumoSelector } from '../../../../../redux/hooks';
import { pullMessageRequest } from '../../../../../redux/slices/core/messages';
import type { Message, MessageId } from '../../../../../types';
import { isEmptyMessagePriv } from '../../../../../types';
import { LumoIcon } from '../../../../LumoIcon/LumoIcon';

/**
 * A message whose public fields are known but whose encrypted body has not been loaded and decrypted yet.
 * Messages finished locally always carry content (at least an empty string), so an empty body on a settled
 * message means it is still being fetched or decrypted, or that doing so failed.
 */
export const isAwaitingDecryption = (message: Message): boolean =>
    !message.placeholder && message.status !== 'failed' && isEmptyMessagePriv(message);

const DecryptingIndicator = () => {
    const reducedMotion = useReducedMotion();
    const displayText = useDecryptingText(reducedMotion);

    return (
        <output
            className="decrypting-message flex flex-row flex-nowrap items-center gap-2 py-2 lumo-body-medium lumo-color-glyph-mid"
            aria-busy="true"
            aria-label={getDecryptingLabel()}
        >
            <LumoIcon name="LockKeyhole" size={16} className="shrink-0" aria-hidden="true" />
            <span className="lumo-font-mono text-ellipsis" aria-hidden="true">
                {displayText}
            </span>
        </output>
    );
};

/** Inline placeholder for one message whose body is still loading, or failed to load, once the conversation is shown. */
export const DecryptingMessage = ({ messageId }: { messageId: MessageId }) => {
    const dispatch = useLumoDispatch();
    const failure = useLumoSelector((state) => state.messageLoadFailures[messageId]);

    if (!failure) {
        return <DecryptingIndicator />;
    }

    return (
        <div className="decrypting-message flex flex-row flex-nowrap items-center gap-2 py-2 lumo-body-medium lumo-color-glyph-mid">
            <LumoIcon name="LockKeyhole" size={16} className="shrink-0" aria-hidden="true" />
            <span>{c('collider_2025:Error').t`This message couldn't be loaded.`}</span>
            <Button size="small" shape="underline" onClick={() => dispatch(pullMessageRequest(failure))}>
                {c('collider_2025:Action').t`Try again`}
            </Button>
        </div>
    );
};
