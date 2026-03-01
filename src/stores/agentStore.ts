/**
 * agentStore.ts — Central state management for the JARVIS dashboard.
 *
 * Uses Zustand (a lightweight React state library) to manage all dashboard state:
 * - WebSocket connection status
 * - Agent nodes and their hierarchy (for the graph visualization)
 * - Real-time event feed (activity sidebar)
 * - User selection state (which agent is focused)
 *
 * ## How Agent Events Flow Through the Store
 *
 * 1. Gateway sends an EventFrame with event === "agent"
 * 2. useGateway hook calls handleEvent() on this store
 * 3. handleEvent() dispatches to handleAgentEvent() based on event type
 * 4. handleAgentEvent() resolves the agent identity (sessionKey → agentId)
 * 5. upsertAgent() creates or updates the agent node in the graph
 * 6. pushEvent() adds an entry to the activity feed
 * 7. React components re-render via Zustand subscriptions
 *
 * ## Agent Identity Resolution
 *
 * OpenClaw uses two identifiers for agents:
 * - `sessionKey`: Hierarchical key like "agent:main:subagent:search"
 * - `runId`: UUID unique to each execution run
 *
 * Not all events carry a sessionKey. The `runIdToAgentId` map bridges
 * this gap: when we first see a sessionKey+runId pair, we store the
 * mapping. Later events with only a runId can look up the agent.
 */

import { create } from "zustand";
import type {
  AgentEdge,
  AgentEventPayload,
  AgentNode,
  ConnectionState,
  DashboardEvent,
  EventFrame,
  HelloOk,
  Snapshot,
} from "../api/types";

// =============================================================================
// Constants & Module-Level State
// =============================================================================

/** Maximum number of events kept in the activity feed (older events are dropped) */
const MAX_EVENTS = 500;

/**
 * runIdToAgentId — Maps agent run UUIDs to derived agent IDs.
 *
 * When an event arrives with both a sessionKey and runId, we store the
 * mapping here. Later events that only have a runId (no sessionKey) can
 * look up their agent, preventing phantom graph nodes with UUID labels.
 *
 * This map lives outside the Zustand store because it's a lookup index,
 * not UI state that needs to trigger re-renders.
 */
const runIdToAgentId = new Map<string, string>();

/** Auto-incrementing counter for generating unique dashboard event IDs */
let eventIdCounter = 0;

/**
 * nextEventId — Generates a sequential event ID for the activity feed.
 * Format: "evt-1", "evt-2", etc. Simple and readable for debugging.
 */
function nextEventId(): string {
  return `evt-${++eventIdCounter}`;
}

// =============================================================================
// Agent Identity Helpers
// =============================================================================

/**
 * deriveAgentId — Converts an OpenClaw sessionKey into a graph node ID.
 *
 * Strips the "agent:" prefix and replaces ":subagent:" with "/" for readability.
 *
 * Examples:
 *   "agent:main"                    → "main"
 *   "agent:main:subagent:search"    → "main/search"
 *   "agent:main:subagent:code-gen"  → "main/code-gen"
 *
 * @param sessionKey - The OpenClaw hierarchical session key
 * @returns A cleaned-up ID suitable for graph node identification
 */
function deriveAgentId(sessionKey: string): string {
  return sessionKey.replace(/^agent:/, "").replace(/:subagent:/, "/");
}

/**
 * deriveParentId — Extracts the parent agent ID from a sub-agent's sessionKey.
 *
 * If the sessionKey follows the pattern "agent:<parent>:subagent:<child>",
 * returns the parent's agent ID. Returns undefined for top-level agents.
 *
 * Examples:
 *   "agent:main:subagent:search" → "main" (parent is the main agent)
 *   "agent:main"                 → undefined (no parent — this IS the main agent)
 *
 * @param sessionKey - The OpenClaw hierarchical session key
 * @returns Parent agent ID, or undefined if this is a top-level agent
 */
function deriveParentId(sessionKey: string): string | undefined {
  const match = sessionKey.match(/^(agent:[^:]+):subagent:/);
  if (match) {
    return deriveAgentId(match[1]);
  }
  return undefined;
}

