# Personal Music Shortform Roadmap

This fork is being shaped into a single-app workflow for recording, editing, and publishing short-form music tutorials.

The goal is not to build a generic video editor. The goal is to build a focused desktop tool for this workflow:

1. Record synth, plugin, DAW, or full-screen sessions.
2. Open the result immediately in a vertical-first editor.
3. Clean up dead time and rebalance speech vs music quickly.
4. Add subtitles, CTA templates, and lightweight motion/effect polish.
5. Export platform-ready videos and publish without leaving the app when practical.

## Product Direction

The product should act like a "music shortform studio":

- Vertical-first by default, while still supporting horizontal sessions.
- Fast enough for one-pass editing.
- Opinionated around tutorials, preset breakdowns, sound design walkthroughs, and before/after demos.
- Built around reusable presets and templates instead of manual reconfiguration every time.

## Current Status

This section is the source of truth for what is actually usable right now in this fork.

### Shipped And User-Visible

- Session presets in the recording HUD.
- Vertical-first editor flow with aspect-ratio presets.
- Bundled Keysee integration on Windows.
- Mouse spotlight and cursor-follow framing.
- Manual horizontal framing for vertical edits.
- Local Whisper subtitle generation through the local GGML CLI path.
- CTA/social template insertion in a basic form.
- MediaPipe-based webcam remove-background mode.
- Webcam cutout with custom image background.
- Webcam denoise control.
- Safe-zone-aware preview and export layout for TikTok / Reels / Shorts style outputs.

### Recently Hardened

- Pause / resume now keeps separate `mic` and `system` stems aligned with the main capture.
- Social publishing accepts only approved MP4 exports instead of arbitrary renderer-supplied paths.
- Social provider tokens are encrypted at rest through Electron `safeStorage`.
- Social uploads run provider-by-provider with file-backed blobs to avoid the worst main-process memory spikes.

### Implemented Foundation, But Not Yet Product-Ready

- Separate raw `mic` and `system` audio assets are carried through recording/session/project/export plumbing.
- Audio mix state, ducking math, and automation data structures exist in code.
- These audio features are **not yet a finished user-visible workflow**.
- In practice, `audio lanes` and `gain automation` should still be treated as not shipped until they are clearly exposed, editable, and verified in the editor UI.

### Experimental / Surfaced In UI, But Still Needs Hardening

- User-visible audio lanes workflow.
- User-visible gain envelope editing workflow.
- Silence removal / filler-word auto-editing.
- VST3 hosting and voice-chain processing.
- Publish desk and connected-account flows.
- AI remove-background backend (`RVM ONNX CUDA`).

### Explicitly Not Shipped Yet

- Webcam custom **video** background.
- Beat-aware effects and export packs.

## Primary Workflow To Optimize

The ideal session should look like this:

1. Pick a recording preset such as `Vertical Tutorial`, `Preset Breakdown`, or `Before/After Demo`.
2. Record with the right capture plugins already enabled.
3. Open directly into a vertical project with safe zones, layout presets, subtitle style, and CTA defaults already applied.
4. Run one-click assists:
   - generate subtitles
   - remove silence
   - auto-duck music under speech
   - insert intro/outro CTA
5. Make only a few manual edits:
   - trim mistakes
   - tweak audio envelopes
   - reposition webcam or overlays
6. Export platform-ready outputs.
7. Publish or hand off to platform upload with title, caption, tags, and assets already prepared.

## Roadmap

### Immediate Continuation Priorities

These items should stay explicitly in the near-term execution path while the broader phases below are implemented.

- Editing polish and subtitle workflow:
  - transition presets:
  - `zoom punch`
  - `whip pan`
  - `blur cut`
  - `dip to color`
  - subtitle style presets
  - subtitle cleanup tools:
  - merge
  - split
  - replace
  - punctuation cleanup
  - keyword emphasis
  - speaker emphasis
  - hook/title overlays tied to subtitle timing
- Template and brand system:
  - full `Template Library`, not only CTA blocks
  - `Brand Kit`:
  - fonts
  - colors
  - logos
  - handles
  - CTA defaults
- AI webcam isolation:
  - full `AI Remove Background` backend based on `RVM ONNX CUDA`
- Audio engine and mic workflow:
  - `VST3` host for the microphone track
  - save/load of chain presets
  - plugin scanning
  - crash-isolated native helper
  - parameter persistence
- Audio editing UX:
  - waveform display for `mic` and `system`
  - speech-region highlighting
  - silence detection / remove dead air
  - one-click actions:
  - mute selection
  - fade in
  - fade out
  - auto fade around cuts
  - plugin automation lanes
  - automation of `VST` parameters
  - loudness leveling

