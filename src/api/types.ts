/**
 * types.ts — TypeScript type definitions for the OpenClaw Gateway WebSocket protocol.
 *
 * These types mirror the protocol schema used by OpenClaw's gateway server.
 * The gateway communicates via JSON frames over WebSocket, using three frame
 * types: requests (client → server), responses (server → client), and events
 * (server → client, broadcast).
 *
 * Reference: openclaw/src/gateway/protocol/schema/frames.ts
 */

// =============================================================================
// WebSocket Frame Types
// =============================================================================

/**
 * RequestFrame — Sent from client to server to invoke a gateway method.
 *
 * The client assigns a unique `id` so the server can correlate its response.
 * `method` is the gateway RPC name (e.g. "connect", "chat.send", "agent.list").
 * `params` carries method-specific arguments (shape varies per method).
 *
 * Example: { type: "req", id: "jd-123", method: "connect", params: { ... } }
 */
export type RequestFrame = {
  type: "req";       // Discriminator — always "req" for requests
  id: string;        // Client-generated unique ID for request/response correlation
  method: string;    // Gateway method name to invoke
  params?: unknown;  // Method-specific payload (varies per method)
};

/**
 * ResponseFrame — Server's reply to a client RequestFrame.
 *
 * Matched to the request via `id`. If `ok` is true, `payload` contains the
 * result. If `ok` is false, `error` describes what went wrong, including
 * whether the client should retry and how long to wait.
 */
export type ResponseFrame = {
  type: "res";       // Discriminator — always "res" for responses
  id: string;        // Matches the RequestFrame.id this is replying to
  ok: boolean;       // Whether the request succeeded
  payload?: unknown; // Success result (only meaningful when ok === true)
  error?: {
    code: string;          // Machine-readable error code (e.g. "auth_failed")
    message: string;       // Human-readable error description
    details?: unknown;     // Additional error context (optional)
    retryable?: boolean;   // If true, client may retry the request
    retryAfterMs?: number; // Suggested wait before retry (milliseconds)
  };
};

/**
 * EventFrame — Server-pushed broadcast event (not tied to a request).
 *
 * Events are the primary way the gateway pushes real-time data to clients.
 * `event` names include: "agent", "chat", "health", "tick",
 * "exec.approval.requested", "exec.approval.resolved", "presence", etc.
 *
 * `seq` is a monotonically increasing sequence number for ordering.
 * `stateVersion` tracks version counters for presence and health snapshots.
 */
export type EventFrame = {
  type: "event";     // Discriminator — always "event" for broadcasts
  event: string;     // Event name (e.g. "agent", "chat", "health", "tick")
  payload?: unknown; // Event-specific data (shape varies per event type)
  seq?: number;      // Sequence number for event ordering
  stateVersion?: {   // Snapshot version counters (for cache invalidation)
    presence: number;
    health: number;
  };
};

// =============================================================================
// Connection Handshake Types
// =============================================================================

/**
 * HelloOk — The server's response after a successful "connect" handshake.
 *
 * Contains critical bootstrapping data:
 * - `server`: Server identification (version, connection ID)
 * - `features`: Lists of available methods and subscribable events
 * - `snapshot`: Initial state dump (presence, health, session defaults)
 * - `auth`: Authentication result with granted role and scopes
 * - `policy`: Connection limits (max payload size, tick interval, etc.)
 *
 * This is the first meaningful data the client receives after authenticating.
 */
export type HelloOk = {
  type: "hello-ok";      // Discriminator
  protocol: number;      // Negotiated protocol version (currently 3)
  server: {
    version: string;     // Server software version (e.g. "1.2.3")
    commit?: string;     // Git commit hash of the running server
    host?: string;       // Hostname of the server
    connId: string;      // Unique connection ID assigned by the server
  };
  features: {
    methods: string[];   // Available RPC methods (e.g. ["chat.send", "agent.list", ...])
    events: string[];    // Subscribable event types (e.g. ["agent", "chat", "health", ...])
  };
  snapshot: Snapshot;    // Initial state dump — see Snapshot type below
  auth?: {
    deviceToken: string; // Token for device identification
    role: string;        // Granted role (e.g. "operator", "user")
    scopes: string[];    // Granted permission scopes (e.g. ["operator.admin"])
    issuedAtMs?: number; // When the auth token was issued
  };
  policy: {
    maxPayload: number;       // Maximum message size in bytes
    maxBufferedBytes: number;  // Maximum buffered bytes before backpressure
    tickIntervalMs: number;    // Server keep-alive tick interval (ms)
  };
};

