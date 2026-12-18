/** A centered loading status for a positioned preview surface, including the isolated player. */
export function createStreamLoader(label: string) {
    const element = document.createElement('div');
    element.setAttribute('role', 'status');
    element.hidden = true;
    Object.assign(element.style, {
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        padding: '12px 18px',
        width: 'max-content',
        maxWidth: 'calc(100% - 24px)',
        boxSizing: 'border-box',
        background: '#1c1b20f5',
        border: '1px solid #c9bfff30',
        borderRadius: '24px',
        boxShadow: '0 6px 24px #0004',
        color: 'white',
        font: '500 14px/1.4 Geist, system-ui, sans-serif',
        pointerEvents: 'none',
    });
    const content = document.createElement('span');
    Object.assign(content.style, { display: 'flex', alignItems: 'center', gap: '10px' });
    const wave = document.createElement('span');
    wave.setAttribute('aria-hidden', 'true');
    Object.assign(wave.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '3px',
        flexShrink: '0',
    });
    for (const height of [8, 15, 20, 15, 8]) {
        const bar = document.createElement('span');
        Object.assign(bar.style, { height: height + 'px', width: '3px', borderRadius: '3px', background: '#c9bfff' });
        wave.append(bar);
    }
    const text = document.createElement('span');
    text.textContent = label;
    content.append(wave, text);
    element.append(content);
    let animations: Animation[] = [];
    function show(visible: boolean) {
        if (visible === !element.hidden) {
            return;
        }
        element.hidden = !visible;
        animations.forEach((animation) => {
            // Cancelling a running animation rejects its finished promise.
            void animation.finished.catch(() => {});
            animation.cancel();
        });
        animations = [];
        if (
            visible &&
            typeof wave.animate === 'function' &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
            const fade = element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
            animations = Array.from(wave.children, (bar, index) =>
                bar.animate(
                    [{ transform: 'scaleY(0.35)' }, { transform: 'scaleY(1)' }, { transform: 'scaleY(0.35)' }],
                    { duration: 1500, delay: -index * 160, iterations: Infinity, easing: 'ease-in-out' }
                )
            );
            animations.push(fade);
        }
    }
    return { element, show };
}
