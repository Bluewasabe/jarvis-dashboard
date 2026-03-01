# J.A.R.V.I.S. Real-Time Agent Dashboard

> A real-time visualization dashboard for the **OpenClaw** AI agent system,
> styled after Iron Man's J.A.R.V.I.S. holographic HUD.

![Tech Stack](https://img.shields.io/badge/React-18.3-61DAFB?logo=react)
![Tech Stack](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript)
![Tech Stack](https://img.shields.io/badge/Vite-5.4-646CFF?logo=vite)
![Tech Stack](https://img.shields.io/badge/Zustand-5.0-orange)

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Project Structure](#project-structure)
4. [Data Flow](#data-flow)
5. [Components](#components)
6. [State Management](#state-management)
7. [WebSocket Protocol](#websocket-protocol)
8. [Design System](#design-system)
9. [Getting Started](#getting-started)
10. [Environment Variables](#environment-variables)
11. [Tech Stack](#tech-stack)
12. [Key Design Decisions](#key-design-decisions)

---

## Overview

The J.A.R.V.I.S. Dashboard connects to OpenClaw's WebSocket gateway to
provide a live, interactive view of all running AI agents. It displays:

- **Agent Graph** — Force-directed visualization of agent hierarchy
  (parent/child relationships, status, activity)
- **Activity Feed** — Scrolling real-time event log with color-coded entries
- **Agent Panel** — Detailed view of a selected agent's thinking, tools, and
  metadata
- **Status Bar** — Connection health, agent count, and server version

All data arrives over a single WebSocket connection with automatic reconnection.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        StatusBar                             │
│  Connection status · Agent count · Server version            │
├────────────────────────────────────────┬─────────────────────┤
│                                        │                     │
│              AgentGraph                │   ActivityFeed      │
│                                        │                     │
│   Force-directed node visualization    │  Real-time event    │
│   of all agents + hierarchy links.     │  log (last 500).    │
│   Canvas-rendered with custom glow.    │  Color-coded by     │
│   Click a node → select that agent.    │  event type.        │
│                                        │                     │
├────────────────────────────────────────┴─────────────────────┤
│                        AgentPanel                            │
│  [Thinking stream]  [Active tools]  [Agent info / metrics]   │
└──────────────────────────────────────────────────────────────┘
```

### Layer Diagram

```
 ┌─────────────────────────────────────────────────────┐
 │  React Components (UI Layer)                        │
 │  StatusBar · AgentGraph · ActivityFeed · AgentPanel  │
 └───────────────────┬─────────────────────────────────┘
                     │ useStore() selectors
 ┌───────────────────▼─────────────────────────────────┐
 │  Zustand Store (State Layer)                        │
 │  agents · events · selectedAgentId · connection     │
 └───────────────────┬─────────────────────────────────┘
                     │ store.getState().handle*()
 ┌───────────────────▼─────────────────────────────────┐
 │  useGateway Hook (Bridge Layer)                     │
 │  Connects GatewayClient → dispatches to store       │
 └───────────────────┬─────────────────────────────────┘
                     │ WebSocket frames
 ┌───────────────────▼─────────────────────────────────┐
 │  GatewayClient (Network Layer)                      │
 │  WebSocket connect · HMAC auth · reconnect logic    │
 └───────────────────┬─────────────────────────────────┘
                     │ ws://localhost:18789
 ┌───────────────────▼─────────────────────────────────┐
 │  OpenClaw Gateway Server                            │
 └─────────────────────────────────────────────────────┘
```

---

## Project Structure

```
jarvis-dashboard/
├── public/
│   └── jarvis-favicon.svg        # JARVIS-themed browser icon
├── src/
│   ├── main.tsx                  # Vite entry — mounts React, imports global CSS
│   ├── App.tsx                   # Root component — useGateway() + Layout
│   ├── index.css                 # Global JARVIS theme (variables, reset, animations)
│   │
│   ├── api/                      # Network layer
│   │   ├── types.ts              # TypeScript types for WebSocket protocol
│   │   └── gateway.ts            # GatewayClient class (WS connect, auth, reconnect)
│   │
│   ├── stores/                   # State management
│   │   └── agentStore.ts         # Zustand store — agents, events, connection state
│   │
│   ├── hooks/                    # React hooks
│   │   └── useGateway.ts         # Bridge hook — GatewayClient ↔ Zustand store
│   │
│   └── components/               # UI components
│       ├── Layout.tsx            # HUD shell — 4-zone flexbox grid
│       ├── StatusBar.tsx         # Top bar — connection, metrics, version
│       ├── AgentGraph.tsx        # Center — force-directed agent graph (Canvas)
│       ├── AgentPanel.tsx        # Bottom — selected agent detail (3-column)
│       ├── ActivityFeed.tsx      # Right sidebar — scrolling event log
│       └── ui/                   # Reusable primitives
│           ├── GlowCard.tsx      # Translucent card with customizable glow border
│           └── PulseRing.tsx     # Animated status dot with expanding ring
│
├── .env                          # Gateway URL + auth token (not committed)
├── index.html                    # HTML shell with #root mount point
├── package.json                  # Dependencies and scripts
├── tsconfig.json                 # TypeScript config
├── tsconfig.app.json             # App-specific TS config
├── vite.config.ts                # Vite dev server and build config
└── Dockerfile                    # Container build (optional)
```

---

## Data Flow

### 1. Connection Handshake

```
Dashboard                         OpenClaw Gateway
   │                                     │
   │──── WebSocket connect ──────────────▶│
   │                                     │
   │◀──── { type: "challenge", nonce } ──│
   │                                     │
   │──── { type: "auth",                 │
   │       identity: "gateway-client",   │
   │       mode: "backend",             │
   │       hash: HMAC(nonce, token) } ──▶│
   │                                     │
   │◀──── { type: "hello-ok",           │
   │       snapshot: { sessions,         │
   │                   agents,           │
   │                   presence } } ─────│
   │                                     │
   │◀──── { type: "event", ... } ────────│  (continuous stream)
```

### 2. Event Processing Pipeline

```
WebSocket frame received
    │
    ▼
GatewayClient.onEvent callback
    │
    ▼
useGateway hook dispatches to store
    │
    ├─── "agent" event  → handleAgentEvent()
    │       ├── Identity resolution (sessionKey → runId → skip)
    │       ├── Update agents Map (status, thinking, tools)
    │       └── Push to events array
    │
    ├─── "hello-ok"     → handleSnapshot()
    │       └── Bulk-load agents + connections from snapshot
    │
    └─── other events   → handlePresence(), etc.
           └── Update connection state, push to events
```

### 3. Agent Identity Resolution

Events arrive with either a `sessionKey` (hierarchical, like
`agent:main:subagent:search`) or just a `runId` (UUID). The store uses
a three-tier resolution strategy:

| Priority | Source       | Example                           | Action                    |
|----------|-------------|-----------------------------------|---------------------------|
| 1        | sessionKey  | `agent:main:subagent:search`      | Derive ID + label + parent |
| 2        | runId map   | UUID previously seen with a key   | Reuse known agent identity |
| 3        | Unknown     | UUID with no prior sessionKey     | Log event, skip node creation |

This prevents phantom UUID nodes from appearing in the agent graph.

---

## Components

### Layout (`Layout.tsx`)

The HUD shell that positions all four zones using nested flexbox. Accepts
child components via render props (`statusBar`, `graph`, `feed`, `panel`).

### StatusBar (`StatusBar.tsx`)

| Element        | Source                    | Visual                  |
|----------------|--------------------------|-------------------------|
| Connection dot | `store.connection`        | PulseRing (green/red/yellow) |
| Status label   | `store.connection`        | "CONNECTED" / "OFFLINE" |
| Agent count    | `store.agents.size`       | Cyan number             |
| Server version | `store.serverVersion`     | Monospace text          |

### AgentGraph (`AgentGraph.tsx`)

Force-directed graph powered by `react-force-graph-2d`. Custom Canvas
rendering draws each node as a glowing circle with:

| Agent Status | Color   | Ring Effect     |
|-------------|---------|-----------------|
| running     | Cyan    | Pulsing ring    |
| thinking    | Purple  | Pulsing ring    |
| tool_use    | Blue    | Pulsing ring    |
| idle        | Gray    | None            |
| error       | Red     | None            |
| completed   | Green   | None            |

Click a node to select that agent → populates the AgentPanel.

### AgentPanel (`AgentPanel.tsx`)

Three-column detail view for the selected agent:

| Column    | Content                                          |
|-----------|--------------------------------------------------|
| Thinking  | Live streaming text from the agent's thought process |
| Tools     | Active tool calls with name, status, timing      |
| Info      | Model, status, parent, session key, timestamps   |

### ActivityFeed (`ActivityFeed.tsx`)

Right-side scrolling event log showing the most recent 500 events.
Each event card is color-coded:

| Event Type    | Color   | CSS Variable       |
|---------------|---------|-------------------|
| assistant     | Purple  | `--accent-purple` |
| tool_start    | Blue    | `--accent-blue`   |
| tool_result   | Green   | `--accent-green`  |
| agent_start   | Cyan    | `--accent-cyan`   |
| agent_end     | Gray    | `--text-dim`      |
| error         | Red     | `--accent-red`    |
| approval      | Yellow  | `--accent-yellow` |
| system        | Gray    | `--text-secondary`|

### UI Primitives

- **GlowCard** — Translucent card with customizable glow border. Uses
  `backdrop-filter: blur(10px)` for glassmorphism. Glow intensifies when
  `active` is true.
- **PulseRing** — Animated status dot. A solid colored circle with a
  breathing ring animation (`pulse-ring` keyframes in `index.css`).

---

## State Management

The application uses a single **Zustand** store (`agentStore.ts`) with
fine-grained selectors to prevent unnecessary re-renders.

### Store Shape

```typescript
{
  // --- Agent data ---
  agents: Map<string, AgentNode>     // All known agents, keyed by derived ID
  connections: ConnectionEdge[]       // Parent → child edges for the graph
  events: DashboardEvent[]           // Rolling buffer (last 500 events)

  // --- UI state ---
  selectedAgentId: string | null     // Currently focused agent

  // --- Connection state ---
  connection: "connected" | "connecting" | "disconnected"
  serverVersion: string | null       // Gateway version from hello-ok

  // --- Actions ---
  handleSnapshot(data)               // Process hello-ok bulk state
  handleAgentEvent(payload)          // Process individual agent events
  handlePresence(payload)            // Process presence updates
  setConnection(status)              // Update connection state
  selectAgent(id)                    // Select an agent for the detail panel
}
```

### Why Zustand?

- **Minimal boilerplate** — No providers, reducers, or action creators
- **Fine-grained subscriptions** — Components only re-render when their
  selected slice changes (e.g., `useStore(s => s.connection)`)
- **Vanilla access** — `useStore.getState()` works outside React (in the
  WebSocket callback), avoiding stale closures

---

## WebSocket Protocol

The dashboard connects to OpenClaw's **Gateway Protocol v3**.

### Connection Parameters

| Parameter    | Value              | Purpose                              |
|-------------|-------------------|--------------------------------------|
| identity    | `"gateway-client"` | Identifies as a gateway client       |
| mode        | `"backend"`        | Bypasses browser security checks     |
| token       | HMAC-SHA256 hash   | Authenticates via challenge-response |

### Frame Format

All frames are JSON objects with a `type` field:

```jsonc
// Inbound (from server)
{ "type": "challenge", "nonce": "..." }
{ "type": "hello-ok", "snapshot": { ... }, "version": "1.2.3" }
{ "type": "event", "topic": "agent", "payload": { ... } }

// Outbound (from dashboard)
{ "type": "auth", "identity": "gateway-client", "mode": "backend", "hash": "..." }
```

### Reconnection

The `GatewayClient` automatically reconnects with exponential backoff:
- Initial delay: 1 second
- Maximum delay: 30 seconds
- Multiplier: 2x per attempt (1s → 2s → 4s → 8s → ... → 30s)

---

## Design System

### Color Palette

| Token             | Hex       | Usage                              |
|-------------------|-----------|------------------------------------|
| `--bg-primary`    | `#0a0e17` | Main background (very dark navy)   |
| `--bg-secondary`  | `#0d1420` | StatusBar, panels                  |
| `--bg-card`       | `rgba(10,20,40,0.85)` | Translucent card backgrounds |
| `--accent-cyan`   | `#00d4ff` | Primary accent (borders, titles)   |
| `--accent-blue`   | `#1a5fff` | Secondary accent (tool execution)  |
| `--accent-green`  | `#00ff88` | Success states                     |
| `--accent-red`    | `#ff3366` | Error states                       |
| `--accent-purple` | `#a855f7` | AI/assistant events                |
| `--accent-yellow` | `#fbbf24` | Warnings, approval requests        |
| `--text-primary`  | `#e0e8f0` | Main text (light gray-blue)        |
| `--text-secondary`| `#8899aa` | Supporting text                    |
| `--text-dim`      | `#5a6a7a` | Muted labels and timestamps        |

### Typography

| Token         | Font Stack                                      | Usage           |
|---------------|-------------------------------------------------|-----------------|
| `--font-ui`   | Inter, Segoe UI, system-ui, sans-serif          | UI text, labels |
| `--font-mono` | JetBrains Mono, Fira Code, Cascadia Code, mono  | Data, code, HUD |

### Effects

- **Glow borders** — `1px solid rgba(0, 212, 255, 0.2)` with box-shadow
- **Glassmorphism** — `backdrop-filter: blur(10px)` on cards
- **Scan-line overlay** — Repeating CSS gradient creating faint horizontal
  lines across the entire viewport (CRT / holographic effect)
- **Pulse animations** — Breathing ring effect on status indicators

### Animations (defined in `index.css`)

| Keyframe       | Duration | Usage                          |
|----------------|----------|--------------------------------|
| `pulse`        | —        | Generic opacity pulse          |
| `pulse-ring`   | 2s       | Status dot breathing ring      |
| `fade-in`      | —        | Activity feed card entrance    |
| `slide-up`     | —        | Agent panel entrance           |
| `glow-pulse`   | —        | Empty state breathing glow     |

---

## Getting Started

### Prerequisites

- **Node.js** 18+ and **npm**
- **OpenClaw** running locally with the gateway enabled on port 18789

### Install & Run

```bash
# Clone and install
cd jarvis-dashboard
npm install

# Configure (create .env or set environment variables)
echo "VITE_GATEWAY_URL=ws://localhost:18789" > .env
echo "VITE_GATEWAY_TOKEN=your-gateway-token-here" >> .env

# Start development server
npm run dev
# → Opens at http://localhost:5173

# Production build
npm run build
npm run preview
```

### Docker (Optional)

```bash
docker build -t jarvis-dashboard .
docker run -p 3000:80 \
  -e VITE_GATEWAY_URL=ws://host.docker.internal:18789 \
  -e VITE_GATEWAY_TOKEN=your-token \
  jarvis-dashboard
```

---

## Environment Variables

| Variable              | Default                       | Description                        |
|-----------------------|-------------------------------|------------------------------------|
| `VITE_GATEWAY_URL`    | `ws://localhost:18789`        | OpenClaw gateway WebSocket URL     |
| `VITE_GATEWAY_TOKEN`  | *(required)*                  | HMAC authentication token          |

These are compile-time variables (Vite `import.meta.env`). Changes require
a dev server restart or rebuild.

---

## Tech Stack

| Layer            | Technology              | Purpose                          |
|------------------|------------------------|----------------------------------|
| Framework        | React 18.3             | UI rendering                     |
| Language         | TypeScript 5.6         | Type safety                      |
| Build Tool       | Vite 5.4               | Fast dev server + production builds |
| State            | Zustand 5.0            | Lightweight reactive store       |
| Graph            | react-force-graph-2d   | Force-directed agent visualization |
| Icons            | lucide-react           | SVG icon components              |
| Fonts            | Inter + JetBrains Mono | UI + monospace typography        |

---

## Key Design Decisions

### Why `"gateway-client"` with `"backend"` mode?

The OpenClaw gateway validates browser clients differently from backend
clients. Browser mode enforces HTTPS and origin checks that block
`localhost` development. Using `"gateway-client"` identity with `"backend"`
mode bypasses these checks while still requiring HMAC authentication.

### Why Canvas rendering for the agent graph?

`react-force-graph-2d` renders to a `<canvas>` element, which allows
custom node painting (glowing circles, pulsing rings, gradient effects)
that would be expensive with SVG DOM nodes. Canvas also handles
frequent redraws efficiently — important when agents update in real-time.

### Why a rolling event buffer (500 max)?

Long-running agent sessions can generate thousands of events. The 500-event
cap prevents unbounded memory growth while keeping enough context for
monitoring. Older events are silently dropped from the front of the array.

### Why three-tier agent identity resolution?

OpenClaw events sometimes arrive with only a `runId` (UUID) and no
`sessionKey`. Without resolution, these would create phantom nodes in the
graph. The three-tier strategy (sessionKey → known runId → skip) ensures
only meaningful agent nodes appear.

---

## License

Private project — not for redistribution.
