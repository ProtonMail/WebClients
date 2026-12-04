import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { scrambleToTarget } from '../components/Conversation/messageChain/message/AssistantMessage/toolCallTimeline/useThinkingHeaderAnimation';

// Slower than the thinking header (480 ms over 12 steps, new phrase every 2600 ms),
// so the decrypt effect reads as a calm progress state rather than activity.
const SCRAMBLE_DURATION_MS = 960;
const SCRAMBLE_STEPS = 16;
const PHRASE_INTERVAL_MS = 3600;

export const getDecryptingLabel = () => c('collider_2025:Info').t`Decrypting message`;

const getDecryptingPhrases = () => [getDecryptingLabel(), c('collider_2025:Info').t`Decrypting on your device`];

/** Cycles through the decrypting phrases with the hex scramble effect; static when motion is reduced. */
export const useDecryptingText = (reducedMotion: boolean, phrasesFactory = getDecryptingPhrases): string => {
    const [phrases] = useState(phrasesFactory);
    const [phraseIndex, setPhraseIndex] = useState(0);
    const [displayText, setDisplayText] = useState(phrases[0]);

    useEffect(() => {
        if (reducedMotion) {
            return;
        }
        const intervalId = window.setInterval(() => {
            setPhraseIndex((index) => (index + 1) % phrases.length);
        }, PHRASE_INTERVAL_MS);
        return () => window.clearInterval(intervalId);
    }, [reducedMotion, phrases.length]);

    useEffect(() => {
        const targetText = phrases[phraseIndex] ?? phrases[0];
        if (reducedMotion) {
            setDisplayText(targetText);
            return;
        }
        return scrambleToTarget(targetText, setDisplayText, () => undefined, {
            durationMs: SCRAMBLE_DURATION_MS,
            steps: SCRAMBLE_STEPS,
        });
    }, [phraseIndex, phrases, reducedMotion]);

    return displayText;
};