/** Regex to detect UUID strings (used to avoid ugly UUID labels in the graph) */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * labelFromSessionKey — Extracts a human-readable label from a sessionKey.
 *
 * Takes the last colon-separated segment as the display name. If that
 * segment is a UUID (from runId fallback), shortens it to "agent-{first8}".
 *
 * Examples:
 *   "agent:main"                    → "main"
 *   "agent:main:subagent:search"    → "search"
 *   "550e8400-e29b-41d4-a716-..."   → "agent-550e8400"
 *
 * @param sessionKey - The key to extract a label from
 * @returns Human-readable label for display in the graph
 */
function labelFromSessionKey(sessionKey: string): string {
  const parts = sessionKey.split(":");
  const last = parts[parts.length - 1] || sessionKey;
  if (UUID_RE.test(last)) {
    return `agent-${last.slice(0, 8)}`;
  }
  return last;
}

// =============================================================================
// Store Type Definition
// =============================================================================

/**
 * AgentStoreState — The complete state shape for the JARVIS dashboard.
 *
 * Split into sections:
 * - Connection: WebSocket connection status and server info
 * - Agents: Graph nodes and edges for visualization
 * - Events: Activity feed entries
 * - Selection: Currently selected agent for the detail panel
 * - Snapshot: Initial state dump from the gateway
 * - Actions: Functions that modify state (called from hooks/components)
 */
export type AgentStoreState = {
  // --- Connection State ---
  connectionState: ConnectionState;  // Current WebSocket connection phase
  serverVersion: string | null;      // OpenClaw server version (from hello-ok)
  connId: string | null;             // Connection ID assigned by the server
  uptimeMs: number;                  // Server uptime in milliseconds

  // --- Agent Graph ---
  agents: Map<string, AgentNode>;    // All known agents, keyed by agent ID
  edges: AgentEdge[];                // Parent-child edges (rebuilt on every agent update)

  // --- Activity Feed ---
  events: DashboardEvent[];          // Recent events (newest first, capped at MAX_EVENTS)

  // --- UI Selection ---
  selectedAgentId: string | null;    // ID of the agent selected in the graph (or null)

  // --- Server Snapshot ---
  snapshot: Snapshot | null;         // Full system snapshot from hello-ok

  // --- Actions ---
  setConnectionState: (state: ConnectionState) => void;  // Update connection indicator
  handleHello: (hello: HelloOk) => void;                 // Process hello-ok handshake
  handleEvent: (evt: EventFrame) => void;                // Route incoming gateway events
  selectAgent: (id: string | null) => void;              // Set/clear selected agent
  clearAll: () => void;                                  // Reset all agent/event state
};

// =============================================================================
// Zustand Store
// =============================================================================

/**
 * useAgentStore — The main Zustand store hook.
 *
 * Usage in components:
 *   const agents = useAgentStore((s) => s.agents);
 *   const selectAgent = useAgentStore((s) => s.selectAgent);
 *
 * Zustand automatically re-renders components only when their selected
 * slice of state changes, keeping the dashboard performant even with
 * high-frequency event streams.
 */
