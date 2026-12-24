// The host covers startup. A stall or seek should leave the last frame visible.
export function createStreamLoader(label: string) {
    const element = document.createElement('div');
    element.setAttribute('role', 'status');
    element.setAttribute('aria-label', label);
    element.hidden = true;
    Object.assign(element.style, {
        position: 'absolute',
        top: '50%',
        left: '50%',
        translate: '-50% -50%',
        width: '30px',
        height: '30px',
        boxSizing: 'border-box',
        border: '3px solid #ffffff52',
        borderTopColor: '#d6caff',
        borderRadius: '50%',
        boxShadow: '0 0 5px #0004',
        pointerEvents: 'none',
    });
    let animation: Animation | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function show(visible: boolean) {
        if (!visible) {
            clearTimeout(timer);
            timer = undefined;
            element.hidden = true;
            // Cancelling a running animation rejects its finished promise.
            void animation?.finished.catch(() => {});
            animation?.cancel();
            animation = undefined;
        } else if (element.hidden && timer === undefined) {
            timer = setTimeout(() => {
                timer = undefined;
                element.hidden = false;
                if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    animation = element.animate?.([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
                        duration: 850,
                        iterations: Infinity,
                    });
                }
            }, 180);
        }
    }
    return { element, show };
}