## Phase 1: Vertical-First Recording Presets

Status: `Partially shipped`

Outcome: start every session in the correct format without setup friction.

- Done:
  - `Session Presets` exist as a saved top-level concept.
  - Current defaults include:
  - `Vertical Tutorial`
  - `Vertical Demo`
  - `Horizontal Lesson`
  - `Preset Breakdown`
  - `Before / After`
- Still needed:
  - make the preset payload more complete and reliable:
  - aspect ratio
  - default background mode
  - default webcam layout
  - enabled recording plugins
  - subtitle style
  - export target
  - CTA pack
  - platform safe zones for TikTok, Reels, and Shorts overlays
  - recording markers and hotkeys during capture so edit points are easy to find later

## Phase 1.5: Webcam Subject Isolation

Status: `Partially shipped`

Outcome: webcam footage looks usable without a green screen and stays consistent between preview and export.

- Keep the main screen layer background-free in this fork.
- Treat background replacement as a webcam-only feature, not a canvas wallpaper feature.
- Keep `MediaPipe` as the shipping/default remove-background path until the stronger AI backend is proven stable on the target machine.
- `v1` status:
  - done:
  - local segmentation in the editor and export pipeline via MediaPipe `Image Segmenter`
  - support local model assets, bundled with the app or resolved from local files
  - support these webcam output modes:
    - cutout only
    - cutout + custom image background
  - keep preview/export compositing aligned closely enough for normal use
  - still needed:
    - cutout + blur
    - cutout + custom video background
    - workerized segmentation path if preview stalls
    - stronger controls for:
    - segmentation quality
    - edge feather
    - mask threshold
    - background blur strength
    - cleaner preview/export parity guarantees
    - mask caching / reuse strategy for export
- Add project support for:
  - chosen segmentation model
  - webcam background mode
  - custom image/video asset references
  - quality controls and thresholds
- `v2` path if `v1` is not fast enough on Windows:
  - move segmentation to a native Windows backend using ONNX Runtime / WinML / DirectML
  - prefer GPU execution when a DirectX 12-capable adapter is exposed by the host
  - for the user's `P104-100 8GB`, GPU execution is plausible only if the driver exposes the card as a usable DX12 adapter; this is an engineering inference, not a guarantee
  - keep MediaPipe worker mode as the fallback path when native GPU inference is unavailable
- Immediate remaining target for this phase:
  - custom video background
  - quality controls
  - mask cleanup controls

## Phase 1.75: AI Webcam Remove Background

Status: `Not shipped`

Outcome: higher-quality subject isolation for headphones, hair edges, and gaps that the lightweight MediaPipe path misses.

- Add a second webcam background mode:
  - `Original`
  - `Fast Remove Background` (`MediaPipe`)
  - `AI Remove Background` (`RVM ONNX`)
- Keep `MediaPipe` as the default because it has no heavy runtime dependencies and already works in preview/export.
- Target model:
  - `RobustVideoMatting`
  - start with `rvm_mobilenetv3_fp32.onnx`
  - prefer `fp32` on the user's `P104-100` because Pascal-class cards are not the ideal target for fp16 inference
- Planned processing order:
  - webcam frame
  - temporal webcam denoise
  - `RVM` alpha matte / foreground output
  - optional edge feather / cleanup
  - final compositing into PiP or Vertical Stack
- Planned runtime architecture:
  - Python sidecar runtime inside the project/app environment
  - `onnxruntime-gpu`
  - persistent model session
  - recurrent state carried forward frame-to-frame (`r1`..`r4`) so matting stays temporally stable
  - explicit reset when the user seeks backwards, jumps far on the timeline, or changes webcam mode
- UX shape:
  - `AI Remove Background` is allowed to be slower than MediaPipe
  - quality is more important than real-time speed
  - if preview is too slow, AI mode may run as best-effort preview but must always run at full quality in export
- Fallback rules:
  - if the AI runtime is unavailable, stay on `MediaPipe`
  - do not silently pretend the AI path is active when it has fallen back
  - surface backend status clearly in the editor
- Current blocker found on this machine:
  - `onnxruntime-gpu` installs inside a workspace-local Python venv
  - `CUDAExecutionProvider` is visible in `onnxruntime`
  - creating an `RVM` session currently falls back to CPU because the CUDA runtime DLL stack is incomplete
  - the first hard failure observed was missing `cublasLt64_12.dll`
  - current environment therefore still ships `MediaPipe` as the working remove-background backend
