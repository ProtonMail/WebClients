import { z } from 'zod';

import { audioFamilies, videoFamilies } from './mediaCodecs';

// Validate on the host. The sandbox only imports the type and the codec classifier.
export const mediaProfileSchema = z.strictObject({
    video: z.enum(videoFamilies),
    audio: z.enum(audioFamilies),
    converted: z.boolean(),
    details: z
        .strictObject({
            format: z.enum(['mp4', 'quicktime', 'mkv', 'webm']),
            duration: z.number().positive().optional(),
            audioTracks: z.int().min(0).max(32),
            channels: z.int().positive().optional(),
            sampleRate: z.int().positive().optional(),
            outputCodec: z.enum(['aac', 'opus']).optional(),
            fps: z.number().nonnegative().optional(),
            videoMbps: z.number().nonnegative().optional(),
            audioKbps: z.number().nonnegative().optional(),
        })
        .optional(),
});
export type MediaProfile = z.infer<typeof mediaProfileSchema>;
