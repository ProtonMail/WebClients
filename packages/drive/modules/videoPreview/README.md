# Proton Stream in Drive

Proton Stream lets Drive preview and seek through large videos without downloading the whole file first. Drive owns file access and fallback. The sandbox owns parsing, playback and the video element. A driver connects the two through a bounded range reader, so adding another format does not require a new SDK integration or player UI.

## First driver

The first driver uses MediaBunny to read Matroska (MKV), WebM, MP4 (including fragmented MP4) and QuickTime (MOV). Enable `DriveWebVideoStreaming` and open a supported file with browser-decodable tracks, for example H.264 and AAC. The sandbox mounts shared playback controls with a seek bar, buffering status, volume, speed and fullscreen. If streaming is unavailable, oversized videos show a download prompt without loading a thumbnail or buffering the file, regardless of the rollout value. Disabling the flag applies to the next preview and requires no file migration.

Keep Proton Stream changes behind `DriveWebVideoStreaming`. Preserve the native preview routing and stream behavior when the flag is off. Apply shared fixes to the existing preview when the bug also occurs with the flag off, and cover that path with a regression test.

## Preview controls

Drive keeps the splash visible until the player reports its first playable frame. The sandbox sends `canplay` over the existing file port. This notification does not change reader priority. Subsequent stalls and seeks show a small ring after 180 ms. Pausing exposes a central resume button. Playback settings include speed, audio when several tracks are playable, and subtitles when available. The host supplies the theme colors and translated labels when the player mounts.

## From a file to a frame

```mermaid
flowchart TD
    subgraph Host["Drive preview"]
        Open["Open a video"] --> Eligible{"Flag enabled and file eligible?"}
        Standard["Load the standard player"]
        Dolby["Replace the frame and load the audio conversion player once"]
        Ranges["Serve bounded file ranges from Drive"]
        Report["Record the failure locally and send only selected player failures to Sentry"]
        Fallback["Use the usual preview or offer a download"]
    end
    subgraph Frame["Isolated player iframe"]
        Probe["MediaBunny reads the container and tracks"]
        NeedsDolby{"Does a selectable track need audio conversion?"}
        Remux["Package video and audio for the browser"]
        Convert["Decode Dolby or DTS Core audio and encode stereo AAC or Opus"]
        Video["Browser decodes video and audio and shows the first picture"]
        Captions["Find embedded subtitles with the MKV/WebM or MP4/MOV reader"]
        Cues["Read text as needed and display cues for the selected track"]
        Failure["Return a playback failure code"]
    end
    Eligible -->|Yes| Standard
    Eligible -->|No| Fallback
    Standard --> Probe
    Probe <-->|Range requests and bytes| Ranges
    Probe --> NeedsDolby
    Probe -->|Unreadable or unsupported tracks| Failure
    NeedsDolby -->|No| Remux
    NeedsDolby -->|Yes, standard player is active| Dolby
    Dolby -->|Probe again before playback| Probe
    NeedsDolby -->|Yes, a convertible track is selected| Convert
    NeedsDolby -->|Yes, a compatible track is selected| Remux
    Convert --> Remux
    Convert -->|Conversion failure| Failure
    Remux --> Video
    Remux -->|Playback failure| Failure
    Video -->|Decode failure| Failure
    Video --> Captions
    Captions --> Cues
    Captions <-->|Range requests and bytes| Ranges
    Failure --> Report --> Fallback
```

The decision to load FFmpeg considers all selectable audio tracks, so the menu can offer convertible tracks even when playback starts with a compatible one. A subtitle error leaves the video playing.