// =============================================================================
// Snapshot & Presence Types
// =============================================================================

/**
 * PresenceEntry — Represents a connected client or device in the system.
 *
 * The gateway tracks all connected clients (CLI sessions, web UIs, bots)
 * and broadcasts their presence state. Each entry describes one connection.
 */
export type PresenceEntry = {
  host?: string;              // Hostname the client connected from
  ip?: string;                // Client IP address
  version?: string;           // Client software version
  platform?: string;          // Platform identifier (e.g. "win32", "linux", "darwin")
  deviceFamily?: string;      // Device type family
  mode?: string;              // Client mode (e.g. "backend", "webchat")
  lastInputSeconds?: number;  // Seconds since last user input (idle tracking)
  reason?: string;            // Connection reason or status text
  tags?: string[];            // Metadata tags attached to this connection
  text?: string;              // Human-readable status text
  ts: number;                 // Timestamp when this presence entry was created/updated
  deviceId?: string;          // Unique device identifier
  roles?: string[];           // Roles assigned to this client
  scopes?: string[];          // Permission scopes granted to this client
  instanceId?: string;        // Server instance ID (for multi-instance deployments)
};

/**
 * Snapshot — Full system state provided at connection time.
 *
 * Delivered inside HelloOk. Gives the client a complete picture of the
 * current system state so it doesn't need to query for initial data.
 */
export type Snapshot = {
  presence: PresenceEntry[];  // All currently connected clients
  health: unknown;            // System health metrics (CPU, memory, etc.)
  stateVersion: {             // Version counters for incremental updates
    presence: number;
    health: number;
  };
  uptimeMs: number;           // Server uptime in milliseconds
  configPath?: string;        // Path to the server configuration file
  stateDir?: string;          // Path to the server state directory
  sessionDefaults?: {         // Default session configuration
    defaultAgentId: string;   // Default agent to use for new sessions
    mainKey: string;          // Main agent key
    mainSessionKey: string;   // Main session key identifier
    scope?: string;           // Default permission scope
  };
  authMode?: "none" | "token" | "password" | "trusted-proxy"; // Server auth mode
};

// =============================================================================
// Agent Event Types
// =============================================================================

/**
 * AgentEventStream — The four categories of agent event streams.
 *
 * - "lifecycle": Agent start, end, error, abort events
 * - "assistant": AI model output text (thinking/streaming deltas)
 * - "tool":      Tool invocation start, progress, result, error
 * - "error":     Agent-level errors not tied to a specific phase
 */
export type AgentEventStream = "lifecycle" | "assistant" | "tool" | "error";

/**
 * AgentEventPayload — The payload inside an EventFrame when event === "agent".
 *
 * Every agent event carries a `runId` (unique per agent execution run) and
 * optionally a `sessionKey` (hierarchical identifier like "agent:main:subagent:search").
 * The `stream` field indicates which category this event belongs to, and
 * `data` carries stream-specific details.
 */
export type AgentEventPayload = {
  runId: string;               // Unique ID for this agent execution run (UUID)
  seq: number;                 // Sequence number within this run
  stream: AgentEventStream;    // Which event stream this belongs to
  ts: number;                  // Unix timestamp (milliseconds) when the event occurred
  data: Record<string, unknown>; // Stream-specific data (varies by stream type)
  sessionKey?: string;         // Hierarchical session key (e.g. "agent:main:subagent:search")
};

// =============================================================================
// Dashboard State Types
// =============================================================================

/**
 * AgentStatus — Possible states an agent can be in on the dashboard.
 *
 * Used to drive visual indicators (node colors, glow effects, status text)
 * in the agent graph and detail panel.
 */
