import type { AudioChoice, VideoControlLabels } from './createVideoControls';
import { setIcon, styleControl } from './streamControls';

type Section = 'audio' | 'subtitles' | 'speed';
type Choice = { value: string; name: string; selected: boolean };

export function createVideoTrackMenu(
    video: HTMLVideoElement,
    labels: VideoControlLabels,
    selectAudio: (id: number) => void,
    signal: AbortSignal
) {
    const element = document.createElement('div');
    const trigger = document.createElement('button');
    trigger.type = 'button';
    styleControl(trigger);
    setIcon(trigger, 'settings', labels.settings);
    trigger.setAttribute('aria-expanded', 'false');
    const panel = document.createElement('div');
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', labels.settings);
    const theme = labels.theme;
    Object.assign(panel.style, {
        position: 'absolute',
        insetBlockEnd: '86px',
        insetInlineEnd: '3%',
        width: '304px',
        maxWidth: '94%',
        zIndex: '1',
        overflow: 'auto',
        boxSizing: 'border-box',
        padding: '8px',
        backgroundColor: theme?.background || '#292733',
        color: theme?.text || 'white',
        border: '1px solid ' + (theme?.border || '#343140'),
        borderRadius: '19px',
        boxShadow: '0 10px 36px #07041455',
        transformOrigin: '0 0',
    });
    element.append(trigger, panel);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let audio: AudioChoice[] = [];
    let selectedAudio: number;
    let section: Section | undefined;
    let open = false;
    let motion: Animation | undefined;
    const subtitles = () =>
        Array.from(video.textTracks ?? []).filter(({ kind }) => kind === 'subtitles' || kind === 'captions');
    function choices(key: Section): Choice[] {
        if (key === 'audio') {
            return audio.length < 2
                ? []
                : audio.map(({ id, name }, index) => ({
                      name: [index + 1, name || labels.audio].join(' · '),
                      value: String(id),
                      selected: id === selectedAudio,
                  }));
        }
        if (key === 'speed') {
            return [0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => ({
                name: rate + '×',
                value: String(rate),
                selected: rate === video.playbackRate,
            }));
        }
        const tracks = subtitles();
        if (!tracks.length) {
            return [];
        }
        return [
            { name: labels.off, value: '', selected: !tracks.some((track) => track.mode === 'showing') },
            ...tracks.map((track, index) => ({
                name: track.label || track.language || String(index + 1),
                value: String(index),
                selected: track.mode === 'showing',
            })),
        ];
    }
    function choose(key: Section, value: string) {
        if (key === 'audio') {
            selectedAudio = Number(value);
            selectAudio(selectedAudio);
        } else if (key === 'speed') {
            video.defaultPlaybackRate = Number(value);
            video.playbackRate = video.defaultPlaybackRate;
        } else {
            subtitles().forEach((track, i) => {
                track.mode = value === String(i) ? 'showing' : 'disabled';
            });
        }
    }
    function row(name: string, action: () => void) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', name);
        Object.assign(button.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            width: '100%',
            padding: '8px 10px',
            minHeight: '42px',
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
            textAlign: 'start',
        });
        const title = document.createElement('span');
        title.textContent = name;
        Object.assign(title.style, { overflowWrap: 'anywhere', flex: '1' });
        button.append(title);
        button.onclick = action;
        button.onpointerenter = () => {
            button.style.backgroundColor = 'color-mix(in srgb,currentColor 9%,transparent)';
        };
        button.onpointerleave = () => {
            button.style.backgroundColor = 'transparent';
        };
        panel.append(button);
        return button;
    }
    function icon(key: Parameters<typeof setIcon>[1]) {
        const slot = document.createElement('span');
        setIcon(slot, key, '', 18);
        slot.removeAttribute('aria-label');
        slot.style.lineHeight = '0';
        return slot;
    }
    function render(key?: Section, returnTo?: Section) {
        const oldHeight = panel.offsetHeight;
        section = key;
        panel.replaceChildren();
        let focus: HTMLButtonElement | undefined;
        if (key) {
            const back = row(labels[key], () => render(undefined, key));
            back.prepend(icon('back'));
            for (const choice of choices(key)) {
                const item = row(choice.name, () => {
                    choose(key, choice.value);
                    render(undefined, key);
                });
                item.value = choice.value;
                item.setAttribute('aria-pressed', String(choice.selected));
                if (choice.selected) {
                    const mark = icon('check');
                    mark.style.color = theme?.accent || '#b59aff';
                    item.append(mark);
                    focus = item;
                }
            }
        } else {
            for (const group of ['audio', 'subtitles', 'speed'] as const) {
                const entries = choices(group);
                if (!entries.length) {
                    continue;
                }
                const item = row(labels[group], () => render(group));
                const icons = { audio: 'sound', speed: 'speed', subtitles: 'captions' } as const;
                item.prepend(icon(icons[group]));
                const value = document.createElement('span');
                value.textContent = entries.find((entry) => entry.selected)?.name || '';
                Object.assign(value.style, {
                    color: theme?.muted || '#bbb6cc',
                    fontSize: '13px',
                    maxWidth: '46%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                });
                item.setAttribute('aria-description', value.textContent);
                item.append(value, icon('next'));
                if (group === returnTo) {
                    focus = item;
                }
            }
        }
        panel.scrollTop = 0;
        if (!reduced.matches && oldHeight && !panel.hidden) {
            panel.animate([{ height: oldHeight + 'px' }, { height: panel.offsetHeight + 'px' }], {
                duration: 200,
                easing: 'cubic-bezier(.16,1,.3,1)',
            });
            for (const child of panel.children) {
                child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: 'ease-out' });
            }
        }
        if (!panel.hidden) {
            (focus ?? panel.querySelector('button'))?.focus();
        }
    }
    function toggle(next: boolean) {
        if (next === open) {
            return;
        }
        open = next;
        trigger.setAttribute('aria-expanded', String(open));
        // Cancelling a running animation rejects its finished promise.
        void motion?.finished.catch(() => {});
        motion?.cancel();
        panel.inert = !open;
        if (open) {
            panel.hidden = true;
            render();
            panel.hidden = false;
            panel.querySelector('button')?.focus({ preventScroll: true });
        }
        element.dispatchEvent(new Event('toggle'));
        if (reduced.matches || !panel.animate) {
            panel.hidden = !open;
            return;
        }
        const a = trigger.getBoundingClientRect();
        const b = panel.getBoundingClientRect();
        const small = {
            transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})`,
            opacity: 0,
        };
        const large = { transform: 'none', opacity: 1 };
        motion = panel.animate(open ? [small, large] : [large, small], {
            duration: open ? 260 : 180,
            easing: 'cubic-bezier(.45,0,.2,1)',
        });
        motion.onfinish = () => {
            if (!open) {
                panel.hidden = true;
            }
        };
        Array.from(panel.children)
            .reverse()
            .forEach((child, i) =>
                child.animate(open ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], {
                    duration: open ? 110 : 70,
                    delay: open ? 135 + i * 35 : 0,
                    fill: open ? 'backwards' : 'forwards',
                    easing: 'cubic-bezier(.16,1,.3,1)',
                })
            );
    }
    trigger.onclick = () => toggle(!open);
    element.addEventListener(
        'keydown',
        (event) => {
            if (!open) {
                return;
            }
            if (event.key === 'Escape') {
                event.stopPropagation();
                event.preventDefault();
                if (section) {
                    render(undefined, section);
                } else {
                    toggle(false);
                    trigger.focus();
                }
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const items = Array.from(panel.querySelectorAll('button'));
                const index = items.findIndex((item) => item === document.activeElement);
                items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
            }
        },
        { signal }
    );
    const dismissOutside = (event: Event) => {
        if (open && event.target instanceof Node && !element.contains(event.target)) {
            toggle(false);
        }
    };
    document.addEventListener('pointerdown', dismissOutside, { signal });
    document.addEventListener('focusin', dismissOutside, { signal });
    const refresh = () => {
        if (open) {
            render(section && choices(section).length ? section : undefined);
        }
    };
    video.textTracks?.addEventListener?.('addtrack', refresh, { signal });
    video.textTracks?.addEventListener?.('removetrack', refresh, { signal });
    return {
        element,
        panel,
        isOpen: () => open,
        setOptions(choices: AudioChoice[], selected: number) {
            audio = choices;
            selectedAudio = selected;
            refresh();
        },
    };
}
