#!/bin/zsh
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v brew >/dev/null; then
  print 'Install Homebrew from https://brew.sh, then run this setup again.'
  exit 1
fi
print 'Claude can write your scripts if you already use it.'
read 'studio_local?Also install Ollama and its 2.5 GB local writing model? [y/N] '
brew install ffmpeg whisper-cpp yt-dlp python@3.13
studio_tools="$HOME/Library/Application Support/Studio/Tools"
mkdir -p "$studio_tools/models"
chmod 700 "$studio_tools"
"$(brew --prefix python@3.13)/bin/python3.13" -m venv "$studio_tools/kokoro"
"$studio_tools/kokoro/bin/python" -m pip install 'kokoro-onnx==0.6.1' 'soundfile==0.14.0'
function model_file() {
  local name="$1" url="$2" hash="$3" target
  target="$studio_tools/models/$name"
  if [[ -f "$target" ]] && [[ "$(shasum -a 256 "$target" | cut -d ' ' -f1)" == "$hash" ]]; then return; fi
  curl -fL --retry 2 "$url" -o "$target.download"
  if [[ "$(shasum -a 256 "$target.download" | cut -d ' ' -f1)" != "$hash" ]]; then
    rm -f "$target.download"
    print -u2 "Checksum verification failed for $name."
    exit 1
  fi
  mv "$target.download" "$target"
}
model_file kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx 7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5
model_file voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d
model_file ggml-base.en.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002
if [[ "$studio_local" == [yY] || "$studio_local" == [yY][eE][sS] ]]; then
  brew install ollama
  export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1
  if ! curl -fs http://127.0.0.1:11434/api/tags >/dev/null; then
    ollama serve > "$studio_tools/ollama-setup.log" 2>&1 &
    studio_ollama_pid=$!
    trap 'kill "$studio_ollama_pid" 2>/dev/null || true' EXIT
    for i in {1..40}; do
      if curl -fs http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
      sleep 0.25
    done
  fi
  ollama pull qwen3:4b
fi
print 'Local media tools are ready. Open Studio and choose Claude or Local model under Create → Options.'