- Next engineering steps for this phase:
  - finish a self-contained CUDA runtime bootstrap inside the workspace/app environment
  - verify that `RVM` actually binds to `CUDAExecutionProvider` on the user's `P104-100`
  - only after that, wire `AI Remove Background` into preview/export mode selection
  - add explicit backend diagnostics in settings so the user can see:
    - model found / not found
    - runtime ready / not ready
    - provider in use (`CUDA` / `CPU`)
  - once CUDA is stable, compare:
    - MediaPipe fast path
    - RVM AI path
    - export time
    - hair/headphone edge quality
    - PiP behavior versus Vertical Stack

Reference docs for this phase:

- Google AI Edge MediaPipe Image Segmenter: https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter/web_js
- ONNX Runtime DirectML Execution Provider: https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html
- Windows ML supported execution providers: https://learn.microsoft.com/windows/ai/new-windows-ml/supported-execution-providers
- RobustVideoMatting: https://github.com/PeterL1n/RobustVideoMatting
- ONNX Runtime CUDA Execution Provider: https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html

## Phase 2: Audio Capture And Voice Chain

Status: `Foundation partially done, product feature not shipped`

Outcome: poor mic hardware becomes usable inside the app.

- Done:
  - separate raw `mic` and `system` assets are recorded for new sessions
  - separate tracks are carried through project save/load and export plumbing
- Not shipped:
  - microphone input processing rack before recording
  - VST3 hosting support for Windows on the mic lane
- Add insert-chain support for:
  - gate
  - EQ
  - de-esser
  - compressor
  - limiter
- Add optional creative inserts for music-tutorial voice polish:
  - saturator
  - exciter
  - clipper
- Add preset save/load for voice chains:
  - `Default Voice`
  - `Aggressive Cleanup`
  - `Soft Tutorial`
  - `Streaming Mic Fix`
- Add input gain, output gain, and bypass per insert.
- Add low-latency monitoring toggle when recording.
- Add per-project plugin state persistence:
  - plugin order
  - plugin enabled/bypassed state
  - parameter values
  - named user presets
- Add automation-ready parameter metadata capture:
  - parameter id
  - label
  - min/max/default
  - value scaling
  - text display value
- Keep microphone processing non-destructive:
  - store raw mic capture
  - store chain definition separately
  - allow "render/freeze voice chain" later when needed

Implementation note:

- The clean product shape is a dedicated audio engine layer in Electron main or a native helper process.
- The editor should not try to host VST processing in the React renderer.
- Keep the chain non-destructive by storing both raw captured tracks and processing metadata, then allow "commit" renders when needed.
- For Windows VST3 support, the likely shape is:
  - native helper process or sidecar engine
  - plugin scanning/cache
  - sandboxing / crash isolation
  - IPC bridge back to Electron
- The first successful milestone for this phase is not "full plugin automation".
- The first successful milestone is:
  - separate `mic` and `system` track recording
  - voice-chain inserts on `mic`
  - preview playback through that chain
  - export with the chain printed correctly

## Phase 3: Audio Editing For Tutorials

Status: `Not shipped`

Outcome: quick DAW-like speech/music balancing without leaving the app.

- Important note:
  - some audio state, ducking logic, and automation plumbing exist in code
  - because the user-visible `audio lanes` and `gain automation` workflow is not actually present/reliable in the editor yet, this phase is still treated as not shipped
- Add separate timeline lanes for:
  - screen video
  - webcam video
  - microphone audio
  - system audio
- Add gain envelopes per audio lane.
- Add editable automation points and simple curve handles.
- Add a one-click `duck system audio under mic` assistant.
- Add one-click actions:
  - mute selection
  - fade in
  - fade out
  - auto fade around cuts
- Add per-track tools:
  - solo
  - mute
  - trim
  - normalize
  - gain
- Add waveform display for `mic` and `system`, plus speech-region highlighting.
- Add silence detection to remove dead air quickly from talking sections.
- Add plugin automation lanes:
  - plugin enable/bypass automation
  - wet/dry automation
  - per-parameter automation for selected VST controls
- Add a compact automation UX focused on creator work, not full DAW complexity:
  - draw points
  - move points
  - ramp between points
  - hold segments
  - copy a region's automation shape
- Support these first-class audio automation targets:
  - mic lane gain
  - system lane gain
  - master output gain
  - compressor threshold
  - de-esser amount
  - EQ gain bands
  - plugin bypass
