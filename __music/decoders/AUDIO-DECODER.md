# Optional shared offline audio decoder

The generated `audio-decoder.js` companion embeds the unmodified single-thread UMD core and WebAssembly binary from **@ffmpeg/core 0.12.10** (GPL-2.0-or-later). It is only loaded when needed. The wrapper runs FFmpeg in an isolated, disposable Web Worker and converts the selected local audio stream to an in-memory PCM WAV for native playback. No audio or metadata is sent over the network. The original remains unchanged.

Upstream package: https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10

Corresponding upstream source and build instructions: https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v12.15 (release commit 71aa99d, including its FFmpeg and other dependency sources/build scripts). See https://ffmpegwasm.netlify.app/docs/contribution/core/ and https://ffmpeg.org/legal.html for upstream details. The wrapper source is `scripts/build_audio_decoder.mjs` in the Freedom Music Manager repository. The GPL v3 text is supplied in the application ZIP as LICENSE.

To recreate the companion from a checkout (Node.js 18+):

```sh
npm install --no-save --no-package-lock @ffmpeg/core@0.12.10
node scripts/build_audio_decoder.mjs
```

The resulting companion is approximately 41 MiB uncompressed; keep it in `__music/decoders/` alongside this note. This folder can be omitted entirely. Natively supported formats continue to work; if the browser cannot decode the original file, the player tries the shared decoder, which can read WMA, AIFF, ALAC, WavPack, APE, TTA, Musepack, AAC, AC-3, E-AC-3, DTS, AMR, CAF, AU and many other indexed formats/containers. It converts into 16-bit PCM WAV (DSD is resampled to 88.2 kHz PCM). No Node.js, FFmpeg or network access is needed at playback time. DRM-encrypted, damaged, unusual or very large media may still fail. The optional module is for playback, not embedded-tag extraction.

The previous `wma-decoder.js` (same upstream package and license) remains compatible for WMA-only fallback, if the new decoder is absent. Once the new decoder is installed, the previous file is redundant and may be deleted. The historical build command `node scripts/build_wma_decoder.mjs` now builds the shared decoder.
