import { useCallback, useEffect, useState } from 'react';

import { useFlag } from '@proton/unleash/useFlag';

export const useDebugOverlay = () => {
    const isDebugModeEnabled = useFlag('MeetDebugMode');
    const [isOpen, setIsOpen] = useState(false);

    const toggle = useCallback(() => {
        if (isDebugModeEnabled) {
            setIsOpen((prev) => !prev);
        }
    }, [isDebugModeEnabled]);

    const open = useCallback(() => {
        if (isDebugModeEnabled) {
            setIsOpen(true);
        }
    }, [isDebugModeEnabled]);

    const close = useCallback(() => {
        setIsOpen(false);
    }, []);

    // Keyboard shortcut: Ctrl+Shift+D
    useEffect(() => {
        if (!isDebugModeEnabled) {
            return;
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                toggle();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isDebugModeEnabled, toggle]);

    return {
        isOpen,
        isEnabled: isDebugModeEnabled,
        toggle,
        open,
        close,
    };
};
