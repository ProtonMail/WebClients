import type { AudioChoice, VideoControlLabels } from './createVideoControls';
import { setIcon, styleControl } from './streamControls';

function createField(select: HTMLSelectElement, text: string) {
    const field = document.createElement('div');
    const label = document.createElement('label');
    const caption = document.createElement('span');
    caption.textContent = text;
    Object.assign(caption.style, { fontSize: '12px', fontWeight: '600', color: '#d0c9ef' });
    Object.assign(label.style, { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '6px' });
    Object.assign(select.style, {
        font: 'inherit',
        maxWidth: '100%',
        minHeight: '32px',
        color: 'inherit',
        backgroundColor: '#302f3b',
        border: '1px solid #ffffff24',
        borderRadius: '6px',
        padding: '4px 8px',
    });
    label.append(caption, select);
    field.append(label);
    return field;
}

export function createVideoTrackMenu(
    video: HTMLVideoElement,
    labels: VideoControlLabels,
    selectAudio: (id: number) => void,
    signal: AbortSignal
) {
    const audio = document.createElement('select');
    audio.setAttribute('aria-label', labels.audio);
    audio.addEventListener('change', () => selectAudio(Number(audio.value)), { signal });
    const element = document.createElement('details');
    const summary = document.createElement('summary');
    const panel = document.createElement('div');
    Object.assign(element.style, { colorScheme: 'dark' });
    styleControl(summary);
    summary.style.display = 'block';
    Object.assign(panel.style, {
        display: 'grid',
        gap: '12px',
        position: 'absolute',
        insetBlockEnd: '86px',
        insetInlineEnd: '3%',
        width: '240px',
        zIndex: '1',
        overflow: 'auto',
        maxHeight: 'calc(100vh - 100px)',
        boxSizing: 'border-box',
        boxShadow: '0 8px 32px #0008',
        maxWidth: '94%',
        backgroundColor: '#171621f5',
        padding: '16px',
        border: '1px solid #ffffff24',
        borderRadius: '18px',
    });

    const subtitles = document.createElement('select');
    subtitles.setAttribute('aria-label', labels.subtitles);
    const audioField = createField(audio, labels.audio);
    const subtitleField = createField(subtitles, labels.subtitles);
    panel.append(audioField, subtitleField);
    let textTracks: TextTrack[] = [];

    function refreshVisibility() {
        const hasAudio = audio.options.length > 1;
        const hasSubtitles = textTracks.length > 0;
        audioField.hidden = !hasAudio;
        subtitleField.hidden = !hasSubtitles;
        element.hidden = !hasAudio && !hasSubtitles;
        if (element.hidden) {
            element.open = false;
        }
        let label = labels.audio;
        if (hasSubtitles) {
            label = hasAudio ? labels.tracks : labels.subtitles;
        }
        setIcon(summary, 'tracks', label);
    }

    const syncSubtitles = () => {
        const selected = textTracks.findIndex((track) => track.mode === 'showing');
        subtitles.value = selected < 0 ? '' : String(selected);
    };
    const refreshSubtitles = () => {
        textTracks = Array.from(video.textTracks ?? []).filter(
            ({ kind }) => kind === 'subtitles' || kind === 'captions'
        );
        subtitles.replaceChildren(
            new Option(labels.off, ''),
            ...textTracks.map(
                (track, index) => new Option(track.label || track.language || String(index + 1), String(index))
            )
        );
        syncSubtitles();
        refreshVisibility();
    };
    subtitles.addEventListener(
        'change',
        () => {
            textTracks.forEach((track, index) => {
                track.mode = subtitles.value === String(index) ? 'showing' : 'disabled';
            });
        },
        { signal }
    );
    video.textTracks?.addEventListener?.('addtrack', refreshSubtitles, { signal });
    video.textTracks?.addEventListener?.('removetrack', refreshSubtitles, { signal });
    video.textTracks?.addEventListener?.('change', syncSubtitles, { signal });
    refreshSubtitles();
    element.append(summary, panel);

    element.addEventListener(
        'keydown',
        (event) => {
            if (event.key === 'Escape' && element.open) {
                event.preventDefault();
                event.stopPropagation();
                element.open = false;
                summary.focus();
            }
        },
        { signal }
    );
    document.addEventListener(
        'pointerdown',
        (event) => {
            if (element.open && event.target instanceof Node && !element.contains(event.target)) {
                element.open = false;
            }
        },
        { signal }
    );

    return {
        element,
        panel,
        setOptions(choices: AudioChoice[], selected: number) {
            audio.replaceChildren(
                ...choices.map(
                    ({ id, name }, index) =>
                        new Option([String(index + 1), name || labels.audio].join(' · '), String(id))
                )
            );
            audio.value = String(selected);
            refreshVisibility();
        },
    };
}
