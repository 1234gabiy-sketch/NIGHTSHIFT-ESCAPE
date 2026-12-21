# NIGHTSHIFT: ESCAPE

A 3D multiplayer horror game built with Three.js, Express and Socket.IO for desktop and mobile browsers.

## Features
- First-person 3D world with three maps: Sanatório 09, Metro Abandonado and Carnaval Vazio.
- Multiplayer server with live player positions, chat, shared objectives and an AI creature.
- Server voting for both map and game mode.
- Three modes: A Caçada, Apagão and Eco.
- Parkour with raised platforms, beams, double jump, sprint and stamina.
- Flashlight, noise attraction, exit objective and survival timer.
- Keyboard/mouse controls and mobile joystick, touch-look and action buttons.
- Health endpoint at `/healthz` for Render.

## Run locally
Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000`. Open the same address on multiple tabs or devices to test multiplayer.

## Controls
| Action | PC | Mobile |
|---|---|---|
| Move | W A S D | Left joystick |
| Look | Mouse | Drag on right side |
| Jump / double jump | Space | ↑ button |
| Sprint | Shift | Hold RUN |
| Interact | E | E button |
| Make noise | Q | — |
| Flashlight | F | — |
| Chat | Enter / chat box | CHAT button |

## Render
The included `render.yaml` describes a free Node web service in Frankfurt. Render runs `npm install` and `npm start`; `/healthz` is the health check.

This is a playable prototype, not a finished commercial game. Three.js and fonts load from CDNs, so the first load needs internet access.