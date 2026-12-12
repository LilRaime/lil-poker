<div align="center">

# Lil-Poker

**Real-time multiplayer No-Limit Hold'em with AI solver bots, deep per-street player analytics, and a minimalist dark-grid interface.**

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
| **Table & Gameplay** | Real-time WebSocket state sync · Spectator-first seating (`Sit here` directly on open seats) · Side-pot & all-in evaluation · 4 felt themes (`Charcoal`, `Emerald`, `Sapphire`, `Burgundy`) · Keyboard hotkeys (`F`, `C`, `R`, `A`) · Pot-odds & preset bet sizing (`Min`, `2.5x`, `½ pot`, `¾ pot`, `Pot`, `Max`) · Card exposure (`Show cards`) |
| **Rooms & Modes** | Custom blinds & turn timeouts · Time-based automatic blind escalation with cap protection · **Tournament** (isolated room stack) & **Cash / Persistent** (account bankroll) modes · Slide-over `Table Activity` drawer (Chat, System Logs, Hand History) |
| **Player Analytics** | Persistent PostgreSQL hand & action telemetry · `Win Rate`, `BB/100`, `Net Profit`, `VPIP / PFR`, `WTSD / W$SD / WWSF`, `AF / AFq` · Per-street breakdown (`Pre-Flop`, `Flop`, `Turn`, `River` fold/call/raise & facing-bet percentages) · Positional stats (`BTN`–`CO`) · SVG Profit Curve (`BB` / `Chips`) · Mode & period filters |
| **AI Opponents** | One-click spawning from the waiting bar (`MCCFR Bot` in Rust & `PPO Bot` in Python) · Automatic container/process cleanup on kick, room expiration, or server shutdown |
| **Auth & Security** | Registered accounts (`bcrypt`) & instant Guest sessions · HMAC-signed `HttpOnly` cookies · Redis session caching & multi-instance room discovery · Tab collision detection · Per-route rate limiting & strict Origin CSRF checks |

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
  │ Actions       │                                 │ Rooms         │ │   │
  └───────────────┘                                 └───────────────┘ │   │
                                                                      │   │
          ┌───────────────────────────────────────────────────────────┘   │
          │ Docker Socket / Exec                        HTTP + WebSocket  │
          v                                                               │
  ┌───────────────────────────────────────────────────────────────────────┴──┐
  │ AI Bot Containers                            MCCFR (Rust) · PPO (Python) │
  └──────────────────────────────────────────────────────────────────────────┘
```

| Layer | Stack |
| :--- | :--- |
| **Backend** | Go `1.26` · `net/http` (`ServeMux`) · Gorilla WebSockets · Embedded SQL migrations (`go:embed`) |
| **Frontend** | React `18` · TypeScript · Vite `6` · Tailwind CSS `3` · `Inter` & `JetBrains Mono` |
| **Data & Cache** | PostgreSQL `17` · Redis `8.8` |
| **Deployment** | Docker & Docker Compose · Kubernetes (`Kind` + Helm chart in `.infra/helm/`) · GitHub Actions CI |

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
make helm-setup     # creates Kind cluster and installs Envoy Gateway
make helm-build     # builds & loads local API + frontend images
make helm-install   # deploys Helm chart from .infra/helm/
make helm-open      # port-forwards gateway to localhost:8090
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
# MCCFR solver (Rust)
cd ../lil-poker-mccfr && docker build -t lil-poker-mccfr .

# PPO RL agent (Python)
cd ../lil-poker-rl && docker build -t lil-poker-rl .
```

When running via `make docker-up`, the API container uses `/var/run/docker.sock` to spawn bots on the Compose network via **Add Bot ▾** in the waiting panel and automatically stops/removes their containers when kicked, when the room closes, or when the server shuts down.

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
# Backend checks
make test
make lint
cd backend && go vet ./... && go run golang.org/x/vuln/cmd/govulncheck@latest ./...

# Frontend checks
cd frontend && npm run lint && npm run build
```

<details>
<summary><strong>Project Structure</strong></summary>

```text
lil-poker/
├── backend/
│   ├── cmd/server/            # Application entrypoint (main.go)
│   └── internal/
│       ├── api/               # HTTP routes, WebSocket hub, bot lifecycle, dashboard API
│       ├── card/              # Card rank & suit primitives
│       ├── deck/              # Crypto-shuffled 52-card deck
│       ├── game/              # Hold'em state machine, side pots, hand/action telemetry
│       ├── hand/              # 5/6/7-card hand evaluator
│       ├── middleware/        # Token-bucket rate limiters
│       ├── room/              # Room manager, Redis registry, SafeGame snapshots
│       ├── store/             # PostgreSQL queries, analytics aggregations, embedded SQL migrations
│       ├── tests/             # Unit & integration test suite
│       └── types/             # Shared API & WebSocket DTOs
├── frontend/
│   ├── src/
│   │   ├── components/        # Table, seats, cards, action bar, activity drawer, analytics modal
│   │   ├── hooks/             # Socket, auth, room, flying chips, felt theme hooks
│   │   └── services/          # Typed REST client
│   └── nginx.conf             # Production SPA + API/WS reverse proxy config
├── docs/screenshots/          # UI showcase screenshots
├── .infra/helm/               # Kind + Envoy Gateway Helm chart
├── docker-compose.yml         # Full-stack local orchestration
└── Makefile                   # Dev, test, lint, Docker, and Kubernetes helpers
```

</details>

<details>
<summary><strong>Key API Endpoints</strong></summary>

| Method & Path | Purpose |
| :--- | :--- |
| `POST /api/auth/register`, `login`, `guest`, `guest/resume`, `logout`, `rebuy`, `GET /api/auth/me` | Authentication, guest sessions, and cash rebuys |
| `GET /api/rooms`, `POST /api/rooms` | List active tables & create room with blind/chip rules |
| `POST /api/game/players`, `start`, `act`, `sit`, `stand`, `add-bot`, `blinds`, `show-cards` | Table seating, gameplay actions, host controls, bot spawning |
| `GET /api/game/status`, `GET /api/game/ws` | Snapshot polling & real-time WebSocket game/chat stream |
| `GET /api/dashboard`, `GET /api/dashboard/hands` | Aggregated player analytics (`mode`, `period`) & paginated hand history |

</details>

---

## License

Licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).