export const useAgentStore = create<AgentStoreState>((set, get) => ({
  // Initial state — everything empty/disconnected
  connectionState: "disconnected",
  serverVersion: null,
  connId: null,
  uptimeMs: 0,
  agents: new Map(),
  edges: [],
  events: [],
  selectedAgentId: null,
  snapshot: null,

  /**
   * setConnectionState — Updates the connection status indicator.
   * Called by useGateway hook when the WebSocket state changes.
   */
  setConnectionState: (connectionState) => set({ connectionState }),

  /**
   * handleHello — Processes the hello-ok response after successful authentication.
   *
   * Extracts server version, connection ID, uptime, and the full system
   * snapshot. This is the first data we receive after connecting.
   */
  handleHello: (hello) => {
    set({
      serverVersion: hello.server.version,
      connId: hello.server.connId,
      uptimeMs: hello.snapshot.uptimeMs,
      snapshot: hello.snapshot,
      connectionState: "connected",
    });
  },

  /**
   * handleEvent — Main event dispatcher for all gateway events.
   *
   * Routes events by type to specialized handlers:
   * - "agent"  → handleAgentEvent() — agent lifecycle, thinking, tools
   * - "chat"   → handleChatEvent() — chat message completions
   * - "health" → Updates the system health snapshot
   * - "exec.approval.requested" → Logs to activity feed
   * - "tick"   → Silent keep-alive (ignored)
   * - Everything else → Logged as system event in activity feed
   */
  handleEvent: (evt) => {
    const state = get();

    if (evt.event === "agent") {
      handleAgentEvent(evt.payload as AgentEventPayload, state, set);
    } else if (evt.event === "chat") {
      handleChatEvent(evt.payload as Record<string, unknown>, state, set);
    } else if (evt.event === "health") {
      set({ snapshot: { ...state.snapshot!, health: evt.payload } });
    } else if (evt.event === "exec.approval.requested") {
      pushEvent(set, {
        type: "approval",
        summary: "Execution approval requested",
        detail: JSON.stringify(evt.payload, null, 2),
      });
    } else if (evt.event === "tick") {
      // Silent — server keep-alive ping, no action needed
    } else {
      // Unknown event type — log it as a system event for visibility
      pushEvent(set, {
        type: "system",
        summary: `${evt.event}`,
        detail: evt.payload ? JSON.stringify(evt.payload, null, 2) : undefined,
      });
    }
  },

  /**
   * selectAgent — Sets or clears the selected agent.
   * When an agent is selected, the AgentPanel component shows its details.
   * Pass null to deselect.
   */
  selectAgent: (selectedAgentId) => set({ selectedAgentId }),

  /**
   * clearAll — Resets all agent and event state.
   * Useful when disconnecting or for a manual reset.
   * Does NOT reset connection state or server info.
   */
  clearAll: () =>
    set({
      agents: new Map(),
      edges: [],
      events: [],
      selectedAgentId: null,
    }),
}));

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * pushEvent — Adds a new event to the activity feed.
 *
 * Creates a DashboardEvent with an auto-generated ID and current timestamp,
 * prepends it to the events array (newest first), and trims to MAX_EVENTS.
 *
 * @param set   - Zustand's set function for state updates
 * @param event - Event data (without id and timestamp, which are auto-generated)
 */
function pushEvent(
  set: (fn: (s: AgentStoreState) => Partial<AgentStoreState>) => void,
  event: Omit<DashboardEvent, "id" | "timestamp">
) {
  set((s) => {
    const newEvent: DashboardEvent = {
      id: nextEventId(),
      timestamp: Date.now(),
      ...event,
    };
    // Prepend new event and cap the array at MAX_EVENTS
    const events = [newEvent, ...s.events].slice(0, MAX_EVENTS);
    return { events };
  });
}

/**
 * upsertAgent — Creates or updates an agent node in the graph.
 *
 * If the agent already exists, merges the update into the existing node.
 * If it's new, creates a node with sensible defaults (status: "idle").
 *
 * After every upsert, rebuilds the edges array from parent relationships.
 * This ensures the graph always reflects the current agent hierarchy.
 * An edge is marked "active" if the child agent is currently thinking or executing.
 *
 * @param set    - Zustand's set function for state updates
 * @param id     - Agent node ID (derived from sessionKey)
 * @param update - Partial agent data to merge/create
 */
function upsertAgent(
  set: (fn: (s: AgentStoreState) => Partial<AgentStoreState>) => void,
  id: string,
  update: Partial<AgentNode>
) {
  set((s) => {
    const agents = new Map(s.agents);
    const existing = agents.get(id);
    if (existing) {
      // Merge update into existing agent node
      agents.set(id, { ...existing, ...update });
    } else {
      // Create new agent node with defaults
      agents.set(id, {
        id,
        label: update.label ?? id,
        status: "idle",
        ...update,
      });
    }

    // Rebuild edges from parent relationships after every agent change.
    // This is simple and correct — with a small number of agents (<100),
    // iterating the full map on each update is negligible.
    const edges: AgentEdge[] = [];
    for (const agent of agents.values()) {
      if (agent.parentId && agents.has(agent.parentId)) {
        edges.push({
          source: agent.parentId,
          target: agent.id,
          active: agent.status === "thinking" || agent.status === "executing",
        });
      }
    }

    return { agents, edges };
  });
}

