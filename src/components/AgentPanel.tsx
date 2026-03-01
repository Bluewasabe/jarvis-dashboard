/**
 * AgentPanel.tsx — Slide-up detail panel for the currently selected agent.
 *
 * Appears at the bottom of the screen when a user clicks an agent node
 * in the graph. Shows three columns of information:
 *
 *   ┌──────────────────────┬──────────────────┬──────────────────┐
 *   │      Thinking        │      Tools       │       Info       │
 *   │  (live AI output)    │  (active tool)   │  (run ID, etc.)  │
 *   └──────────────────────┴──────────────────┴──────────────────┘
 *
 * ## Sections
 *
 * 1. **Thinking**: Last 800 characters of the agent's streaming AI output.
 *    Updates in real-time as assistant events arrive from the gateway.
 *
 * 2. **Tools**: Currently executing tool name with animated PulseRing.
 *    Shows "No active tool" when the agent is between tool calls.
 *
 * 3. **Info**: Static metadata — Run ID, Session Key, Parent ID, and
 *    error message if the agent is in error state.
 *
 * ## Visibility
 *
 * Returns null when no agent is selected, hiding the panel entirely.
 * The slide-up entrance is handled by the CSS "slide-up" animation.
 */

import { useAgentStore } from "../stores/agentStore";
import { GlowCard } from "./ui/GlowCard";
import { PulseRing } from "./ui/PulseRing";
import type { CSSProperties } from "react";

// =============================================================================
// Styles
// =============================================================================

/** Panel container — fixed height, slides up via CSS animation */
const panelStyle: CSSProperties = {
  height: "var(--panel-height)",      // 280px (from CSS variables)
  borderTop: "var(--border-glow)",    // Cyan glow border on top edge
  background: "var(--bg-secondary)",  // Dark background
  display: "flex",
  flexDirection: "column",
  animation: "slide-up 0.3s ease-out",  // Entrance animation (from index.css)
  overflow: "hidden",
};

/** Header row — agent name, status indicator, model, duration, close button */
const headerStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "12px 20px",
  borderBottom: "1px solid rgba(0, 212, 255, 0.1)",
};

/** Three-column body layout using CSS Grid */
const bodyStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr 1fr",  // Three equal columns
  gap: 12,
  padding: "12px 20px",
  flex: 1,
  overflow: "hidden",
};

/** Section container — vertical flex for section title + scrollable content */
const sectionStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

/** Section title — small uppercase label (e.g. "THINKING", "TOOLS", "INFO") */
const sectionTitleStyle: CSSProperties = {
  fontSize: 10,
  fontFamily: "var(--font-mono)",
  color: "var(--text-dim)",
  textTransform: "uppercase",
  letterSpacing: 1,
  marginBottom: 8,
};

/** Content area — monospace, scrollable, wraps long lines */
const preStyle: CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  color: "var(--text-secondary)",
  whiteSpace: "pre-wrap",
  overflow: "auto",
  flex: 1,
  lineHeight: 1.5,
};

/** statusColors — Maps agent status to header indicator color */
const statusColors: Record<string, string> = {
  idle: "#5a6a7a",       // Gray
  thinking: "#00d4ff",   // Cyan
  executing: "#1a5fff",  // Blue
  waiting: "#fbbf24",    // Yellow
  error: "#ff3366",      // Red
  completed: "#00ff88",  // Green
};

// =============================================================================
// Component
// =============================================================================

/**
 * AgentPanel — Renders the detail panel for the selected agent.
 *
 * Returns null when no agent is selected (hides the panel).
 * When visible, shows the agent's live thinking stream, active tools,
 * and metadata in a three-column layout.
 */
export function AgentPanel() {
  const selectedAgentId = useAgentStore((s) => s.selectedAgentId);
  const agents = useAgentStore((s) => s.agents);
  const selectAgent = useAgentStore((s) => s.selectAgent);

  // Don't render if no agent is selected
  if (!selectedAgentId) return null;

  const agent = agents.get(selectedAgentId);
  if (!agent) return null;

  // Status color for the header indicator
  const color = statusColors[agent.status] ?? "var(--text-dim)";

  // Calculate run duration: exact for completed, elapsed for active, "--" for not started
  const duration =
    agent.startedAt && agent.endedAt
      ? `${((agent.endedAt - agent.startedAt) / 1000).toFixed(1)}s`
      : agent.startedAt
        ? `${((Date.now() - agent.startedAt) / 1000).toFixed(0)}s...`
        : "--";

  return (
    <div style={panelStyle}>
      {/* --- Header --- */}
      <div style={headerStyle}>
        {/* Animated status dot */}
        <PulseRing size={8} color={color} active={agent.status === "thinking" || agent.status === "executing"} />

        {/* Agent label */}
        <span style={{ fontWeight: 600, fontSize: 14 }}>{agent.label}</span>

        {/* Status text (uppercase, color-coded) */}
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color,
            textTransform: "uppercase",
            letterSpacing: 1,
          }}
        >
          {agent.status}
        </span>

        {/* AI model name (if available) */}
        {agent.model && (
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-dim)" }}>
            {agent.model}
          </span>
        )}

        {/* Spacer */}
        <span style={{ flex: 1 }} />

        {/* Run duration */}
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--text-dim)" }}>
          {duration}
        </span>

        {/* Close button */}
        <button
          onClick={() => selectAgent(null)}
          style={{
            background: "none",
            border: "none",
            color: "var(--text-dim)",
            cursor: "pointer",
            fontSize: 18,
            padding: "0 4px",
            lineHeight: 1,
          }}
        >
          x
        </button>
      </div>

      {/* --- Body: Three-column cards --- */}
      <div style={bodyStyle}>
        {/* Column 1: Thinking — live AI output stream */}
        <GlowCard style={{ ...sectionStyle, padding: 12 }}>
          <span style={sectionTitleStyle}>Thinking</span>
          <div style={preStyle}>
            {agent.currentText
              ? agent.currentText.slice(-800)  // Show last 800 chars
              : agent.status === "completed"
                ? "(completed)"
                : "(waiting for output...)"}
          </div>
        </GlowCard>

        {/* Column 2: Tools — currently active tool */}
        <GlowCard style={{ ...sectionStyle, padding: 12 }}>
          <span style={sectionTitleStyle}>Tools</span>
          <div style={preStyle}>
            {agent.currentTool ? (
              <span>
                <PulseRing size={6} color="#1a5fff" active /> {agent.currentTool}
              </span>
            ) : (
              <span style={{ color: "var(--text-dim)" }}>No active tool</span>
            )}
          </div>
        </GlowCard>

        {/* Column 3: Info — agent metadata */}
        <GlowCard style={{ ...sectionStyle, padding: 12 }}>
          <span style={sectionTitleStyle}>Info</span>
          <div style={preStyle}>
            <div>Run ID: {agent.runId ?? "--"}</div>
            <div>Session: {agent.sessionKey ?? "--"}</div>
            {agent.parentId && <div>Parent: {agent.parentId}</div>}
            {agent.error && (
              <div style={{ color: "var(--accent-red)", marginTop: 8 }}>
                Error: {agent.error}
              </div>
            )}
          </div>
        </GlowCard>
      </div>
    </div>
  );
}
