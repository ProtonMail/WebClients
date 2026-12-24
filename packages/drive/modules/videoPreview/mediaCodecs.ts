// Closed sets shared with the host validator. Never send codec strings or track metadata.
export const videoFamilies = ['avc', 'hevc', 'vp8', 'vp9', 'av1', 'other'] as const;
export const audioFamilies = [
    'aac',
    'opus',
    'vorbis',
    'mp3',
    'flac',
    'ac3',
    'eac3',
    'dts',
    'dolby',
    'none',
    'other',
] as const;

export function classifyCodecs(video: string | null, audio: string | undefined, converted: boolean) {
    return {
        video: videoFamilies.find((family) => family === video) ?? 'other',
        audio: audio === undefined ? 'none' : (audioFamilies.find((family) => family === audio) ?? 'other'),
        converted,
    } as const;
}
