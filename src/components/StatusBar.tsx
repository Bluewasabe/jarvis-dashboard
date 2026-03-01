/**
 * StatusBar.tsx — Top navigation bar showing system status at a glance.
 *
 * Displays five key pieces of information from left to right:
 *
 *   [ J.A.R.V.I.S. ] | [ Connected ] | [ Agents: 3 (2 active) ] | [ v1.2.3 ] |  [ Uptime: 2h 15m ]
 *
 * The connection indicator uses a PulseRing with color-coded states:
 * - Green (#00ff88):  Connected and receiving events
 * - Yellow (#fbbf24): Connecting or authenticating
 * - Red (#ff3366):    Disconnected
 *
 * All data is pulled from the Zustand store via selector hooks.
 * The component re-renders only when its specific slices change.
 */

import { useAgentStore } from "../stores/agentStore";
import { PulseRing } from "./ui/PulseRing";
import type { CSSProperties } from "react";

/** Main bar container — fixed height, horizontal flex, monospace font */
const barStyle: CSSProperties = {
  height: "var(--statusbar-height)",  // 48px (from CSS variables)
  background: "var(--bg-secondary)",  // Slightly lighter than main background
  borderBottom: "var(--border-glow)", // Subtle cyan border
  display: "flex",
  alignItems: "center",
  padding: "0 20px",
  gap: 24,                            // Spacing between status items
  fontFamily: "var(--font-mono)",     // JetBrains Mono for the HUD feel
  fontSize: 13,
  userSelect: "none",                 // Prevent text selection on status bar
};

/** "J.A.R.V.I.S." title — cyan with text glow effect */
const titleStyle: CSSProperties = {
  fontSize: 16,
  fontWeight: 600,
  letterSpacing: 2,
  color: "var(--accent-cyan)",                     // Bright cyan (#00d4ff)
  textShadow: "0 0 10px rgba(0, 212, 255, 0.5)",  // Cyan glow behind text
  fontFamily: "var(--font-ui)",                    // Inter font for the title
};

/** Vertical divider between status items */
const separatorStyle: CSSProperties = {
  width: 1,
  height: 24,
  background: "rgba(0, 212, 255, 0.15)",  // Faint cyan line
};

/** Dimmed text style for secondary info (version, uptime) */
const dimStyle: CSSProperties = {
  color: "var(--text-dim)",  // Muted gray (#5a6a7a)
  fontSize: 11,
};

/**
 * stateColors — Maps connection states to indicator colors.
 * Used for both the PulseRing dot and the state text.
 */
const stateColors: Record<string, string> = {
  connected: "#00ff88",       // Green — fully connected
  connecting: "#fbbf24",      // Yellow — WebSocket opening
  authenticating: "#fbbf24",  // Yellow — handshake in progress
  disconnected: "#ff3366",    // Red — no connection
};

/**
 * StatusBar — Renders the top HUD bar with system status indicators.
 *
 * Subscribes to four Zustand store slices:
 * - connectionState: Current WebSocket phase (drives indicator color)
 * - agents: Map of all agents (for count display)
 * - serverVersion: Server version string (from hello-ok)
 * - uptimeMs: Server uptime (from hello-ok snapshot)
 */
export function StatusBar() {
  // Pull individual state slices (only re-renders when these specific values change)
  const connectionState = useAgentStore((s) => s.connectionState);
  const agents = useAgentStore((s) => s.agents);
  const serverVersion = useAgentStore((s) => s.serverVersion);
  const uptimeMs = useAgentStore((s) => s.uptimeMs);

  // Count agents currently doing work (thinking or executing tools)
  const activeCount = [...agents.values()].filter(
    (a) => a.status === "thinking" || a.status === "executing"
  ).length;

  // Look up the color for the current connection state
  const color = stateColors[connectionState] ?? "#ff3366";

  // Format uptime as "Xh Ym" (or "--" if not yet received from server)
  const uptimeStr = uptimeMs > 0
    ? `${Math.floor(uptimeMs / 3600000)}h ${Math.floor((uptimeMs % 3600000) / 60000)}m`
    : "--";

  return (
    <div style={barStyle}>
      {/* Dashboard title with cyan glow */}
      <span style={titleStyle}>J.A.R.V.I.S.</span>

      <span style={separatorStyle} />

      {/* Connection status: animated pulse ring + state text */}
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <PulseRing size={8} color={color} active={connectionState === "connected"} />
        <span style={{ color, textTransform: "capitalize" }}>{connectionState}</span>
      </span>

      <span style={separatorStyle} />

      {/* Agent count with active indicator */}
      <span>
        Agents: <span style={{ color: "var(--accent-cyan)" }}>{agents.size}</span>
        {activeCount > 0 && (
          <span style={{ color: "var(--accent-green)", marginLeft: 8 }}>
            ({activeCount} active)
          </span>
        )}
      </span>

      {/* Server version (only shown after successful connection) */}
      {serverVersion && (
        <>
          <span style={separatorStyle} />
          <span style={dimStyle}>v{serverVersion}</span>
        </>
      )}

      {/* Spacer pushes uptime to the right edge */}
      <span style={{ flex: 1 }} />

      {/* Server uptime */}
      <span style={dimStyle}>Uptime: {uptimeStr}</span>
    </div>
  );
}
