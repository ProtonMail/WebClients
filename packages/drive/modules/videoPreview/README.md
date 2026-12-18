# Proton Stream in Drive

Proton Stream lets Drive preview and seek through large videos without downloading the whole file first. Drive owns file access and fallback. The sandbox owns parsing, playback and the video element. A driver connects the two through a bounded range reader, so adding another format does not require a new SDK integration or player UI.

## First driver

The first driver uses MediaBunny to read Matroska (MKV), WebM, MP4 (including fragmented MP4) and QuickTime (MOV). Enable `DriveWebVideoStreaming` and open a supported file with browser-decodable tracks, for example H.264 and AAC. The sandbox mounts shared playback controls with a seek bar, buffering status, volume, speed and fullscreen. If streaming is unavailable, oversized videos show a download prompt without loading a thumbnail or buffering the file, regardless of the rollout value. Disabling the flag applies to the next preview and requires no file migration.

## From a file to a frame

```text
Drive preview                   Isolated iframe
  streaming.ts                    videoPlayer.sandboxed.ts
    mountVideoPlayer ── port ──►    createFileReader
    seekable SDK stream             MediaBunny driver
                                    mountPlayback → controls + <video>
```

1. Drive checks the flag, stored video MIME type and file header. MKV and WebM share an EBML signature. MP4 and MOV usually start with `ftyp`. Older MOV files may start with `moov`, `mdat` or `wide`. MediaBunny identifies the actual format inside the frame. The app loads the player on demand. Uploads and file classification stay unchanged.
2. The host gives the frame a port for one file. The frame can request one range at a time, up to 256 KiB, within the claimed size. It cannot supply a file ID or URL. Invalid requests, incomplete reads and playback failures lead back to Drive's existing preview paths. Startup returns a typed result. The host handles a failed result, a rejected call and a later playback failure through the same fallback. Closing the preview or falling back closes the port and destroys the frame.
3. The driver probes up to 16 MiB of metadata, including any duration lookup for fragmented MP4. MKV uses the first compatible audio track. The other formats keep the primary soundtrack and fall back to native playback if it is unsupported. WebM stays in WebM. Other inputs use fragmented MP4. MP4 and MOV with an initial video gap over 250 ms go back to native playback to avoid a stall at time zero. The player owns the video element. An unbuffered seek cancels the current playback request and starts another at the preceding keyframe. Buffered seeks stay in the browser. Each unbuffered seek gets a fresh parser and reuses the frame’s block cache. After probing, the driver allows up to 32 MiB of reads and 32 MiB of encoded packets between MP4 fragments or WebM clusters. Exceeding either limit triggers fallback, as does losing the current frame when freeing buffer space.
4. A driver can offer compatible audio tracks by ID. Track names stay inside the sandbox. Changing tracks restarts playback at the same position and can briefly buffer. Later seeks reuse the selected ID. The controls remember play or pause while the new source loads.

Partial reads cannot establish whole-file integrity or verify the file signature. Keep the parser inside the opaque frame. The visible media frame allows local blob playback, autoplay and fullscreen. It has no network or worker access.

## Embedded subtitles

The player discovers embedded text tracks in MKV, WebM, MP4 and QuickTime after the first picture is ready. The track menu starts with subtitles off. Selecting a track reads ahead in the same isolated frame and renders native cues. A seek cancels the previous scan. Cues are bounded and expired cues are removed. The scan pauses at the cue limit and resumes as playback frees space. Subtitle reads reuse cached playback blocks, keep their own misses in a 1 MiB cache and yield to pending playback reads while the video is buffering. ASS and SSA tracks supply plain dialogue without their original styling. Unsupported or malformed subtitle tracks and distant seeks without an index can leave captions unavailable. The parser does not read subtitles in live WebM clusters with unknown sizes.

The [MP4 and MOV subtitle reader](mp4/subtitles.ts) works with MP4, which is based on the ISO Base Media File Format (ISO BMFF), and the closely related QuickTime File Format used by MOV. Both organize track metadata and media data in boxes. A sample is one timed piece of a track's data, such as a subtitle entry or a gap with no text.

For non-fragmented MP4 and MOV, the sandbox scans up to 4 MiB of movie metadata. It indexes only supported text tracks (`tx3g` or QuickTime `text`) and requests their samples by offset as playback advances. Chapter tracks and tracks over the sample budget are omitted. Fragmented movies and other subtitle formats are follow-ups.

## Diagnosing fallbacks