1. Drive checks the flag, stored video MIME type and file header. MKV and WebM share an EBML signature. MP4 and MOV usually start with `ftyp`. Older MOV files may start with `moov`, `mdat` or `wide`. MediaBunny identifies the actual format inside the frame. The app loads the player on demand. Uploads and file classification stay unchanged.
2. The host gives the frame a port for one file. The frame can request one range at a time, up to 256 KiB, within the claimed size. Drive serves the header it already inspected and passes the open SDK stream to the first player for the remaining bytes. On a cache miss, the host reads a 4 MiB page or the remaining bytes up to the end of the file. When the first media page is needed or reads become sequential, Drive can download and decrypt two upcoming pages concurrently. If both are still pending halfway through a page, Drive can open a third background reader. Pause, seek, and five seconds of inactivity release background download slots. Each background reader uses a separate SDK downloader for the same revision. Demand reads reuse in-flight pages and have a dedicated reader for cache misses. Clients without revision access prefetch one page on their existing stream. It keeps the four most recently used pages in memory so that interleaved reads of nearby or distant metadata and tracks can reuse the bytes. Invalid requests, incomplete reads and playback failures lead back to Drive's existing preview paths. If the fallback uses the Service Worker, Drive waits for it to control the tab before handing the media URL to the browser. Closing the preview aborts the SDK downloader. Disposing the player closes both ports, clears its cache and destroys the frame.
3. The driver probes up to 16 MiB of metadata, including any duration lookup for fragmented MP4. MKV uses the first compatible audio track. The other formats keep the primary soundtrack and fall back to native playback if it is unsupported. WebM stays in WebM. Other inputs use fragmented MP4. MP4 and MOV with an initial video gap over 250 ms go back to native playback to avoid a stall at time zero. The player owns the video element. An unbuffered seek cancels the current playback request and starts another at the preceding keyframe. Buffered seeks stay in the browser. Each unbuffered seek gets a fresh parser and reuses the frame’s block cache. After probing, the driver allows up to 32 MiB of reads and 32 MiB of encoded packets between MP4 fragments or WebM clusters. Exceeding either limit triggers fallback, as does losing the current frame when freeing buffer space.
4. A driver can offer compatible audio tracks by ID. Track names stay inside the sandbox. Changing tracks restarts playback at the same position and can briefly buffer. Later seeks reuse the selected ID. The controls remember play or pause while the new source loads.

Partial reads cannot establish whole-file integrity or verify the file signature. Keep the parser inside the opaque frame. The visible media frame allows local blob playback, autoplay and fullscreen. It has no network or worker access.

MP4 and MOV with a selected AAC-LC track that describes its channels in a Program Config Element hand off to a native video element with Proton Stream controls. Drive serves the original file through the download Service Worker. Browser Media Source support checks can accept AAC-LC and then fail on this layout when the player appends the remuxed stream. The fallback uses `unsupported_aac_layout` and requires the existing Proton Stream flag. This native path shows subtitle tracks exposed by the browser. It does not offer the sandbox's audio track picker or embedded subtitle reader.

## Dolby Digital, Dolby Digital Plus and DTS Core

Proton Stream starts with the standard player sandbox. It copies AC-3, E-AC-3 and DTS as-is when the browser can play the original track through Media Source. If a selectable audio track needs conversion, the initial metadata probe asks the host to open the audio conversion player once, before playback starts. The two builds use the same iframe title and network policy. The host also gives the audio conversion player the [FFmpeg WebAssembly decoder](ffmpeg/README.md) through the sandbox asset channel. The audio conversion player repeats the metadata probe. For conversion, FFmpeg decodes the audio, then the player mixes it down to stereo and MediaBunny encodes it as AAC or Opus, depending on browser support. The conversion keeps the picture and timestamps, bounds packet sizes and limits silence padding. Conversion supports 1, 2, 6 or 8 channels and audio gaps of up to one second. Dolby Atmos metadata is not preserved by stereo conversion. MKV still prefers an audio track that can be copied when opening a preview. MP4 and MOV still start with their primary soundtrack.

MKV tracks identified as DTS Core (`dtsc`) can use the same sandbox and stereo encoder. The player interleaves video and audio reads by timestamp to prevent the video reader from exhausting the fragment budget while the decoder processes audio. If DTS conversion fails, playback retries once at the current position with software DTS disabled.

## Embedded subtitles