// =============================================================================
// Event Handlers
// =============================================================================

/**
 * handleAgentEvent — Processes an "agent" event from the gateway.
 *
 * This is the most complex handler. It first resolves the agent's identity
 * using a three-tier strategy:
 *
 * 1. If the event has a `sessionKey` → derive agent ID from it (preferred)
 *    and register the runId → agentId mapping for future lookups
 *
 * 2. If no sessionKey but the `runId` was previously mapped → reuse the
 *    existing agent (avoids creating duplicate nodes)
 *
 * 3. If neither → skip graph node creation entirely, just log to feed.
 *    This prevents phantom nodes with UUID labels.
 *
 * After identity resolution, routes by stream type:
 *
 * - "lifecycle": Handles agent start (creates/updates node as "thinking"),
 *   end (marks "completed"), and error (marks "error" with message)
 *
 * - "assistant": Updates the agent's currentText with streaming AI output.
 *   Does NOT push to activity feed (too many deltas would flood it).
 *   Visible in the AgentPanel when the agent is selected.
 *
 * - "tool": Tracks tool invocations. On start, sets status to "executing"
 *   and records the tool name. On result/error, reverts to "thinking".
 *   Each tool start pushes an event to the activity feed.
 *
 * - "error": Agent-level errors — logged to activity feed.
 *
 * @param payload - The agent event payload from the gateway
 * @param state   - Current store state (for looking up existing agents)
 * @param set     - Zustand's set function for state updates
 */
