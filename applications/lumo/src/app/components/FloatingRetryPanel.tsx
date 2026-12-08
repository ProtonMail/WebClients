import { c } from 'ttag';

import Dropdown from '@proton/components/components/dropdown/Dropdown';

import type { RetryStrategy } from '../types';
import { RetryPanel } from './RetryPanel';

interface FloatingRetryPanelProps {
    buttonRef: HTMLElement;
    onRetry: (retryStrategy: RetryStrategy, customInstructions?: string) => void;
    onClose: () => void;
}

export const FloatingRetryPanel = ({ buttonRef, onRetry, onClose }: FloatingRetryPanelProps) => (
    <Dropdown
        anchorRef={{ current: buttonRef }}
        aria-label={c('collider_2025:Action').t`Regenerate`}
        isOpen
        onClose={onClose}
        onKeyDownCapture={(event) => {
            if (event.key === 'Escape') {
                // The dropdown unmounts when it closes. Restore focus after its focus trap is removed.
                requestAnimationFrame(() => {
                    if (document.activeElement === document.body) {
                        buttonRef.focus({ preventScroll: true });
                    }
                });
            }
        }}
        originalPlacement="top-end"
        availablePlacements={['top-end', 'bottom-end']}
        size={{ width: '20rem', maxWidth: '20rem' }}
        className="radius-16 lumo-elevation-4"
        contentProps={{ className: 'p-0' }}
        autoClose={false}
        adaptiveForTouchScreens={false}
        disableDefaultArrowNavigation
        noCaret
    >
        <RetryPanel onRetry={onRetry} />
    </Dropdown>
);
