# Phantasy Cloud, AI Seller Gateway & Avatar Licensing

## 1. Thin Desktop Client (<150 MB, Zero 40 GB Local VM)

OpenBot Desktop's self-contained mode requires **40 GB of free disk space** because it provisions a local Podman/Docker Linux VM and a k3s cluster to run Postgres, the Hono API server, CopilotKit Intelligence, and sandboxed Chromium `agent-computer` containers on the user's machine.

To match **Animates.ai**'s lightweight desktop footprint:
1. Host the OpenBot backend stack (`api/`, `agent-harness`, `supervisor`, Postgres) on **Phantasy Cloud** (`products/cloud`).
2. Configure the desktop app using `.env.phantasy.example`:
   - `VITE_OPENBOT_CLOUD_ENABLED=true`
   - `VITE_OPENBOT_CLOUD_URL=https://api.phantasy.bot`
   - `VITE_OPENBOT_CLOUD_WEB_URL=https://my.phantasy.bot`
3. Users sign in through the thin Tauri desktop client (`Phantasy.app`) with **zero local containers**—only the 3D VRM / PNGTuber renderer, audio/TTS, and UI run locally.

## 2. Pairing with AI Seller Gateway (`products/gateway`)

Phantasy's AI Seller Gateway (`phantasy-new-api`) exposes an OpenAI-compatible `/v1` endpoint with model routing, token accounting, and billing. Point OpenBot's server and agent harnesses at it:

```env
OPENAI_BASE_URL=https://gateway.phantasy.bot/v1
OPENAI_API_KEY=<your-gateway-key>
```

## 3. Avatar Renderer Licensing (VRM vs. Live2D)

- **VRM (`three` + `@pixiv/three-vrm`) — 100% Open Source (MIT):**
  Both `three` and `@pixiv/three-vrm` are MIT-licensed and safe to bundle in open-source and commercial deployments. Individual `.vrm` model files carry their own creator licenses (e.g., CC0, CC-BY, VRoid Studio terms).
- **Live2D Cubism SDK — Proprietary (User-Supplied BYO Core):**
  `live2dcubismcore.min.js` and the native Cubism Core are proprietary software owned by Live2D Inc. and **cannot** be committed or redistributed inside an MIT open-source repository.
  - **Do you need it?** No—**VRM** and **PNGTuber** work out of the box with zero Cubism files.
  - **How to use Live2D:** Download the official **Cubism SDK for Web** from Live2D Inc., then open **Companion → Live2D (Optional BYO Cubism Core)** in the Phantasy UI and supply your local `live2dcubismcore.min.js` (via file picker or URL) along with your `.model3.json` model URL. Phantasy loads it dynamically at runtime without bundling any proprietary SDK files.
