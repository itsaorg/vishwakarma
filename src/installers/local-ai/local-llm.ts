// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { defineInstaller } from "../define.js";

export const localLlm = defineInstaller({
  id: "local-llm",
  category: "local-ai",
  title: "Local language models",
  about: "Runs language models on this computer",
  needs: ["uv"],
  parts: () => [
    {
      name: "ollama",
      commands: ["ollama"],
      paths: ["%LOCALAPPDATA%/Programs/Ollama/ollama.exe"],
      packages: {
        winget: "Ollama.Ollama",
        choco: "ollama",
        brew: "ollama",
        dnf: "ollama",
        pacman: "ollama",
      },
      sizeBytes: 4 * 1024 ** 3,
      page: "https://ollama.com/download",
    },
    {
      name: "llama.cpp",
      commands: ["llama-server", "llama-cli"],
      packages: { winget: "ggml.llamacpp", brew: "llama.cpp", dnf: "llama-cpp" },
      page: "https://github.com/ggml-org/llama.cpp/releases",
    },
    {
      name: "huggingface-cli",
      commands: ["hf"],
      uv: {
        install: ["tool", "install", "huggingface_hub"],
        update: ["tool", "upgrade", "huggingface_hub"],
      },
      page: "https://huggingface.co/docs/huggingface_hub/guides/cli",
    },
  ],
  notes: () => ["Set OLLAMA_MODELS and HF_HOME to keep models on another drive."],
});
