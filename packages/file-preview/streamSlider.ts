/** Keep native keyboard, touch and accessibility behavior under a custom painted rail. */
export function createStreamSlider(label: string, formatTime?: (value: number) => string) {
    const element = document.createElement('div');
    const rail = document.createElement('div');
    const fill = document.createElement('div');
    const thumb = document.createElement('div');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.setAttribute('aria-label', label);
    Object.assign(element.style, {
        position: 'relative',
        height: formatTime ? '26px' : '36px',
        minWidth: '0',
        direction: 'ltr',
    });
    Object.assign(input.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        opacity: '0',
        cursor: 'pointer',
        margin: '0',
    });
    Object.assign(rail.style, {
        position: 'absolute',
        top: '50%',
        transform: 'translateY(-50%)',
        // The native range thumb travels inside the input. Leave room to grab either
        // side of the painted volume thumb, including at zero and full volume.
        left: formatTime ? '0' : '8px',
        right: formatTime ? '0' : '8px',
        background: '#ffffff47',
        height: formatTime ? '4px' : '3px',
        borderRadius: '6px',
    });
    Object.assign(fill.style, {
        height: '100%',
        position: 'relative',
        borderRadius: 'inherit',
        background: formatTime ? 'linear-gradient(90deg, #8061ff, #bfadff)' : '#fff',
    });
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        rail.style.transition = 'height 160ms ease';
        thumb.style.transition = 'scale 160ms ease';
    }
    element.onpointerenter = () => {
        rail.style.height = formatTime ? '7px' : '5px';
        thumb.style.scale = '1.15';
    };
    element.onpointerleave = () => {
        rail.style.height = formatTime ? '4px' : '3px';
        thumb.style.scale = '1';
    };
    const size = formatTime ? '12px' : '9px';
    Object.assign(thumb.style, {
        position: 'absolute',
        top: '50%',
        right: '0',
        width: size,
        height: size,
        transform: 'translate(50%, -50%)',
        background: 'white',
        boxShadow: '0 1px 5px #0006',
        borderRadius: '50%',
    });
    input.onfocus = () => {
        if (input.matches(':focus-visible')) {
            element.style.outline = '2px solid #c9bfff';
        }
    };
    input.onblur = () => {
        element.style.outline = '';
    };
    input.onpointerdown = () => {
        element.style.outline = '';
    };
    if (formatTime) {
        const hint = document.createElement('div');
        hint.setAttribute('aria-hidden', 'true');
        hint.hidden = true;
        Object.assign(hint.style, {
            position: 'absolute',
            bottom: '100%',
            transform: 'translateX(-50%)',
            background: '#181720ed',
            padding: '5px 10px',
            borderRadius: '8px',
            pointerEvents: 'none',
            fontVariantNumeric: 'tabular-nums',
        });
        input.onpointermove = (event) => {
            if (input.disabled) {
                return;
            }
            const bounds = input.getBoundingClientRect();
            const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
            hint.textContent = formatTime(fraction * Number(input.max));
            hint.style.left = `clamp(36px, ${fraction * 100}%, 100% - 36px)`;
            hint.hidden = false;
        };
        input.onpointerleave = () => {
            hint.hidden = true;
        };
        input.onpointerup = () => {
            hint.hidden = true;
        };
        element.append(hint);
    }
    fill.append(thumb);
    rail.append(fill);
    element.append(rail, input);
    return {
        element,
        input,
        paintBuffer(ranges: TimeRanges) {
            const max = Number(input.max);
            const stops: string[] = [];
            for (let i = 0; max > 0 && i < ranges.length; i++) {
                const start = (100 * ranges.start(i)) / max;
                const end = Math.min(100, (100 * ranges.end(i)) / max);
                stops.push(`transparent ${start}%, #ffffff55 ${start}% ${end}%, transparent ${end}%`);
            }
            rail.style.backgroundImage = stops.length ? `linear-gradient(to right, ${stops.join(',')})` : 'none';
        },
        paint() {
            const max = Number(input.max);
            fill.style.width = max > 0 ? `${(100 * input.valueAsNumber) / max}%` : '0';
            thumb.hidden = input.disabled;
        },
    };
}