function handleAgentEvent(
  payload: AgentEventPayload,
  state: AgentStoreState,
  set: (fn: (s: AgentStoreState) => Partial<AgentStoreState>) => void
) {
  // Guard: skip events without a run ID (shouldn't happen, but be safe)
  if (!payload || !payload.runId) return;

  // --- Agent Identity Resolution (three-tier strategy) ---
  let agentId: string;
  let parentId: string | undefined;
  let label: string;

  if (payload.sessionKey) {
    // Tier 1: Has a proper session key — derive agent identity from it
    agentId = deriveAgentId(payload.sessionKey);
    parentId = deriveParentId(payload.sessionKey);
    label = labelFromSessionKey(payload.sessionKey);
    // Register this runId so future events without sessionKey find this agent
    runIdToAgentId.set(payload.runId, agentId);
  } else if (runIdToAgentId.has(payload.runId)) {
    // Tier 2: No sessionKey but we've seen this runId before — reuse existing agent
    agentId = runIdToAgentId.get(payload.runId)!;
    const existing = state.agents.get(agentId);
    parentId = existing?.parentId;
    label = existing?.label ?? agentId;
  } else {
    // Tier 3: Unknown runId with no sessionKey — skip creating a phantom node.
    // Just log the event to the activity feed without a graph node.
    pushEvent(set, {
      type: "system",
      summary: `Agent event (${payload.stream ?? "unknown"})`,
      detail: `runId: ${payload.runId}`,
      runId: payload.runId,
    });
    return;
  }

  // --- Route by Event Stream Type ---

  if (payload.stream === "lifecycle") {
    // Lifecycle events: agent start, end, error, abort
    const phase = payload.data?.phase as string;

    if (phase === "start") {
      // Agent started — create/update node with "thinking" status
      upsertAgent(set, agentId, {
        runId: payload.runId,
        sessionKey: payload.sessionKey,
        label,
        status: "thinking",
        parentId,
        startedAt: (payload.data?.startedAt as number) ?? payload.ts,
        endedAt: undefined,      // Clear any previous end time
        error: undefined,        // Clear any previous error
        currentText: undefined,  // Reset thinking text
        currentTool: undefined,  // Reset tool indicator
      });
      pushEvent(set, {
        type: "lifecycle",
        agentId,
        agentLabel: label,
        summary: `Agent started`,
        runId: payload.runId,
      });

    } else if (phase === "end") {
      // Agent completed — mark as "completed" with end timestamp
      upsertAgent(set, agentId, {
        status: "completed",
        endedAt: (payload.data?.endedAt as number) ?? payload.ts,
      });
      pushEvent(set, {
        type: "lifecycle",
        agentId,
        agentLabel: label,
        summary: payload.data?.aborted ? "Agent aborted" : "Agent completed",
        runId: payload.runId,
      });

    } else if (phase === "error") {
      // Agent errored — mark as "error" with the error message
      const error = (payload.data?.error as string) ?? "Unknown error";
      upsertAgent(set, agentId, {
        status: "error",
        endedAt: (payload.data?.endedAt as number) ?? payload.ts,
        error,
      });
      pushEvent(set, {
        type: "error",
        agentId,
        agentLabel: label,
        summary: `Agent error: ${error.slice(0, 100)}`,
        runId: payload.runId,
      });
    }

  } else if (payload.stream === "assistant") {
    // Assistant stream: AI model thinking/output text deltas.
    // Updates the agent's currentText for display in the AgentPanel.
    // NOT pushed to activity feed — too many small deltas would flood it.
    const text = payload.data?.text as string | undefined;
    upsertAgent(set, agentId, {
      status: "thinking",
      currentText: text,
      currentTool: undefined,  // Clear tool if we're back to thinking
    });

  } else if (payload.stream === "tool") {
    // Tool stream: tool invocation lifecycle (start → progress → result/error).
    const tool = payload.data?.tool as string | undefined;
    const phase = payload.data?.phase as string | undefined;

    if (tool || phase === "start") {
      // Tool started — mark agent as "executing" and show tool name
      upsertAgent(set, agentId, {
        status: "executing",
        currentTool: tool ?? "unknown",
      });
      pushEvent(set, {
        type: "tool",
        agentId,
        agentLabel: label,
        summary: `Tool: ${tool ?? "unknown"}`,
        runId: payload.runId,
      });
    }

    if (phase === "result" || phase === "error") {
      // Tool finished — revert agent to "thinking" status
      upsertAgent(set, agentId, {
        status: "thinking",
        currentTool: undefined,
      });
    }

  } else if (payload.stream === "error") {
    // Error stream: agent-level errors not tied to lifecycle/tool phases
    const reason = payload.data?.reason as string | undefined;
    pushEvent(set, {
      type: "error",
      agentId,
      agentLabel: label,
      summary: `Error: ${reason ?? "unknown"}`,
      runId: payload.runId,
    });
  }
}

/**
 * handleChatEvent — Processes a "chat" event from the gateway.
 *
 * Chat events track the lifecycle of a chat response (streaming text
 * from the AI). We only log "final" (complete) and "error" states
 * to the activity feed. Delta events are ignored to avoid flooding.
 *
 * @param payload - The chat event payload (loosely typed as Record)
 * @param _state  - Current store state (unused but available)
 * @param set     - Zustand's set function for state updates
 */
function handleChatEvent(
  payload: Record<string, unknown>,
  _state: AgentStoreState,
  set: (fn: (s: AgentStoreState) => Partial<AgentStoreState>) => void
) {
  const chatState = payload.state as string | undefined;
  const sessionKey = payload.sessionKey as string | undefined;

  if (chatState === "final" && sessionKey) {
    // Chat response completed — log to activity feed
    const agentId = deriveAgentId(sessionKey);
    const label = labelFromSessionKey(sessionKey);
    pushEvent(set, {
      type: "chat",
      agentId,
      agentLabel: label,
      summary: "Chat response completed",
      runId: payload.runId as string,
    });
  } else if (chatState === "error") {
    // Chat generation failed — log error to activity feed
    const errorMsg = payload.errorMessage as string | undefined;
    pushEvent(set, {
      type: "error",
      summary: `Chat error: ${errorMsg ?? "unknown"}`,
      runId: payload.runId as string,
    });
  }
}