- Add audio edit assists:
  - speech detection on mic lane
  - one-click auto-duck curve generation from speech regions
  - one-click breath/noise attenuation on mic lane
  - one-click loudness leveling for tutorial speech
- Preserve automation as editable project data, not destructive rendered edits.

This phase is high-value because it replaces the "export to DAW or editor just to automate audio" step.

## Audio Architecture Notes

This fork currently does not have the right audio foundation for VST editing yet:

- recording currently mixes `system + mic` into one stream during capture
- session/project media currently track `screen` and `webcam`, but not dedicated `mic` and `system` assets
- export currently expects a single source audio track path and re-encodes one audio program into the output

That means the real implementation order for audio must be:

1. capture separate raw assets:
   - `screenVideo`
   - `webcamVideo`
   - `micAudio`
   - `systemAudio`
2. extend session/project media model so those assets survive load/save
3. add editor playback with distinct mic/system lanes
4. add lane gain and envelope automation
5. add auto-ducking on top of those lanes
6. only after that, host VST3 and expose plugin parameters to automation

If the order is reversed, plugin support will sit on top of the wrong media model and will have to be rewritten.

## Audio Implementation Milestones

### Milestone A: Separate Audio Capture

Outcome: recordings contain raw `mic` and `system` assets instead of one irreversible mix.

- record `mic` and `system` in parallel as separate audio-only files
- keep current mixed-monitoring behavior only for convenience, not as the stored master source
- update recording session manifests to include:
  - `micAudioPath`
  - `systemAudioPath`
- keep legacy mixed recordings readable

### Milestone B: Audio Lanes In Editor

Outcome: editor can play, mute, solo, and trim `mic` and `system` separately.

- add dedicated timeline rows for:
  - mic
  - system
- show waveforms for both
- add per-lane gain slider
- add basic split/trim support

### Milestone C: Automation And Ducking

Outcome: speech/music balancing no longer requires an external DAW.

- add gain envelopes for mic/system/master
- add automation point editing
- add speech-driven ducking with:
  - attack
  - release
  - depth
  - floor
- allow manual correction of generated ducking curves

### Milestone D: VST3 Voice Chain

Outcome: the user can clean a cheap mic directly inside the app.

- Windows-only initial target
- host VST3 inserts on the mic lane
- persist plugin chains and user presets
- support bypass and reorder
- expose selected parameters to automation
- print processed mic audio correctly in export

### Milestone E: Plugin Automation

Outcome: plugin parameters can move over time like simple DAW automation.

- allow per-parameter automation only for user-pinned parameters first
- do not expose every plugin parameter by default
- optimize for a small set of useful controls:
  - threshold
  - ratio
  - high-pass frequency
  - de-esser intensity
  - wet/dry
  - output gain

## Phase 4: CTA And Brand System

Status: `Partially shipped in beta form`

Outcome: reusable CTA blocks and creator branding without a generic template soup.

- Done:
  - basic CTA/social templates exist
  - basic icon + text + animation social blocks exist
- Explicitly not needed:
  - generic `Template Library` blocks like lesson-title / quick-tip / breakdown-card
- Still needed:
  - stronger CTA coverage
  - brand kit defaults
- CTA categories:
  - CTA lower thirds
  - social follow prompts
  - Boosty plugs
  - YouTube subscription prompts
  - TikTok / Instagram / VK follow prompts
- CTA templates should support:
  - text variables
  - icon/image slots
  - brand colors
  - font presets
  - animation preset
  - duration preset
- Add a `Brand Kit`:
  - fonts
  - colors
  - logos
  - username handles
  - CTA defaults
- Allow insert from the timeline playhead in one action.

## Phase 5: Music-Creator Effects

Status: `Not shipped`

Outcome: enough motion and polish for short-form music content without turning the product into a heavy motion suite.

- Add transition presets designed for short-form content:
  - hard cut
  - zoom punch
  - whip pan
  - blur cut
  - dip to color
- Add music-oriented effects:
  - beat shake
  - punch zoom
  - bass hit pulse
  - freeze frame
  - flash accent
- Add simple beat marker support from waveform analysis.
- Add `before / after` compare templates for sound design and processing demos.
- Add optional plugin overlays:
  - mouse click pulse
  - draw highlight
  - blur region
  - MIDI note overlay

Rule: prefer a few strong presets over a giant list of generic effects.

## Phase 6: Subtitle And Script Workflow

Status: `Partially shipped`

Outcome: spoken tutorials become publish-ready faster.

- Done:
  - local Whisper transcription is the default subtitle path
