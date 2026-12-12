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

0.1.5 additions:
- Browser recognition profiles use onnx-community/whisper-base (default), whisper-small, and whisper-tiny. See the individual model cards and upstream OpenAI Whisper notices. ONNX model cards may declare Apache-2.0; bundled Apache text is included with Transformers.js.
- Optional Windows helper: faster-whisper 1.2.1 (MIT), CTranslate2 (MIT), yt-dlp 2026.12.6 (Unlicense; dependencies have their own licenses), Deno 2.9.9 (MIT), PyAV 16.0.1 (BSD, with FFmpeg libraries under their respective licenses), Python and other pinned dependencies in native-helper/requirements-lock.txt. The helper ZIP includes collected upstream license files. Sources: https://github.com/SYSTRAN/faster-whisper, https://github.com/OpenNMT/CTranslate2, https://github.com/yt-dlp/yt-dlp, https://github.com/denoland/deno, https://github.com/PyAV-Org/PyAV and https://ffmpeg.org/legal.html.
- Native helper connections are optional and scoped to extension IDs the user registers. No native runtime code is fetched or executed inside extension pages.

0.1.9 optional personal model package:
Whisper Base, OpenAI, Hugging Face model revision e37978b90ca9030d5170a5c07aadb050351a65bb. Model card: https://huggingface.co/openai/whisper-base (Apache-2.0). Private LoRA adaptation and q8/int8 conversion are marked in the personal package notice. Personal weights and source recordings are not included in this public repository.


0.1.9 local natural-language summary:
- Qwen3-4B-Instruct-2507, Qwen, Apache-2.0. Original revision cdbee75f17c01a7cc42f958dc650907174af0554: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 . Its full upstream license is included in the helper package.
- Q4_K_M GGUF quantization by bartowski, downloaded as model data from https://huggingface.co/bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF at revision ae44f08e1392f39c0e474af10c3ff8355c8b6688. File and SHA256 are pinned in native-helper/summary-assets.json. This is a community quantization of the Qwen model, not an official Qwen quantization.
- llama.cpp, ggml-org, MIT. Official Windows CPU runtime b13171 is bundled after SHA256 verification. https://github.com/ggml-org/llama.cpp . Its license is included in the helper package. Only the server executable and required DLLs are copied from that archive.
- No user speech-training audio, private subtitle labels, LoRA weights or personally adapted models are uploaded by this repository or public release workflow.