A driver returns a `Result`. The sandbox converts exceptions into the codes in `playbackError.ts`. Drive validates the startup result and later failure messages before closing the frame and trying its usual player. Closing a preview or replacing a pending seek does not count as a failure.

Search Sentry for `component:drive-proton-stream` at debug level. Add `phase:startup`, `phase:range`, `phase:playback` or `phase:seek` to narrow the search. For example, `format:mp4 errorType:delayed_start` finds MP4 previews that fell back because the first picture was late. The format comes from the declared file type and is limited to `mkv`, `webm`, `mp4` and `quicktime`. Never include the original error, track metadata, file details or raw MIME parameters.

TODO(telemetry) — Measure eligible, skipped and attempted previews, time to first frame, completed and cancelled seeks, and the final outcome after fallback. Track each failure code alongside successes to calculate rates. A fallback event only records the handoff to the usual player. It cannot tell us whether the user ultimately watched the video.

Optional subtitle failures are reported at debug level with `component:drive-proton-stream`, `phase:subtitles` and either `errorType:subtitle_discovery` or `errorType:subtitle_scan`. The host reports each code once per preview. Unsupported containers and cancelled scans do not produce these reports.

## Adding support in follow-up MRs

| Change | Where it belongs | Regression to cover |
| --- | --- | --- |
| Load sandbox code by format | Use the detected format to load only the driver and optional decoders that the preview needs. | Format-specific code stays out of unrelated previews. File parsing stays inside the opaque iframe with the same network restrictions. |
| Fragmented MP4 and other timed text formats | Extend the MP4 and QuickTime subtitle reader. | Unsupported tracks leave playback working. |
| Dolby and TrueHD adapters | Try conversion after browser passthrough. Review worker permissions separately for TrueHD. | A decoder failure falls back to a compatible track. |
| MPEG transport streams | Add a driver for broadcast timestamps. Review upload classification separately. | TypeScript source files keep their verified text preview. |

A new driver implements `VideoPlaybackDriver`. It receives a range reader inside the frame, attaches media for each playback request, honors cancellation and releases resources on disposal. Keep SDK access in the host. Add fixtures and tests with each format.

## Tests

Run `pnpm --filter @proton/drive test:browser:stream` with Chromium, Firefox and WebKit installed. The synthetic 72-second videos exercise native playback, a buffered seek, a seek to 65 seconds, rewind and disposal. The shared VideoPlayer page object exercises the controls in the player document, including the audio menu, a delayed seek, fullscreen and a small layout. Unit tests cover the port protocol and preview routing.

To regenerate the format fixtures from the synthetic MKV, run these commands in `fixtures/` with FFmpeg. Copying the original H.264 stream into fragmented MP4 produces a one-second video offset. The aligned variant disables B-frames.

```sh
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy two-tracks.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy two-tracks.mov
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy -movflags frag_keyframe+empty_moov+default_base_moof delayed-video.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c:v libx264 -bf 0 -g 4 -c:a copy -movflags frag_keyframe+empty_moov+default_base_moof two-tracks-fragmented.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c:v libvpx-vp9 -vf scale=160:90,format=yuv420p -g 4 -c:a libopus -ar 48000 -frame_duration 60 two-tracks.webm
```

To regenerate the WebM subtitle fixture, export the MKV dialogue to WebVTT and add it to the existing WebM.

```sh
ffmpeg -i two-tracks.mkv -map 0:s:0 captions.vtt
ffmpeg -i two-tracks.webm -i captions.vtt -map 0 -map 1 -c copy with-subtitles.webm
```

Generate the timed text fixtures from the same MKV dialogue.

```sh
ffmpeg -i two-tracks.mkv -map 0:s:0 captions.srt
sed 's/First caption/Alternate first caption/;s/Later caption/Alternate later caption/' captions.srt > alternate.srt
ffmpeg -i two-tracks.mkv -i alternate.srt -map 0:v -map 0:a -map 0:s -map 1:s -c copy -c:s mov_text -metadata:s:s:0 language=eng -metadata:s:s:1 language=fra with-subtitles.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -map 0:s -c copy -c:s mov_text with-subtitles.mov
```

Generate the chapter fixtures using an FFmetadata file with two chapters named Opening chapter and Closing chapter, split at 30 seconds and ending at 72 seconds.

```sh
ffmpeg -i with-subtitles.mov -i chapters.ffmeta -map 0 -map_chapters 1 -c copy with-subtitles-and-chapters.mov
ffmpeg -i two-tracks.mp4 -i chapters.ffmeta -map 0 -map_chapters 1 -c copy chapters-only.mp4
```
