import { c } from 'ttag';

import type { VideoControlLabels } from '@proton/file-preview/createVideoControls';

// Translate in the host so the sandbox needs neither the application nor its locale data.
export function getVideoLabels(): VideoControlLabels {
    return {
        play: c('Action').t`Play`,
        pause: c('Action').t`Pause`,
        mute: c('Action').t`Mute`,
        unmute: c('Action').t`Unmute`,
        volume: c('Label').t`Volume`,
        seek: c('Label').t`Playback position`,
        speed: c('Label').t`Playback speed`,
        subtitles: c('Label').t`Subtitles`,
        off: c('Action to disable subtitles').t`Off`,
        tracks: c('Label').t`Audio & subtitles`,
        audio: c('Label').t`Audio track`,
        dtsUnavailable: c('Info')
            .t`This preview can't play DTS audio. Download the video to watch it with sound in a compatible player.`,
        fullscreen: c('Action').t`Full screen`,
        exitFullscreen: c('Action').t`Exit full screen`,
        loading: c('Info').t`Loading video…`,
        resumePlayback: c('Action').t`Resume playback`,
    };
}