The player discovers embedded text tracks in MKV, WebM, MP4 and QuickTime after the first picture is ready. The track menu starts with subtitles off. Selecting a track reads ahead in the same isolated frame and renders native cues. A seek cancels the previous scan. Cues are bounded and expired cues are removed. The scan pauses at the cue limit and resumes as playback frees space. Subtitle reads reuse cached playback blocks, keep their own misses in a 1 MiB cache and yield to pending playback reads while the video is buffering. ASS and SSA tracks supply plain dialogue without their original styling. Unsupported or malformed subtitle tracks and distant seeks without an index can leave captions unavailable. The parser does not read subtitles in live WebM clusters with unknown sizes.

The [MP4 and MOV subtitle reader](mp4/subtitles.ts) works with MP4, which is based on the ISO Base Media File Format (ISO BMFF), and the closely related QuickTime File Format used by MOV. Both organize track metadata and media data in boxes. A sample is one timed piece of a track's data, such as a subtitle entry or a gap with no text.

For non-fragmented MP4 and MOV, the sandbox scans up to 4 MiB of movie metadata. It indexes only supported text tracks (`tx3g` or QuickTime `text`) and requests their samples by offset as playback advances. Chapter tracks and tracks over the sample budget are omitted. Fragmented movies and other subtitle formats are follow-ups.

## Diagnosing fallbacks

A driver returns a `Result`. The sandbox converts exceptions into the codes in `playbackError.ts`. Drive validates the startup result and later failure messages before closing the frame and trying its usual player. Closing a preview or replacing a pending seek does not count as a failure.

Open **Video diagnostics** (the bug icon) in the Drive preview header or on a public preview. The dialog shows local file, video and audio information. Average bitrate uses the claimed file size and duration, including every track and container overhead. Per-track bitrate and frame rate are estimates over two seconds of encoded packets already read by the player. Drive read speed combines download, SDK caching and decryption. It divides bytes from the last eight completed page reads by their combined active time, counting overlaps once and excluding idle gaps. It is not a standalone network speed test. Expand **Performance** for dropped frames and the last sampled decoder latency in streaming mode. These signals cannot establish GPU utilization or hardware acceleration. System CPU pressure and estimated JavaScript heap size depend on browser support and stay local to this panel. Only **Download logs** saves the JSON file. The host keeps the last 80 events, counters, and the first snapshot for each distinct issue in memory across player fallbacks. Closing the preview, navigating to another file or losing the whole tab discards the journal. No log is written to browser storage.

Version 2 exports elapsed milliseconds, browser family and major version, OS family, first frame and recovery times, seek requests, audio changes, superseded operations, read speed and latency, and sampled playback quality. The last 80 events stay local. A seek in the browser buffer needs no restart. A new parser can reuse frame blocks and host pages until eviction. The host counts header and page hits, prefetched hits, in-flight reuse and misses separately. A miss can still hit the SDK cache. Exact file size, duration, resolution, packet rates and audio properties stay in the dialog.

The player sends validated events and codec families over the existing port. Uncaught frame errors use a fixed diagnostic code without interrupting playback. ResizeObserver loop warnings and aborted operations are ignored. The local timeline marks completed foreground recoveries taking at least 3 seconds with `slow_recovery`, their cause and duration. These markers never trigger Sentry reports. After 30 seconds in the foreground the host records a timeout locally without forcing fallback. Timeouts, failed reads, unsupported files and expected fallbacks stay in the local export. Only allowlisted player failures trigger Sentry through the app's crash-report setting, once per distinct route, phase and code per preview. Only the technical snapshot goes to Sentry. The timeline stays local. Exclude names, track labels, languages, captions, media positions, raw exceptions, URLs and identifiers from both outputs.

Search Sentry for `component:drive-proton-stream`. Player warnings are grouped by phase and code. Use `errorType:sandbox_uncaught` for uncaught exceptions or `errorType:protocol` for invalid sandbox messages. Standard previews outside the flag still use `component:drive-video-preview`. Add `phase:startup`, `phase:range`, `phase:playback` or `phase:seek` to narrow the search. The format comes from the declared file type and is limited to `mkv`, `webm`, `mp4` and `quicktime`. Never include the original error, track metadata, file details or raw MIME parameters.