export type AgentStatus =
  | "idle"       // Agent exists but is not currently active
  | "thinking"   // Agent is generating AI model output (cyan glow)
  | "executing"  // Agent is running a tool (blue glow)
  | "waiting"    // Agent is waiting for approval or input (yellow glow)
  | "error"      // Agent encountered an error (red glow)
  | "completed"; // Agent finished its run successfully (green glow)

/**
 * AgentNode — Represents a single agent in the dashboard's graph.
 *
 * Each node corresponds to one agent session (main agent or sub-agent).
 * The `parentId` field creates the tree hierarchy: sub-agents point to
 * their parent agent, forming the force-directed graph edges.
 */
export type AgentNode = {
  id: string;              // Derived from sessionKey (e.g. "main" or "main/search")
  runId?: string;          // The current execution run UUID
  sessionKey?: string;     // Original OpenClaw session key (e.g. "agent:main")
  label: string;           // Human-readable display name (e.g. "main", "search")
  status: AgentStatus;     // Current agent status (drives visual styling)
  parentId?: string;       // Parent agent ID (creates graph edges)
  model?: string;          // AI model being used (e.g. "claude-sonnet-4-5-20250929")
  currentText?: string;    // Latest thinking/streaming text from the assistant
  currentTool?: string;    // Name of the currently executing tool (if any)
  startedAt?: number;      // Timestamp when the agent started (ms)
  endedAt?: number;        // Timestamp when the agent ended (ms)
  error?: string;          // Error message if the agent errored
  tokenCount?: number;     // Total tokens used by this agent (future use)
};

/**
 * AgentEdge — A connection line between two agents in the graph.
 *
 * Represents a parent-child relationship. `active` is true when the
 * child agent is currently thinking or executing (triggers animated
 * particle effect on the link).
 */
export type AgentEdge = {
  source: string;   // Parent agent ID
  target: string;   // Child agent ID
  active: boolean;  // True if the child is currently active (triggers animation)
};

/**
 * DashboardEvent — A single entry in the Activity Feed sidebar.
 *
 * These are derived from gateway events but simplified for display.
 * Each event has a type (for color coding), an optional agent association,
 * and a human-readable summary. The detail field holds expanded info.
 */
export type DashboardEvent = {
  id: string;                // Unique event ID (generated locally, e.g. "evt-42")
  timestamp: number;         // When the event was received (ms since epoch)
  type: "lifecycle" | "assistant" | "tool" | "chat" | "error" | "approval" | "system";
  agentId?: string;          // Associated agent ID (if applicable)
  agentLabel?: string;       // Human-readable agent label (for display)
  summary: string;           // One-line event description
  detail?: string;           // Extended details (JSON, error messages, etc.)
  runId?: string;            // Associated agent run ID
};

/**
 * ConnectionState — The WebSocket connection lifecycle states.
 *
 * Drives the status indicator in the StatusBar component:
 * - "disconnected": No connection (red indicator)
 * - "connecting":   WebSocket opening (yellow indicator)
 * - "authenticating": WS open, sending connect handshake (yellow indicator)
 * - "connected":    Fully authenticated and receiving events (green indicator)
 */
export type ConnectionState = "disconnected" | "connecting" | "authenticating" | "connected";

/**
 * ChatEventPayload — Payload for "chat" events from the gateway.
 *
 * Chat events track the lifecycle of a chat response:
 * - "delta": Streaming text chunk (partial response)
 * - "final": Complete response ready
 * - "error": Chat generation failed
 */
export type ChatEventPayload = {
  runId: string;          // Agent run that produced this chat
  sessionKey: string;     // Session this chat belongs to
  seq: number;            // Sequence within the chat stream
  state: "delta" | "final" | "error"; // Chat event phase
  message?: {             // The chat message content (present on delta/final)
    role: string;         // Message role ("assistant", "user", etc.)
    content: { type: string; text: string }[]; // Content blocks
    timestamp: number;    // When the message was generated
  };
  errorMessage?: string;  // Error description (present on error state)
};
