import { RoomEvent } from 'livekit-client';

export const MEETING_LOCKED_ERROR_CODE = 2502;
export const PROVIDER_FAILED_ERROR_CODE = 2902;

export const PIP_PREVIEW_ITEM_WIDTH = 480;
export const PIP_PREVIEW_ITEM_HEIGHT = 270;

export const JOIN_SOUND_NOTIFICATION_PARTICIPANT_LIMIT = 5;

export const REACTION_DISPLAY_DURATION_MS = 3_000;

export const RAISE_HAND_EMOJI = '✋';

export const PARTICIPANT_SET_EVENTS = [
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.Connected,
    RoomEvent.Reconnected,
];

// Captions agent lifecycle timings.
// How long the driver keeps trying to summon the agent. Shared with the give-up timeout, so the
// attempts and the local preference stop at the same time.
export const CAPTIONS_AGENT_WAIT_MS = 30_000;
const CAPTIONS_AGENT_RETRY_BACKOFF_MS = 3_000;
export const CAPTIONS_AGENT_DISABLE_GRACE_MS = 10_000;

// Delays before each attempt when summoning or admitting the agent, spanning the wait window.
export const CAPTIONS_AGENT_RETRY_DELAYS_MS = [
    0,
    ...Array<number>(Math.floor(CAPTIONS_AGENT_WAIT_MS / CAPTIONS_AGENT_RETRY_BACKOFF_MS)).fill(
        CAPTIONS_AGENT_RETRY_BACKOFF_MS
    ),
];

export const CAPTIONS_DISABLED_METADATA_KEY = 'captions_disabled';

export const WHITEBOARD_DISABLED_METADATA_KEY = 'whiteboard_disabled';

export const CHAT_MESSAGE_MAX_LENGTH = 2048;

export const CHAT_ATTACHMENT_MAX_SIZE = 100 * 1024 * 1024;

export const CHAT_ATTACHMENT_INLINE_MAX_SIZE = 5 * 1024 * 1024;

/** Downloaded chat files kept in memory, oldest released first; the newest is always kept. */
export const CHAT_ATTACHMENT_KEPT_MAX_SIZE = 150 * 1024 * 1024;

export const MEETING_CONTROLS_TOOLBAR_ID = 'meeting-controls-toolbar';
