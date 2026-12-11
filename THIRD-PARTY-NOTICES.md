# Third-party notices

- Pretendard: SIL Open Font License 1.1. See `src/fonts/OFL.txt`.
- Transformers.js 4.3.2: Apache License 2.0. https://github.com/huggingface/transformers.js
- ONNX Runtime Web: MIT. The exact version is locked in package-lock.json; its MJS and WASM assets are included in the installable ZIP. https://github.com/microsoft/onnxruntime
- Whisper Tiny: MIT, downloaded on first use as ONNX model data from `onnx-community/whisper-tiny`. https://huggingface.co/onnx-community/whisper-tiny and https://github.com/openai/whisper
- Silero VAD v5.1: MIT. The ONNX model (2,327,524 bytes) is bundled from official commit 84768cefdf5a3852400e9d8237f7315d14b64a08 and verified with SHA-256. See licenses/Silero-VAD-MIT.txt and https://github.com/snakers4/silero-vad. The extension uses its existing ONNX Runtime; it does not add vad-web or a second inference runtime.
- esbuild: MIT; build tool, not part of the extension runtime.

All executable runtime code and WASM files are bundled in the extension. No remote scripts are executed. Hugging Face is used to download model data, not to upload lecture audio or request inference.

The software is MIT-licensed. The personal-study and noncommercial-use notice added to generated lecture documents is a separate user-facing usage notice; it does not change the software license or grant rights in source lectures. Users remain responsible for permission to record and reuse lectures.

Additional bundled transitive components: Hugging Face Jinja, Hugging Face Tokenizers, and FlatBuffers. Their full upstream license texts are included in the extension licenses directory.