TODO(telemetry) — Measure eligible, skipped and attempted previews, time to first frame, completed and cancelled seeks, and the final outcome after fallback. Track each failure code alongside successes to calculate rates. A fallback event only records the handoff to the usual player. It cannot tell us whether the user ultimately watched the video.

TODO(telemetry) — Distinguish the detected container from the declared format. For early crashes without codec information, evaluate a separate sandbox probe with a strict byte and time budget. Report unknown when metadata is unavailable. Never log raw codec strings, track names or file details.

Optional subtitle failures stay in the local journal as `subtitle_discovery` or `subtitle_scan`.

## TODO — Resume playback after a network interruption

- [ ] **Automatic reconnection.** Let the SDK handle transient request retries. Agree with the SDK team on how to identify a recoverable interruption before `serveFileRanges` turns a failed read into `range_read`. Once the SDK supports safe recovery, have the Drive host open a fresh downloader for the same revision and resume the latest requested range. Bound attempts and back off between them. Preserve play or pause, position, audio and subtitle selections. Cancel stale work on seek, file change or close. Never retry permission or integrity failures automatically.
- [ ] **Player feedback.** Keep brief buffering quiet. During a persistent stall, show when the player is reconnecting. If recent reads consistently fall below the video’s bitrate and the buffer is draining, explain that the video cannot load fast enough to play smoothly. Avoid guessing whether the network or decryption is responsible. If playback cannot resume, show a clear error and a Retry action that keeps the last position.
- [ ] **Telemetry.** Measure how often playback stalls, how long recovery takes and whether it ends in automatic resume, manual retry, fallback or failure. Use aggregate counts and duration buckets. Exclude file identifiers, playback positions and network details. Keep ordinary stalls and timeouts out of Sentry.

Verify with a simulated connection loss during playback and during a seek, a VPN switch without an offline event, and a connection slower than the video bitrate. Check that a paused video stays paused and closing the preview stops all retries.

## Known issues

- AAC-LC with an explicit program configuration depends on native playback support. In a local trial with the reported six-channel track, WebCodecs advertised AAC support in Chromium, Firefox and WebKit, but only Chromium decoded the source packets successfully. The trial also produced AAC output in Chromium.
- Software DTS conversion is limited to MKV DTS Core. DTS-HD and DTS Express still depend on browser support. For MKV files, Proton Stream prefers a playable track. If all audio tracks are DTS and the browser cannot play them, the video continues with subtitles and a notice explaining how to listen in a compatible player.

## Adding support in follow-up MRs

The audio adapter uses the targeted [FFmpeg/WebAssembly build](ffmpeg/README.md) as a last resort when the browser cannot play AC-3, E-AC-3 or DTS Core directly. If another codec needs software decoding, evaluate extending this build. Enable only the decoders needed for supported tracks. Keep the FFmpeg revision, toolchain and build commands pinned so others can reproduce the binary. Measure compressed size and startup time before sharing a build across adapters. Verify that only previews that need conversion download the decoder and that decoding stays inside the isolated player.

| Change | Where it belongs | Regression to cover |
| --- | --- | --- |
| Load a new format-specific driver | Give it its own sandbox entry and select it from the bounded header check when possible. If selection requires track metadata, use a validated request from the initial sandbox probe. | Unrelated previews only request their own sandbox bundle. File parsing stays inside the opaque iframe with the same network restrictions. |
| Fragmented MP4 and other timed text formats | Extend the MP4 and QuickTime subtitle reader. | Unsupported tracks leave playback working. |
| TrueHD adapter | Prefer browser passthrough. Evaluate FFmpeg conversion only for unsupported tracks. Review worker permissions separately. | A decoder failure preserves the normal playback fallback. |
| TODO: WebCodecs for audio conversion | Evaluate it for tracks that cannot play with the original file. Probe actual decoding because a positive capability check can still fail on the source packets. | Verify audio channel mapping, synchronization and seeks before enabling a new conversion path. |
| MPEG transport streams | Add a driver for broadcast timestamps. Review upload classification separately. | TypeScript source files keep their verified text preview. |
| TODO: Performance and load testing | Compare browser-native playback and software conversion on large videos. Measure CPU usage, peak memory and GPU utilization during playback and repeated seeks. Load-test concurrent previews on a test environment and measure backend requests, bytes per second, latency and throttling responses. Use those results to set rate and concurrency limits for backend reads, cancel superseded reads, and back off on throttling. | Rapid seeks and concurrent previews stay within the backend read budget. Playback recovers after throttling. |

