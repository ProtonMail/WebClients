import { createStreamLoader } from './createStreamLoader';
import { createVideoTrackMenu } from './createVideoTrackMenu';
import { keepCaptionsAboveControls } from './keepCaptionsAboveControls';
import { setIcon, styleControl } from './streamControls';
import { createStreamSlider } from './streamSlider';

export interface VideoControlLabels {
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    volume: string;
    seek: string;
    speed: string;
    audio: string;
    dtsUnavailable: string;
    subtitles: string;
    off: string;
    settings: string;
    theme?: { background: string; text: string; muted: string; border: string; accent: string };
    fullscreen: string;
    exitFullscreen: string;
    loading: string;
    resumePlayback: string;
}

export interface AudioChoice {
    id: number;
    name: string;
}

function formatTime(seconds: number) {
    const total = Math.floor(Math.max(0, seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainder = String(total % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

function createButton(primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    styleControl(button, primary);
    return button;
}

// Use DOM properties only. A sandboxed preview cannot load stylesheets or run application code.
export function createVideoControls(
    video: HTMLVideoElement,
    labels: VideoControlLabels,
    actions: {
        toggle: () => void;
        seek: (seconds: number) => void;
        selectAudio: (id: number) => void;
        durationHint?: number;
    }
) {
    const surface = document.createElement('div');
    Object.assign(surface.style, {
        position: 'relative',
        width: '100%',
        height: '100%',
        background: 'black',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: 'minmax(0, 1fr)',
    });
    Object.assign(video.style, {
        display: 'block',
        width: '100%',
        height: '100%',
        minHeight: '0',
        objectFit: 'contain',
    });
    video.controls = false;
    video.tabIndex = 0;
    surface.append(video);
    const listeners = new AbortController();
    const { signal } = listeners;
    const tracks = createVideoTrackMenu(video, labels, actions.selectAudio, signal);
    const playback = document.createElement('div');
    const row = document.createElement('div');
    const time = document.createElement('span');
    const loading = createStreamLoader(labels.loading);
    const play = createButton(true);
    const pausedOverlay = createButton();
    Object.assign(pausedOverlay.style, {
        position: 'absolute',
        gridArea: '1 / 1',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '64px',
        height: '64px',
        border: '1px solid #ffffff42',
        backdropFilter: 'blur(14px)',
        backgroundColor: '#171325b8',
        boxShadow: '0 4px 24px #09061636',
    });
    pausedOverlay.hidden = true;
    pausedOverlay.onpointerenter = () => {
        pausedOverlay.style.backgroundColor = '#6545da';
    };
    pausedOverlay.onpointerleave = () => {
        pausedOverlay.style.backgroundColor = '#171325b8';
    };
    setIcon(pausedOverlay, 'play', labels.resumePlayback, 28);
    const mute = createButton();
    const fullscreen = createButton();
    const timeline = createStreamSlider(labels.seek, formatTime);
    const sound = createStreamSlider(labels.volume);
    const seek = timeline.input;
    const volume = sound.input;
    Object.assign(playback.style, {
        position: 'absolute',
        insetInline: '0',
        bottom: '0',
        display: 'grid',
        padding: '48px clamp(14px, 3%, 32px) 14px',
        background: 'linear-gradient(transparent, rgba(6,5,14,.72) 42%, rgba(6,5,14,.94))',
        transition: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'none' : 'opacity 200ms',
        color: '#fff',
        colorScheme: 'dark',
        font: '500 14px/1.4 Geist, system-ui, sans-serif',
    });
    const volumeGroup = document.createElement('div');
    Object.assign(volumeGroup.style, { display: 'flex', alignItems: 'center' });
    volumeGroup.append(mute, sound.element);
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const updateVolumeWidth = () => {
        const expanded = !finePointer.matches || volumeGroup.matches(':hover, :focus-within');
        const expandedWidth = surface.clientWidth < 480 ? '64px' : '90px';
        sound.element.style.width = expanded ? expandedWidth : '0px';
        sound.element.style.opacity = expanded ? '1' : '0';
    };
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        sound.element.style.transition = 'width 180ms ease, opacity 160ms ease';
    }
    for (const event of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) {
        volumeGroup.addEventListener(event, updateVolumeWidth, { signal });
    }
    const updateLayout = () => {
        const compact = surface.clientWidth < 480;
        updateVolumeWidth();
        sound.element.hidden = surface.clientWidth < 380;
        tracks.panel.style.maxHeight = Math.max(60, surface.clientHeight - 100) + 'px';
        row.style.gap = compact ? '2px' : '10px';
        time.style.fontSize = compact ? '12px' : '14px';
        time.style.marginInlineStart = compact ? '2px' : '8px';
    };
    Object.assign(row.style, { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' });
    Object.assign(time.style, { fontVariantNumeric: 'tabular-nums', marginInlineEnd: '8px' });
    seek.style.width = '100%';
    seek.style.direction = 'ltr';
    seek.step = '0.1';
    volume.max = '1';
    volume.step = '0.05';
    let dragPointer: number | undefined;
    let queuedPosition: number | undefined;
    let seekTimer: ReturnType<typeof setTimeout> | undefined;
    let pendingPosition: number | undefined;
    let knownDuration = 0;
    const position = () => queuedPosition ?? pendingPosition ?? video.currentTime;
    const updateTime = () => {
        if (pendingPosition === undefined || !knownDuration) {
            const hint = actions.durationHint ?? 0;
            const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : hint;
            knownDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
        }
        seek.disabled = !knownDuration;
        seek.max = String(knownDuration);
        if (dragPointer === undefined) {
            seek.value = String(position());
        }
        const currentTime = formatTime(dragPointer !== undefined ? seek.valueAsNumber : position());
        time.textContent = knownDuration ? `${currentTime} / ${formatTime(knownDuration)}` : currentTime;
        timeline.paint();
        timeline.paintBuffer(video.buffered);
        seek.setAttribute('aria-valuetext', currentTime);
    };
    const updateVolume = () => {
        const muted = video.muted || video.volume === 0;
        setIcon(mute, muted ? 'muted' : 'sound', muted ? labels.unmute : labels.mute);
        volume.value = String(video.muted ? 0 : video.volume);
        sound.paint();
    };
    const nativeVideo = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    const isFullscreen = () => surface.ownerDocument.fullscreenElement === surface;
    const canFullscreen = () => !!surface.ownerDocument.fullscreenEnabled && !!surface.requestFullscreen;
    const updateFullscreen = () => {
        setIcon(
            fullscreen,
            isFullscreen() ? 'collapse' : 'expand',
            isFullscreen() ? labels.exitFullscreen : labels.fullscreen
        );
    };
    fullscreen.hidden = !canFullscreen() && !nativeVideo.webkitEnterFullscreen;

    playback.addEventListener(
        'keydown',
        (event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.stopPropagation();
            }
        },
        { signal }
    );
    function updateTimeWhileSeeking() {
        const position = formatTime(seek.valueAsNumber);
        time.textContent = `${position} / ${formatTime(knownDuration)}`;
        timeline.paint();
        seek.setAttribute('aria-valuetext', position);
    }
    // A single seek must clear old captions immediately. Only defer subsequent requests in a burst.
    const burstWindow = 100;
    let lastRequest = -Infinity;
    function queueSeek(target: number) {
        if (seek.disabled || !Number.isFinite(target)) {
            return;
        }
        clearTimeout(seekTimer);
        queuedPosition = undefined;
        const now = performance.now();
        const rapid = now - lastRequest < burstWindow;
        lastRequest = now;
        if (Math.abs(position() - target) > 0.05) {
            if (rapid) {
                queuedPosition = target;
                seekTimer = setTimeout(() => {
                    queuedPosition = undefined;
                    if (!seek.disabled) {
                        actions.seek(target);
                    }
                    updateTime();
                }, burstWindow);
            } else {
                actions.seek(target);
            }
        }
        updateTime();
    }
    play.addEventListener('click', actions.toggle, { signal });
    pausedOverlay.addEventListener(
        'click',
        () => {
            video.focus({ preventScroll: true });
            actions.toggle();
        },
        { signal }
    );
    video.addEventListener(
        'keydown',
        (event) => {
            if (event.key === ' ') {
                event.preventDefault();
                if (!event.repeat) {
                    actions.toggle();
                }
            } else if (!seek.disabled && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                event.preventDefault();
                const next = position() + (event.key === 'ArrowRight' ? 5 : -5);
                queueSeek(Math.max(0, Math.min(knownDuration, next)));
            }
        },
        { signal }
    );
    video.addEventListener('click', actions.toggle, { signal });
    seek.addEventListener(
        'pointerdown',
        (event) => {
            if (!event.isPrimary || event.button !== 0) {
                return;
            }
            clearTimeout(seekTimer);
            queuedPosition = undefined;
            dragPointer = event.pointerId;
        },
        { signal }
    );
    const cancelDrag = () => {
        if (dragPointer !== undefined) {
            dragPointer = undefined;
            updateTime();
        }
    };
    const cancelPointer = (event: PointerEvent) => {
        if (dragPointer === event.pointerId) {
            cancelDrag();
        }
    };
    seek.addEventListener('pointercancel', cancelPointer, { signal });
    seek.addEventListener('lostpointercapture', cancelPointer, { signal });
    seek.addEventListener('contextmenu', cancelDrag, { signal });
    window.addEventListener('blur', cancelDrag, { signal });
    seek.addEventListener('input', updateTimeWhileSeeking, { signal });
    seek.addEventListener(
        'change',
        () => {
            // Native ranges can dispatch change before pointerup. Keyboard changes have no pointer events.
            if (dragPointer === undefined) {
                queueSeek(seek.valueAsNumber);
            }
        },
        { signal }
    );
    document.addEventListener(
        'pointerup',
        (event) => {
            if (dragPointer === event.pointerId) {
                dragPointer = undefined;
                queueSeek(seek.valueAsNumber);
            }
        },
        { signal }
    );
    mute.addEventListener(
        'click',
        () => {
            if (video.volume === 0) {
                video.volume = 1;
                video.muted = false;
            } else {
                video.muted = !video.muted;
            }
        },
        { signal }
    );
    volume.addEventListener(
        'input',
        () => {
            video.volume = volume.valueAsNumber;
            video.muted = false;
        },
        { signal }
    );
    fullscreen.addEventListener(
        'click',
        () => {
            if (isFullscreen()) {
                void surface.ownerDocument.exitFullscreen().catch(() => {});
            } else if (canFullscreen()) {
                void surface.requestFullscreen().catch(() => {});
            } else {
                nativeVideo.webkitEnterFullscreen?.();
            }
        },
        { signal }
    );
    video.addEventListener('progress', () => timeline.paintBuffer(video.buffered), { signal });
    video.addEventListener('volumechange', updateVolume, { signal });

    document.addEventListener('fullscreenchange', updateFullscreen, { signal });
    updateTime();
    updateVolume();

    updateFullscreen();
    const tools = document.createElement('div');
    Object.assign(tools.style, { display: 'flex', alignItems: 'center', gap: '6px', marginInlineStart: 'auto' });
    tools.append(tracks.element, fullscreen);
    row.append(play, volumeGroup, time, tools);
    playback.append(timeline.element, row);
    surface.append(pausedOverlay, playback, loading.element);
    const captions = keepCaptionsAboveControls(video, playback, signal);
    const observer = new ResizeObserver(() => {
        updateLayout();
        captions.update();
    });
    observer.observe(surface);
    updateLayout();
    let keyboard = false;
    surface.addEventListener(
        'keydown',
        () => {
            keyboard = true;
        },
        { signal }
    );
    surface.addEventListener(
        'pointerdown',
        () => {
            keyboard = false;
        },
        { signal }
    );
    let idle: ReturnType<typeof setTimeout> | undefined;
    let hoveringControls = false;
    const hideControls = () => {
        if (
            video.paused ||
            video.ended ||
            tracks.isOpen() ||
            dragPointer !== undefined ||
            (keyboard && playback.contains(document.activeElement)) ||
            !loading.element.hidden
        ) {
            return;
        }
        if (playback.style.opacity !== '0') {
            playback.style.opacity = '0';
            playback.style.pointerEvents = 'none';
            captions.update();
        }
    };
    const showControls = () => {
        clearTimeout(idle);
        if (playback.style.opacity !== '1') {
            playback.style.opacity = '1';
            playback.style.pointerEvents = 'auto';
            captions.update();
        }
        if (!video.paused && !video.ended) {
            idle = setTimeout(() => {
                if (!hoveringControls) {
                    hideControls();
                }
            }, 2500);
        }
    };
    playback.addEventListener(
        'focusin',
        (event) => {
            if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
                keyboard = true;
            }
        },
        { signal }
    );
    for (const event of [
        'pointerenter',
        'pointermove',
        'pointerdown',
        'pointerup',
        'pointercancel',
        'focusin',
        'focusout',
        'keydown',
    ]) {
        surface.addEventListener(event, showControls, { signal });
    }
    playback.addEventListener(
        'pointerenter',
        (event) => {
            hoveringControls = event.pointerType !== 'touch';
        },
        { signal }
    );
    playback.addEventListener(
        'pointerleave',
        () => {
            hoveringControls = false;
            showControls();
        },
        { signal }
    );
    surface.addEventListener(
        'pointerleave',
        (event) => {
            if (event.pointerType !== 'touch') {
                hideControls();
            }
        },
        { signal }
    );
    for (const event of ['playing', 'pause', 'ended', 'waiting', 'seeked', 'canplay']) {
        video.addEventListener(event, showControls, { signal });
    }
    tracks.element.addEventListener(
        'toggle',
        () => {
            pausedOverlay.style.visibility = tracks.isOpen() ? 'hidden' : '';
            showControls();
        },
        { signal }
    );
    showControls();

    return {
        player: surface,
        showAudioUnavailable(message: string) {
            if (!mute.parentElement) {
                return;
            }
            mute.remove();
            sound.element.remove();
            const notice = document.createElement('div');
            notice.setAttribute('aria-live', 'polite');
            Object.assign(notice.style, {
                justifySelf: 'center',
                marginBottom: '6px',
                padding: '6px 12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(6, 5, 14, 0.85)',
                fontSize: '13px',
                textAlign: 'center',
            });
            playback.prepend(notice);
            notice.textContent = message;
        },
        setAudioTracks(choices: AudioChoice[], selected: number) {
            tracks.setOptions(choices, selected);
            updateLayout();
            showControls();
        },
        update(playing: boolean, pendingTime?: number) {
            pendingPosition = pendingTime;
            setIcon(play, playing ? 'pause' : 'play', playing ? labels.pause : labels.play);
            const buffering = pendingPosition !== undefined || (playing && video.readyState < video.HAVE_FUTURE_DATA);
            loading.show(buffering);
            // Keep one stable resume affordance, including during rapid pause/play cycles.
            pausedOverlay.hidden =
                playing || buffering || !!video.error || video.seeking || video.readyState < video.HAVE_CURRENT_DATA;
            updateTime();
        },
        dispose() {
            listeners.abort();
            observer.disconnect();
            captions.destroy();
            clearTimeout(idle);
            clearTimeout(seekTimer);
            loading.show(false);
            surface.remove();
        },
    };
}
