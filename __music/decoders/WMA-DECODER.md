# Optional offline WMA decoder

The generated `wma-decoder.js` companion embeds the unmodified single-thread UMD core and WebAssembly binary from **@ffmpeg/core 0.12.10** (GPL-2.0-or-later). It is only loaded when needed. The wrapper runs FFmpeg in an isolated, disposable Web Worker and converts the selected local audio stream to an in-memory PCM WAV for native playback. No audio or metadata is sent over the network. The original remains unchanged.

Upstream package: https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10

Corresponding upstream source and build instructions: https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v12.15 (release commit 71aa99d, including its FFmpeg and other dependency sources/build scripts). See https://ffmpegwasm.netlify.app/docs/contribution/core/ and https://ffmpeg.org/legal.html for upstream details. The wrapper source is `scripts/build_wma_decoder.mjs` in the Freedom Music Manager repository. The GPL v3 text is supplied in the application ZIP as LICENSE.

To recreate the companion from a checkout (Node.js 18+):

```sh
npm install --no-save --no-package-lock @ffmpeg/core@0.12.10
node scripts/build_wma_decoder.mjs
```

The resulting companion is approximately 41 MiB uncompressed; keep it in `__music/decoders/` alongside this note. This folder can be omitted entirely when WMA decoding is not needed. The HTML continues to play natively supported formats; when the decoder is unavailable, the player reports the missing companion and skips WMA entries when a compatible track follows in the queue. No Node.js, FFmpeg or network access is needed at playback time. DRM-encrypted or damaged media may not decode. Very large files may exceed available browser memory. The app does not extract embedded WMA tags.