- Still needed:
  - subtitle style presets
  - `Clean Tutorial`
  - `Bold Shorts`
  - `Bottom Minimal`
  - `Word Highlight`
- Add subtitle cleanup tools:
  - merge short fragments
  - split long lines
  - replace via custom cleanup dictionary / replacement rules
  - punctuation cleanup
- Add speaker emphasis and keyword styling.
- Add title and hook overlay templates tied to subtitle timing.

## Phase 7: Export Packs

Status: `Not shipped`

Outcome: one edit can target multiple platforms quickly.

- Add export packs:
  - `TikTok Vertical`
  - `YouTube Shorts`
  - `Instagram Reels`
  - `Archive Master`
- Each export pack should define:
  - resolution
  - bitrate
  - loudness target
  - subtitle option
  - CTA inclusion
  - filename format
- Add batch export from the same project:
  - clean version
  - captioned version
  - CTA version

## Phase 8: Publish Desk

Status: `Experimental`

Outcome: reduce the final handoff friction.

- The current branch already exposes account connections and direct publish actions, but it should still be treated as an experimental desk rather than a production-ready one.
- Current hardening rules:
  - only approved saved `MP4` exports can be published
  - provider tokens are encrypted at rest
  - provider uploads run sequentially to limit memory pressure
- Add account connections only after export packs are stable.
- Planned order:
  - YouTube first
  - TikTok second
  - Instagram third
  - VK fourth
- The first useful version does not need full one-click posting to all platforms.
- A good early version should support:
  - prepared title
  - prepared caption
  - hashtags
  - thumbnail / cover frame
  - subtitle file
  - open upload page or upload draft where API support is practical

## Current Remaining Product Blockers

These are the items still explicitly pending after the current editor/audio/webcam work:

1. `VST3` discovery and display must be reliable in the UI.
2. `VST3` chains must actually process microphone audio in preview and export.
3. Timeline needs separate annotation rows:
   - subtitles lane
   - text/overlay lane
4. Right settings panel needs information architecture cleanup:
   - collapse custom blocks the same way as the original layout/effects sections
   - reduce overload and make related controls easier to find
5. Default launch behavior should be `vertical tutorial`:
   - primary screen selected by default
   - microphone enabled
   - system audio enabled
   - webcam enabled
6. Export flow still needs final hardening:
   - make save path obvious
   - make result path always visible
   - improve final export UX before publish integrations
7. Publish desk should target:
   - YouTube Shorts
   - TikTok
   - Instagram Reels
   - VK Clips
8. Experimental features already surfaced in the editor need gating / badges / clearer affordances:
   - VST3
   - dead air cleanup
   - AI background remover
   - publish desk

## Recommended Technical Order

Build in this order:

1. session presets
2. webcam subject isolation
3. separate audio tracks
4. audio lanes and basic gain control
5. audio envelopes and ducking
6. voice FX chain with VST hosting
7. beat-aware effects
8. plugin automation lanes
9. template library and CTA packs
10. export packs
11. publish desk

This order is intentional:

- Audio separation and ducking are more valuable than publishing integrations.
- Audio separation is a hard prerequisite for useful VST hosting in this product.
- Webcam cutout is more useful in this fork than bringing back generic canvas backgrounds.
- Templates and presets are more important than advanced transitions.
- Publishing is only worth the effort once editing is already fast.

## Immediate Next Build Targets

The next implementation sprint should focus on these concrete items:

1. Make `audio lanes` actually visible and usable in the editor UI.
2. Make `gain automation points` actually editable and reliable in the editor UI.
3. Add waveform rendering for `mic/system`.
4. Add silence detection / dead-air removal on the mic lane.
5. Add filler-word candidate detection for voiced pauses and words like `ааа`, `эээ`, `типа`.
6. Add webcam custom video background for the isolated webcam layer.
7. Finish the `AI Remove Background` bootstrap only after CUDA runtime dependencies are solved cleanly inside the project/app environment.

## Non-Goals

To keep the product sharp, avoid these traps:

- becoming a general-purpose NLE
- adding dozens of weak transitions
- building stock-media workflows
- prioritizing collaboration/team features
- chasing every social platform before the core editing loop is fast

## Success Criteria

The fork is successful when this becomes true:

- a vertical tutorial can be recorded without setup friction
- the voice sounds acceptable through a saved processing chain
- mic and music are balanced without leaving the app
- subtitles and CTA blocks can be inserted in under a minute
- exporting platform-ready variants is routine
- publishing no longer requires bouncing through multiple tools
