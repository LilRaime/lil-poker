<div align="center">

# Lil-Poker

**Real-time multiplayer No-Limit Hold'em with AI solver bots, deep training analytics, hand replay equity, and a minimalist dark-grid interface.**

[![CI](https://img.shields.io/github/actions/workflow/status/LilRaime/lil-poker/ci.yml?branch=main&style=flat-square&label=CI&color=1F2730&logo=githubactions&logoColor=19E28C&labelColor=12161B)](https://github.com/LilRaime/lil-poker/actions/workflows/ci.yml)
[![Go](https://img.shields.io/badge/Go-1.26-1F2730?style=flat-square&logo=go&logoColor=19E28C&labelColor=12161B)](backend/go.mod)
[![React](https://img.shields.io/badge/React-18_%2B_TypeScript-1F2730?style=flat-square&logo=react&logoColor=19E28C&labelColor=12161B)](frontend/package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-1F2730?style=flat-square&logo=postgresql&logoColor=19E28C&labelColor=12161B)](docker-compose.yml)
[![Redis](https://img.shields.io/badge/Redis-8.8-1F2730?style=flat-square&logo=redis&logoColor=19E28C&labelColor=12161B)](docker-compose.yml)
[![License](https://img.shields.io/badge/License-GPL--3.0-1F2730?style=flat-square&labelColor=12161B)](LICENSE)

[Showcase](#showcase) · [Features](#features) · [Architecture](#architecture) · [Quick Start](#quick-start) · [AI Bots](#ai-bots) · [Development](#development)

</div>

---

## Showcase

<p align="center">
  <img src="docs/screenshots/table-gameplay.png" alt="Lil Poker Active Table Gameplay" width="100%" />
</p>

| Showdown & Hand Result | Player Analytics Dashboard | Table Directory (Lobby) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/table-showdown.png" alt="Showdown Highlight & Result" width="100%" /> | <img src="docs/screenshots/analytics-dashboard.png" alt="Player Analytics Dashboard" width="100%" /> | <img src="docs/screenshots/room-lobby.png" alt="Table Directory Lobby" width="100%" /> |

---

## Features

| Area | Capabilities |
| :--- | :--- |
| **Table & Gameplay** | Real-time WebSocket state sync · Synchronized `2–8` seat layout (`Sit here` directly on open seats) · Side-pot & incomplete all-in raise handling · Pre-actions (`Check / Fold`, `Auto-Check`, `Call Any`) · **Ante / Big Blind Ante (BBA)** · **Run It Twice** all-in dual-board voting (AI bots automatically decline) · **Rabbit Hunting** after fold-outs · **Sit & Go** finish standings & Rematch · 4 felt themes (`Charcoal`, `Emerald`, `Sapphire`, `Burgundy`) · Hotkeys (`F`, `C`, `R`, `A`) · Card exposure (`Show cards`) |
| **Rooms & Host Controls** | Optional **room passwords** with Redis-backed access tokens & invite-link password gate · Custom `Max Players`, `Turn Timer`, `Max Rebuys`, blind escalation & Ante/RIT options · **Auto-Deal** countdown · **Transfer Host** (human-only, never auto-transferred to bots) · Manual **Close Room** confirmation · **Tournament** & **Cash / Persistent** modes · `Table Activity` drawer (Chat, Logs, Hand History) |
| **Training Analytics** | Persistent PostgreSQL hand & action telemetry · `Win Rate`, `BB/100`, `Net Profit`, `VPIP / PFR`, `WTSD / W$SD / WWSF`, `AF / AFq` · **13×13 Starting Hands Matrix** heatmap (`BB/100`, `Win %`, `Hands`) · **`vs Bots` / `vs Humans`** opponent filter · Per-street breakdown (`Pre-Flop`, `Flop`, `Turn`, `River` fold/call/raise & facing-bet percentages) · Positional stats (`BTN`–`CO`) · SVG Profit Curve (`BB` / `Chips`) · **Leaderboard** · **Hand History Export** (`CSV` / `TXT`) |
| **Hand Replayer** | Step-by-step playback with keyboard arrows & street jumps · Folded opponent hole-card privacy · Exact **Equity & Outs** per street on showdown hands (Monte Carlo pre-flop, exact enumeration flop/turn/river) with Hero equity trail |
| **AI Opponents** | One-click spawning via **docker-socket-proxy** (`MCCFR Bot` in Rust & `PPO Bot` in Python) · Automatic container/process cleanup on kick, room expiration, or server shutdown · Bots automatically decline Run It Twice |
| **Auth & Security** | Registered accounts (`bcrypt`) & instant Guest sessions with **Guest Upgrade** (`Save Account`) · HMAC-signed `HttpOnly` cookies · Redis session caching, room discovery & room password access control · Tab collision detection · Rate limiting, strict Origin CSRF checks & hardened Nginx headers |

---

## Architecture

```text
┌─────────────────────────┐   HTTPS & WS    ┌────────────────────────────────┐
│ React 18 + Tailwind SPA │ <─────────────> │   Go 1.26 API & Game Engine    │
│ (Nginx / Vite)          │                 └───┬───────────┬─────────┬───┬──┘
└─────────────────────────┘                     │           │         │   ^
          ┌─────────────────────────────────────┘           │         │   │
          v                                                 v         │   │
  ┌───────────────┐                                 ┌───────────────┐ │   │
  │ PostgreSQL 17 │                                 │   Redis 8.8   │ │   │
  │ Hands · Users │                                 │ Sessions ·    │ │   │
  │ Actions       │                                 │ Rooms · Access│ │   │
  └───────────────┘                                 └───────────────┘ │   │
                                                                      │   │
          ┌───────────────────────────────────────────────────────────┘   │
          │ HTTP (pinned proxy)                         HTTP + WebSocket  │
          v                                                               │
  ┌──────────────────────────┐                                            │
  │ docker-socket-proxy      │                                            │
  │ (tecnativa :lts@sha256)  │                                            │
  └───────┬──────────────────┘                                            │
          │ filtered Docker API (/var/run/docker.sock:ro)                 │
          v                                                               │
  ┌───────────────────────────────────────────────────────────────────────┴──┐
  │ AI Bot Containers                            MCCFR (Rust) · PPO (Python) │
  └──────────────────────────────────────────────────────────────────────────┘
```

| Layer | Stack |
| :--- | :--- |
| **Backend** | Go `1.26` · `net/http` (`ServeMux`) · Gorilla WebSockets · Embedded SQL migrations (`go:embed`) |
| **Frontend** | React `18` · TypeScript · Vite `6` · Tailwind CSS `3` · Vitest & Testing Library · `Inter` & `JetBrains Mono` |
| **Data & Cache** | PostgreSQL `17` · Redis `8.8` |
| **CI** | GitHub Actions CI (`backend`, `frontend`, `docker-compose`, `docker-build`) |
| **Deployment** | Docker & Docker Compose (with pinned `tecnativa/docker-socket-proxy`) · Kubernetes (`Kind` + Helm chart in `.infra/helm/`) |

---

## Quick Start

### Docker Compose (Recommended)

```bash
cp .env.example .env
make docker-up
```

Once healthy:
- **Web Client**: `http://localhost:8090`
- **Backend API**: `http://localhost:8080`

Stop services with `make docker-down` or follow logs via `make docker-logs`.

<details>
<summary><strong>Local Development (without Docker for app processes)</strong></summary>

Ensure **Go**, **Node.js**, **PostgreSQL**, and **Redis** are running locally, then:

```bash
cp .env.example .env
make frontend-install
make dev
```

Or run each side individually:
- `make dev-backend` — starts Go server on `:8080`
- `make frontend-dev` — starts Vite dev server

</details>

<details>
<summary><strong>Kubernetes (Kind + Helm)</strong></summary>

```bash
make helm-setup
make helm-build
make helm-install
make helm-open
```

</details>

<details>
<summary><strong>Environment Variables (<code>.env.example</code>)</strong></summary>

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | Backend HTTP/WebSocket listen port |
| `FRONTEND_PORT` | `8090` | Host port exposed by frontend container |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | `localhost`, `5432`, `postgres`, `postgres`, `lil-poker` | PostgreSQL connection settings |
| `REDIS_ADDR` | `localhost:6379` | Redis address (`redis:6379` inside Compose) |
| `COOKIE_SECRET` | `change-me-in-production` | HMAC secret for session cookies |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:8090` | Comma-separated CSRF/CORS allowed origins |
| `DOCKER_API_URL` | `http://docker-proxy:2375` | Filtered Docker API proxy endpoint used for bot containers |
| `SMALL_BLIND`, `BIG_BLIND`, `TURN_TIMEOUT_SECS` | `10`, `20`, `20` | Default server game parameters |
| `GATEWAY_HOSTNAME` | `lil.poker.localhost` | Hostname for Helm HTTPRoute |

</details>

---

## AI Bots

Lil Poker supports spawning two external AI agents directly into any waiting room:

| Bot | Engine | Repository | Docker Image |
| :--- | :--- | :--- | :--- |
| **MCCFR Bot** | Parallel CFR+ solver with Turn/River subgame search (Rust) | [`LilRaime/lil-poker-mccfr`](https://github.com/LilRaime/lil-poker-mccfr) | `lil-poker-mccfr` |
| **PPO Bot** | Deep Reinforcement Learning neural policy (Python) | [`LilRaime/lil-poker-rl`](https://github.com/LilRaime/lil-poker-rl) | `lil-poker-rl` |

### Building Bot Images

```bash
cd ../lil-poker-mccfr && docker build -t lil-poker-mccfr .
cd ../lil-poker-rl && docker build -t lil-poker-rl .
```

When running via `make docker-up`, the API container connects to the pinned `docker-proxy` service (`tecnativa/docker-socket-proxy:lts@sha256:...`) instead of mounting the raw Docker socket. Bots are spawned on the Compose network via **Add Bot ▾** and automatically stopped/removed when kicked, when the room closes, or when the server shuts down.

<details>
<summary><strong>Running a Bot Process Locally (without Docker)</strong></summary>

```bash
cd ../lil-poker-rl
source .venv/bin/activate
python -m agent.play_live --room <ROOM_ID> --url http://localhost:8080 --name LocalBot --device cpu
```

</details>

---

## Development

```bash
cd backend && go test -race -v ./...
cd backend && go vet ./... && go run golang.org/x/vuln/cmd/govulncheck@latest ./...

cd frontend && npm run lint && npx tsc -b --noEmit && npm test && npm run build
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
lil-poker/
├── backend/
│   ├── cmd/server/            # Application entrypoint (main.go)
│   └── internal/
│       ├── api/               # HTTP routes, WebSocket hub, bot lifecycle, dashboard API
│       ├── card/              # Card rank, suit & parsing primitives
│       ├── deck/              # Crypto-shuffled 52-card deck
│       ├── game/              # Hold'em state machine, side pots, Ante/BBA, RIT, Rabbit Hunt
│       ├── hand/              # 5/6/7-card evaluator & street equity/outs calculator
│       ├── middleware/        # Token-bucket rate limiters
│       ├── room/              # Room manager, Redis registry & access control, SafeGame snapshots
│       ├── store/             # PostgreSQL queries, analytics, matrix, leaderboard, migrations
│       ├── tests/             # Unit & DB/Redis integration test suite
│       └── types/             # Shared API & WebSocket DTOs
├── frontend/
│   ├── src/
│   │   ├── components/        # Table, seats, cards, action bar, analytics, 13x13 matrix, replayer
│   │   ├── hooks/             # Socket, auth, room access, flying chips, felt theme hooks
│   │   ├── services/          # Typed REST client
│   │   └── utils/             # Synchronized seat layout helpers
│   └── nginx.conf             # Hardened production SPA + API/WS reverse proxy config
├── docs/screenshots/          # UI showcase screenshots
├── .infra/helm/               # Kind + Envoy Gateway Helm chart
├── docker-compose.yml         # Full-stack local orchestration (with pinned docker-socket-proxy)
└── Makefile                   # Dev, test, lint, Docker, and Kubernetes helpers
```

</details>

<details>
<summary><strong>Key API Endpoints</strong></summary>

| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/auth/register`, `login`, `guest`, `guest/resume`, `guest/upgrade`, `logout`, `rebuy`, `GET /api/auth/me` | Authentication, guest sessions & account upgrade, cash rebuys |
| `GET /api/rooms`, `POST /api/rooms` | List active tables & create room (password, seats, timer, rebuys, Ante/BBA, RIT) |
| `GET /api/game/access`, `POST /api/game/unlock`, `POST /api/game/password` | Room password gate verification, unlock & host password updates |
| `POST /api/game/players`, `start`, `act`, `sit`, `stand`, `add-bot`, `blinds`, `show-cards` | Table seating, gameplay actions, host controls, bot spawning |
| `POST /api/game/auto-deal`, `transfer-host`, `close`, `rabbit-hunt`, `rematch`, `run-it-twice` | Auto-deal, safe host transfer, room close, rabbit hunt, SnG rematch, RIT vote |
| `GET /api/game/status`, `GET /api/game/ws` | Snapshot polling & real-time WebSocket game/chat stream |
| `GET /api/dashboard`, `GET /api/dashboard/hands`, `GET /api/dashboard/hands/{id}` | Analytics + 13×13 matrix (`mode`, `period`, `opponent`), history & replay with equity/outs |
| `GET /api/dashboard/export?format=csv\|txt`, `GET /api/leaderboard` | Hand history export & ranked leaderboard |

</details>

---

## License

Licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).