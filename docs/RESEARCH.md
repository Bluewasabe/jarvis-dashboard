# J.A.R.V.I.S. Dashboard — Research Document

> Comprehensive research findings for building a real-time agent visualization dashboard
> for the OpenClaw AI agent system, styled after the Iron Man J.A.R.V.I.S. aesthetic.

---

## Table of Contents

1. [OpenClaw WebSocket Gateway API](#1-openclaw-websocket-gateway-api)
2. [Agent Event System](#2-agent-event-system)
3. [Sub-Agent Hierarchy Model](#3-sub-agent-hierarchy-model)
4. [UI Framework & Library Analysis](#4-ui-framework--library-analysis)
5. [Graph Visualization Libraries](#5-graph-visualization-libraries)
6. [JARVIS Design Research](#6-jarvis-design-research)
7. [Pixel Agents Architecture (Reference)](#7-pixel-agents-architecture-reference)
8. [Key Source Files](#8-key-source-files)

---

## 1. OpenClaw WebSocket Gateway API

### Connection Protocol

The OpenClaw gateway exposes a WebSocket server on **port 18789**. The connection handshake follows a challenge-response pattern:

```
Client                          Gateway
  |                               |
  |-------- WS Connect --------->|
  |                               |
  |<--- event: connect.challenge -|   (contains nonce)
  |                               |
  |-------- req: connect -------->|   (HMAC-SHA256 of nonce with token)
  |                               |
  |<------- hello-ok ------------|   (snapshot, features, policy)
  |                               |
  |<======= event stream =======>|   (real-time events)
```

**Authentication**: The gateway uses `OPENCLAW_GATEWAY_TOKEN` for auth. The browser client in OpenClaw's UI supports both token-based and device-identity-based auth (with crypto.subtle for secure contexts).

**Protocol Version**: Currently protocol version 3.

**Source**: `openclaw/ui/src/ui/gateway.ts`

### Frame Types

All communication uses JSON frames with a discriminated `type` field:

| Frame Type | Direction | Description |
|-----------|-----------|-------------|
| `req` | Client -> Server | Request with method + params |
| `res` | Server -> Client | Response to a request (ok/error) |
| `event` | Server -> Client | Broadcast event with payload |

**Request Frame:**
```typescript
{
  type: "req",
  id: string,        // UUID for correlating response
  method: string,    // Method name (e.g., "chat.send")
  params?: unknown   // Method-specific parameters
}
```

**Response Frame:**
```typescript
{
  type: "res",
  id: string,        // Matches request ID
  ok: boolean,
  payload?: unknown,
  error?: {
    code: string,
    message: string,
    details?: unknown,
    retryable?: boolean,
    retryAfterMs?: number
  }
}
```

**Event Frame:**
```typescript
{
  type: "event",
  event: string,           // Event name (e.g., "agent", "chat")
  payload?: unknown,
  seq?: number,            // Monotonic sequence number
  stateVersion?: {
    presence: number,
    health: number
  }
}
```

**Source**: `openclaw/src/gateway/protocol/schema/frames.ts`

### Hello-OK Response (Connection Snapshot)

After successful authentication, the gateway sends a `hello-ok` frame containing:

```typescript
{
  type: "hello-ok",
  protocol: number,          // Protocol version (3)
  server: {
    version: string,
    commit?: string,
    host?: string,
    connId: string           // Unique connection ID
  },
  features: {
    methods: string[],       // All available methods
    events: string[]         // All available event types
  },
  snapshot: {
    presence: PresenceEntry[],   // Connected clients
    health: any,                 // System health metrics
    stateVersion: {
      presence: number,
      health: number
    },
    uptimeMs: number,
    configPath?: string,
    stateDir?: string,
    sessionDefaults?: {
      defaultAgentId: string,
      mainKey: string,
      mainSessionKey: string,
      scope?: string
    },
    authMode?: "none" | "token" | "password" | "trusted-proxy"
  },
  auth?: {
    deviceToken: string,
    role: string,
    scopes: string[],
    issuedAtMs?: number
  },
  policy: {
    maxPayload: number,
    maxBufferedBytes: number,
    tickIntervalMs: number
  }
}
```

**Source**: `openclaw/src/gateway/protocol/schema/snapshot.ts`, `frames.ts`

### Gateway Client Types

OpenClaw recognizes these client identities:

| Client ID | Description |
|-----------|-------------|
| `webchat-ui` | Web chat interface |
| `openclaw-control-ui` | Control panel UI |
| `webchat` | Generic webchat |
| `cli` | Command-line interface |
| `gateway-client` | Gateway-to-gateway |
| `openclaw-macos` | macOS app |
| `openclaw-ios` | iOS app |
| `openclaw-android` | Android app |
| `node-host` | Node host process |
| `test` | Test client |
| `fingerprint` | Fingerprint service |
| `openclaw-probe` | Monitoring probe |

**Client Modes**: `webchat`, `cli`, `ui`, `backend`, `node`, `probe`, `test`

**Client Capabilities**: `tool-events` -- opt-in to receive tool execution events.

**Source**: `openclaw/src/gateway/protocol/client-info.ts`

### Complete Method List (~93 methods)

#### Connect & System
| Method | Description |
|--------|-------------|
| `connect` | Authenticate and establish session |
| `health` | Get system health snapshot |
| `status` | Get gateway status |
| `last-heartbeat` | Get last heartbeat timestamp |
| `set-heartbeats` | Configure heartbeat intervals |
| `system-presence` | Update system presence |
| `system-event` | Emit a system event |

#### Agent & Chat
| Method | Description |
|--------|-------------|
| `agent` | Invoke an agent with a message |
| `agent.wait` | Wait for an agent run to complete |
| `agent.identity.get` | Get agent identity (name, avatar, emoji) |
| `chat.send` | Send a chat message to an agent |
| `chat.abort` | Abort an in-progress chat |
| `chat.history` | Retrieve chat history |
| `send` | Send a message to a channel |

#### Sessions
| Method | Description |
|--------|-------------|
| `sessions.list` | List all sessions |
| `sessions.preview` | Preview session content |
| `sessions.patch` | Update session metadata |
| `sessions.reset` | Reset a session |
| `sessions.delete` | Delete a session and transcript |
| `sessions.compact` | Compact session transcript |
| `sessions.resolve` | Resolve a session key |
| `sessions.usage` | Get session token usage |

#### Agents Management
| Method | Description |
|--------|-------------|
| `agents.list` | List configured agents |
| `agents.create` | Create a new agent |
| `agents.update` | Update agent configuration |
| `agents.delete` | Delete an agent |
| `agents.files.list` | List agent's files |
| `agents.files.get` | Get agent file content |
| `agents.files.set` | Set agent file content |

#### Node Management
| Method | Description |
|--------|-------------|
| `node.list` | List connected nodes |
| `node.describe` | Describe a node's capabilities |
| `node.invoke` | Invoke a node action |
| `node.invoke.result` | Get node invocation result |
| `node.event` | Emit node event |
| `node.pair.request` | Request node pairing |
| `node.pair.list` | List pairing requests |
| `node.pair.approve` | Approve pairing |
| `node.pair.reject` | Reject pairing |
| `node.pair.verify` | Verify pairing |
| `node.rename` | Rename a node |

#### Device Management
| Method | Description |
|--------|-------------|
| `device.pair.list` | List device pairings |
| `device.pair.approve` | Approve device |
| `device.pair.reject` | Reject device |
| `device.token.rotate` | Rotate device token |
| `device.token.revoke` | Revoke device token |

#### Execution Approvals
| Method | Description |
|--------|-------------|
| `exec.approval.request` | Request execution approval |
| `exec.approval.waitDecision` | Wait for approval decision |
| `exec.approval.resolve` | Resolve an approval |
| `exec.approvals.get` | Get approval settings |
| `exec.approvals.set` | Set approval settings |
| `exec.approvals.node.get` | Get node approval settings |
| `exec.approvals.node.set` | Set node approval settings |

#### Configuration
| Method | Description |
|--------|-------------|
| `config.get` | Get configuration |
| `config.apply` | Apply configuration changes |
| `config.patch` | Patch configuration |
| `config.set` | Set configuration value |
| `config.schema` | Get config schema |

#### TTS & Voice
| Method | Description |
|--------|-------------|
| `talk.mode` | Set talk mode |
| `talk.config` | Get talk configuration |
| `voicewake.get` | Get voice wake settings |
| `voicewake.set` | Set voice wake settings |
| `wake` | Wake agent with mode (now/next-heartbeat) |
| `tts.status` | TTS service status |
| `tts.enable` | Enable TTS |
| `tts.disable` | Disable TTS |
| `tts.convert` | Convert text to speech |
| `tts.setProvider` | Set TTS provider |
| `tts.providers` | List TTS providers |

#### Models, Skills, Logs
| Method | Description |
|--------|-------------|
| `models.list` | List available LLM models |
| `skills.status` | Get skills status |
| `skills.install` | Install a skill |
| `skills.update` | Update a skill |
| `skills.bins` | List skill binaries |
| `logs.tail` | Tail gateway logs |

#### Cron
| Method | Description |
|--------|-------------|
| `cron.list` | List cron jobs |
| `cron.status` | Get cron status |
| `cron.add` | Add a cron job |
| `cron.update` | Update a cron job |
| `cron.remove` | Remove a cron job |
| `cron.run` | Run a cron job now |
| `cron.runs` | List cron run history |

#### Usage, Web, Wizard
| Method | Description |
|--------|-------------|
| `usage.status` | Get usage stats |
| `usage.cost` | Get cost breakdown |
| `web.login.start` | Start web login flow |
| `web.login.wait` | Wait for login completion |
| `browser.request` | Browser request proxy |
| `wizard.start` | Start setup wizard |
| `wizard.next` | Next wizard step |
| `wizard.cancel` | Cancel wizard |
| `wizard.status` | Get wizard status |
| `update.run` | Run system update |

### Complete Event List (~19 event types)

| Event | Description |
|-------|-------------|
| `connect.challenge` | Authentication challenge with nonce |
| `agent` | Agent execution events (lifecycle, assistant, tool streams) |
| `chat` | Chat message events (delta, final, error states) |
| `presence` | Client presence updates |
| `health` | System health snapshots |
| `tick` | Keep-alive tick events |
| `cron` | Cron job execution events |
| `shutdown` | Server shutdown notification |
| `heartbeat` | Agent heartbeat events |
| `voicewake.changed` | Voice wake configuration changes |
| `talk.mode` | Talk mode state changes |
| `device.pair.requested` | Device pairing request |
| `device.pair.resolved` | Device pairing decision |
| `node.pair.requested` | Node pairing request |
| `node.pair.resolved` | Node pairing decision |
| `exec.approval.requested` | Execution approval request |
| `exec.approval.resolved` | Execution approval decision |

---

## 2. Agent Event System

### AgentEventPayload Structure

Every agent event follows this structure:

```typescript
type AgentEventPayload = {
  runId: string;                    // Unique identifier for this agent run
  seq: number;                      // Monotonic sequence number per runId
  stream: AgentEventStream;         // Stream type
  ts: number;                       // Timestamp (Date.now())
  data: Record<string, unknown>;    // Stream-specific data
  sessionKey?: string;              // Added by gateway when broadcasting
};
```

**Source**: `openclaw/src/infra/agent-events.ts`

### Agent Event Streams

#### `lifecycle` Stream
Tracks agent run lifecycle phases:

| Phase | Data | Description |
|-------|------|-------------|
| `start` | `{ phase: "start", startedAt: number }` | Agent run begins |
| `end` | `{ phase: "end", endedAt: number, aborted?: boolean }` | Agent run completes |
| `error` | `{ phase: "error", endedAt: number, error: string }` | Agent run errors |

#### `assistant` Stream
Streams the agent's thinking/response text:

```typescript
{
  stream: "assistant",
  data: {
    text: string    // Accumulated response text so far
  }
}
```

The gateway throttles assistant delta broadcasts to every 150ms to avoid flooding.

#### `tool` Stream
Tool/skill execution events:

| Phase | Data | Description |
|-------|------|-------------|
| `start` | `{ tool: string, input: unknown }` | Tool invocation begins |
| `update` | `{ partialResult: unknown }` | Incremental tool output |
| `result` | `{ result: unknown }` | Tool completes |

**Note**: Tool event details (`result`, `partialResult`) are stripped unless the client has `tool-events` capability AND verbose level is `full`.

#### `error` Stream
Error events with diagnostic data:

```typescript
{
  stream: "error",
  data: {
    reason: string,
    expected?: number,
    received?: number
  }
}
```

### Chat Event Payloads

Chat events wrap agent responses for UI consumption:

```typescript
// Delta (streaming)
{
  runId: string,
  sessionKey: string,
  seq: number,
  state: "delta",
  message: {
    role: "assistant",
    content: [{ type: "text", text: string }],
    timestamp: number
  }
}

// Final (complete)
{
  runId: string,
  sessionKey: string,
  seq: number,
  state: "final",
  message?: { ... }    // Omitted for silent replies
}

// Error
{
  runId: string,
  sessionKey: string,
  seq: number,
  state: "error",
  errorMessage?: string
}
```

### Event Broadcasting Architecture

```
Agent Process
    |
    v
emitAgentEvent(payload)  ->  EventEmitter (in-process)
    |
    v
createAgentEventHandler()  ->  Decides routing:
    |
    |-- broadcast("agent", payload)     ->  All connected WS clients
    |-- broadcastToConnIds(...)         ->  Specific WS clients (tool events)
    |-- nodeSendToSession(...)          ->  Node/channel subscribers
    |-- emitChatDelta(...)              ->  Chat stream updates
    +-- emitChatFinal(...)              ->  Chat completion
```

**Source**: `openclaw/src/gateway/server-chat.ts`

---

## 3. Sub-Agent Hierarchy Model

### Session Key Pattern

Sub-agents are identified by session keys following the pattern:
```
agent:<mainAgentId>:subagent:<childLabel>
```

Example: `agent:jarvis:subagent:research-assistant`

### SubagentRunRecord

Each sub-agent run is tracked with:

```typescript
type SubagentRunRecord = {
  runId: string;
  childSessionKey: string;           // Sub-agent's session key
  requesterSessionKey: string;       // Parent agent's session key
  requesterOrigin?: DeliveryContext;  // Where the request came from
  requesterDisplayKey: string;       // Display name for parent
  task: string;                      // Task description
  cleanup: "delete" | "keep";       // What to do after completion
  label?: string;                    // Human-readable label
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  outcome?: SubagentRunOutcome;      // { status: "ok" | "error" | "timeout", error?: string }
  archiveAtMs?: number;
  cleanupCompletedAt?: number;
};
```

### Hierarchy Visualization Data

To build a tree visualization:
1. Parse `sessionKey` patterns to find parent-child relationships
2. Use `requesterSessionKey` -> `childSessionKey` mappings from SubagentRunRecord
3. Track `lifecycle` events to know which agents are active
4. Use `outcome` to show completed/failed/timed-out agents

**Source**: `openclaw/src/agents/subagent-registry.ts`

---

## 4. UI Framework & Library Analysis

### React 19 + Vite 6 (Recommended Stack)

**Why React 19:**
- Industry standard, huge ecosystem
- Concurrent rendering for smooth real-time updates
- Server Components not needed (this is a pure client-side dashboard)
- React 19 has `use()` hook for cleaner async data
- Compatible with all visualization libraries

**Why Vite 6:**
- Fast HMR for development
- Native TypeScript support
- Optimized production builds
- Simple configuration

### ARWES Framework (Researched, Not Recommended)

ARWES (arwes.dev) is a sci-fi/cyberpunk UI framework for React.

**Pros:**
- Purpose-built for sci-fi UIs
- Animated borders, glowing effects, sound effects
- Designed for exactly this kind of project

**Cons:**
- Still in alpha (v1.0.0-alpha.31 as of research)
- Breaking changes between versions
- Limited community, sparse documentation
- Heavy dependency for effects achievable with CSS
- Would lock us into their component model

**Verdict**: Use ARWES as design inspiration only. Implement the visual effects with custom CSS.

### Zustand (State Management)

**Why Zustand over Redux/Context:**
- Minimal boilerplate (no reducers, actions, dispatchers)
- Works great with WebSocket streams
- Built-in `subscribe` for external integrations
- Tiny bundle size (~1KB)
- Perfect for real-time state that changes rapidly

---

## 5. Graph Visualization Libraries

### Option A: react-force-graph-2d (Recommended)

**Pros:** Real-time friendly, built-in zoom/pan/drag, custom Canvas rendering, D3-force physics, ~50KB
**Cons:** 2D only, requires Canvas API for custom nodes

### Option B: @react-three/fiber (Three.js)

**Pros:** True 3D holographic, shader effects, particle systems, most JARVIS-like
**Cons:** Complex, hard text rendering, ~200KB+, overkill for MVP

### Option C: Cytoscape.js

**Pros:** Rich graph features, layout algorithms, built-in styling
**Cons:** Not real-time optimized, enterprise feel, ~300KB, SVG-based

### Option D: D3.js Direct

**Pros:** Maximum control, no abstraction overhead
**Cons:** Significant boilerplate, manual React integration

### Comparison Matrix

| Feature | force-graph-2d | Three.js | Cytoscape | D3 Raw |
|---------|---------------|----------|-----------|--------|
| Real-time perf | Excellent | Good | Fair | Good |
| Visual wow | Good | Excellent | Fair | Good |
| Dev speed | Fast | Slow | Medium | Slow |
| Bundle size | ~50KB | ~200KB+ | ~300KB | ~100KB |
| JARVIS look | Good (custom) | Excellent | Poor | Good |

---

## 6. JARVIS Design Research

### Iron Man HUD Design Principles

1. Dark background: Near-black with blue/navy tint (#0a0e17)
2. Cyan/blue accent: Primary glow (#00d4ff) with blue (#1a5fff)
3. Translucent panels: Semi-transparent with frosted glass
4. Geometric patterns: Hexagonal grids, circular HUD elements
5. Information density: Multiple data streams visible simultaneously
6. Animated transitions: Smooth fades, slides, scale animations
7. Glowing edges: Subtle border glow on interactive elements
8. Monospace typography: Data in monospace, labels in sans-serif
9. Minimal color palette: Monochrome with strategic accents
10. Scan-line effects: Subtle overlay animations

### Three Design Concepts

**Concept 1 - Command Center (Recommended):** Grid layout, graph center, sidebars, bottom detail panel. Best for daily operational use.

**Concept 2 - Holographic Panels:** Floating draggable glassmorphism panels. Best for demos and wow factor.

**Concept 3 - Arc Reactor Core:** Radial layout with concentric rings. Most artistic but least practical.

---

## 7. Pixel Agents Architecture (Reference)

Key patterns adopted from Pixel Agents VS Code extension:

1. **State machine for agent status**: IDLE -> THINKING -> EXECUTING -> WAITING -> COMPLETED/ERROR
2. **Canvas 2D rendering**: Confirmed as right approach for real-time
3. **Message-passing protocol**: WebSocket frames mirror postMessage pattern
4. **Event stream processing**: JSONL file watching maps to WS event subscription

---

## 8. Key Source Files

| File | Purpose |
|------|---------|
| `openclaw/ui/src/ui/gateway.ts` | Browser WS client to adapt |
| `openclaw/src/gateway/protocol/schema/frames.ts` | Frame type definitions |
| `openclaw/src/gateway/protocol/schema/agent.ts` | Agent event schema |
| `openclaw/src/gateway/protocol/schema/snapshot.ts` | Snapshot/presence schema |
| `openclaw/src/gateway/protocol/client-info.ts` | Client IDs, modes, caps |
| `openclaw/src/gateway/server-chat.ts` | Event handler and broadcasting |
| `openclaw/src/agents/subagent-registry.ts` | Sub-agent lifecycle |
| `openclaw/src/infra/agent-events.ts` | AgentEventPayload type |