A sandbox entry supplies its driver and optional subtitle reader to `createPlayerApi`. The shared player does not import a container parser. MKV, WebM, MP4 and MOV currently share one MediaBunny driver. Separate builds for those formats still pull in both demuxers. Keep them together until the build can exclude enough format-specific code to justify separate bundles.

A new driver implements `VideoPlaybackDriver`. It receives a range reader inside the frame, attaches media for each playback request, honors cancellation and releases resources on disposal. Keep SDK access in the host. Add fixtures and tests for playback and bundle selection with each new driver.

## Tests

Run `pnpm --filter @proton/drive test:browser:stream` with Chromium, Firefox and WebKit installed. The synthetic 72-second videos exercise native playback, a buffered seek, a seek to 65 seconds, rewind and disposal. The shared VideoPlayer page object exercises the controls in the player document, including the audio menu, a delayed seek, fullscreen and a small layout. Unit tests cover the port protocol and preview routing.

To regenerate the format fixtures from the synthetic MKV, run these commands in `fixtures/` with FFmpeg. Copying the original H.264 stream into fragmented MP4 produces a one-second video offset. The aligned variant disables B-frames.

```sh
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy two-tracks.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy two-tracks.mov
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c copy -movflags frag_keyframe+empty_moov+default_base_moof delayed-video.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c:v libx264 -bf 0 -g 4 -c:a copy -movflags frag_keyframe+empty_moov+default_base_moof two-tracks-fragmented.mp4
ffmpeg -i two-tracks.mkv -map 0:v -map 0:a -c:v libvpx-vp9 -vf scale=160:90,format=yuv420p -g 4 -c:a libopus -ar 48000 -frame_duration 60 two-tracks.webm
ffmpeg -f lavfi -i 'testsrc2=size=160x90:rate=24' -f lavfi -i 'aevalsrc=0.12*sin(2*PI*440*t)|0.12*sin(2*PI*480*t)|0.12*sin(2*PI*520*t)|0.08*sin(2*PI*60*t)|0.12*sin(2*PI*560*t)|0.12*sin(2*PI*600*t):s=48000:c=5.1(side)' -t 2.2 -c:v libx264 -pix_fmt yuv420p -g 24 -c:a aac -aac_pce 1 -b:a 128k -movflags +faststart aac-program-config.mp4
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

The audio conversion test fixtures use short synthetic clips. Remux the first E-AC-3 track to exercise the MP4 input path.

```sh
ffmpeg -i eac3-5.1.mkv -map 0:v -map 0:a:0 -t 2.5 -c:v copy -c:a dca -strict -2 -b:a 768k dts-5.1.mkv
ffmpeg -i eac3-5.1.mkv -map 0:v -map 0:a:0 -c copy -movflags +faststart eac3-5.1.mp4
ffmpeg -f lavfi -i 'aevalsrc=0.15*sin(2*PI*440*t)|0.6*sin(2*PI*80*t):s=48000:c=FC+LFE' -frames:a 1 -c:a ac3 -b:a 96k ac3-mono-lfe.ac3
```

## AAC timing

For Matroska tracks with an indexed AAC-LC core, use the core sample rate and frame length in AudioSpecificConfig. Implicit HE-AAC doubles both the sample count and output rate. Correct millisecond rounding within 4 ms (at most a fifth of a frame) and anchor again at larger gaps or after a seek. Other formats keep their timestamps.
