# Proton Stream in Drive

Proton Stream lets Drive preview and seek through large videos without downloading the whole file first. Drive owns file access and fallback. The sandbox owns parsing, playback and the video element. A driver connects the two through a bounded range reader, so adding another format does not require a new SDK integration or player UI.

## First driver

The first driver uses MediaBunny to read Matroska (MKV). Enable `DriveWebVideoStreaming` and open a Matroska video with browser-decodable tracks, for example H.264 and AAC. The browser supplies the controls. If streaming is unavailable, oversized videos show a download prompt without loading a thumbnail or buffering the file, regardless of the rollout value. Disabling the flag applies to the next preview and requires no file migration.

## From a file to a frame

```text
Drive preview                   Isolated iframe
  streaming.ts                    videoPlayer.sandboxed.ts
    mountVideoPlayer ── port ──►    createFileReader
    seekable SDK stream             MediaBunny driver
                                    mountPlayback → <video>
```

1. Drive checks the flag, stored video MIME type and EBML signature. WebM shares that signature, so the header alone is insufficient. The app loads the player on demand. Uploads and file classification stay unchanged.
2. The host gives the frame a port for one file. The frame can request one range at a time, up to 256 KiB, within the claimed size. It cannot supply a file ID or URL. Invalid requests, incomplete reads and playback failures lead back to Drive's existing preview paths. Startup returns a typed result. The host handles a failed result, a rejected call and a later playback failure through the same fallback. Closing the preview or falling back closes the port and destroys the frame.
3. The driver probes up to 16 MiB of metadata and chooses the first compatible audio track. It copies encoded packets into fragmented MP4 for MediaSource. The player owns the video element. An unbuffered seek cancels the current playback request and starts another at the preceding keyframe. Buffered seeks stay in the browser. Each unbuffered seek gets a fresh parser and reuses the frame’s block cache. After probing, the driver allows up to 32 MiB of reads and 32 MiB of encoded packets between MP4 fragment headers. Exceeding either limit triggers fallback, as does losing the current frame when freeing buffer space.

Partial reads cannot establish whole-file integrity or verify the file signature. Keep the parser inside the opaque frame. The visible media frame allows local blob playback, autoplay and fullscreen. It has no network or worker access.

## Adding support in follow-up MRs

| Change | Where it belongs | Regression to cover |
| --- | --- | --- |
| WebM, MP4 and QuickTime | Extend detection and MediaBunny input formats together. Keep container-specific output choices in the driver. | Seek and rewind in each container, including fragmented MP4. |
| Custom controls and track selection | Extend the driver with track choices. Attach shared controls in `mountPlayback`. | Switch languages while paused and playing without losing position. |
| Captions | Add an optional subtitle source per container. | Malformed cues leave playback working. |
| Dolby and TrueHD adapters | Try conversion after browser passthrough. Review worker permissions separately for TrueHD. | A decoder failure falls back to a compatible track. |
| MPEG transport streams | Add a driver for broadcast timestamps. Review upload classification separately. | TypeScript source files keep their verified text preview. |

A new driver implements `VideoPlaybackDriver`. It receives a range reader inside the frame, attaches media for each playback request, honors cancellation and releases resources on disposal. Keep SDK access in the host. Add fixtures and tests with each format.

## Tests

Run `pnpm --filter @proton/drive test:browser:stream` with Chromium, Firefox and WebKit installed. The synthetic 72-second MKV exercises native playback, a buffered seek, a seek to 65 seconds, rewind and disposal. Unit tests cover the port protocol and preview routing.
