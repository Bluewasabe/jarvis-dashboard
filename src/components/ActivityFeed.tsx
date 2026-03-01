/**
 * ActivityFeed.tsx — Real-time scrolling event log in the right sidebar.
 *
 * Displays a chronological feed of all dashboard events (newest first),
 * each rendered as a color-coded GlowCard. Events are pushed into the
 * Zustand store by agentStore.ts as they arrive from the gateway.
 *
 * ## Event Types and Colors
 *
 * | Type       | Color    | What it represents                          |
 * |------------|----------|---------------------------------------------|
 * | lifecycle  | Cyan     | Agent started, completed, aborted           |
 * | assistant  | Purple   | AI model output (not currently pushed)       |
 * | tool       | Blue     | Tool invocation started                     |
 * | chat       | Green    | Chat response completed                     |
 * | error      | Red      | Agent error, chat error, tool error          |
 * | approval   | Yellow   | Tool execution approval requested            |
 * | system     | Gray     | Unrecognized events, orphan agent events     |
 *
 * ## Event Card Layout
 *
 *   [ LIFECYCLE ]                    [ 14:32:07 ]
 *   main  Agent started
 *
 * The feed auto-scrolls as new events arrive (newest at the top).
 * Capped at 500 events by the store's MAX_EVENTS constant.
 */

import { useAgentStore } from "../stores/agentStore";
import { GlowCard } from "./ui/GlowCard";
import type { CSSProperties } from "react";
import type { DashboardEvent } from "../api/types";

// =============================================================================
// Styles
// =============================================================================

/** Outer container — fills the sidebar, vertical flex */
const containerStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  overflow: "hidden",
};

/** Header — "ACTIVITY FEED" label with subtle bottom border */
const headerStyle: CSSProperties = {
  padding: "12px 16px",
  fontSize: 12,
  fontFamily: "var(--font-mono)",
  color: "var(--text-dim)",
  letterSpacing: 1,
  textTransform: "uppercase",
  borderBottom: "1px solid rgba(0, 212, 255, 0.1)",
};

/** Scrollable event list */
const listStyle: CSSProperties = {
  flex: 1,
  overflowY: "auto",   // Vertical scroll when events overflow
  padding: "8px",
};

/** Individual event card — fade-in animation on arrival */
const eventItemStyle: CSSProperties = {
  padding: "8px 12px",
  marginBottom: 4,
  animation: "fade-in 0.3s ease-out",  // Defined in index.css
};

/**
 * typeColors — Maps event types to their display color.
 * Used for the type badge text and the GlowCard accent border.
 */
const typeColors: Record<string, string> = {
  lifecycle: "#00d4ff",   // Cyan
  assistant: "#a855f7",   // Purple
  tool: "#1a5fff",        // Blue
  chat: "#00ff88",        // Green
  error: "#ff3366",       // Red
  approval: "#fbbf24",    // Yellow
  system: "#5a6a7a",      // Gray
};

// =============================================================================
// Helpers
// =============================================================================

/**
 * formatTime — Converts a Unix timestamp (ms) to "HH:MM:SS" display format.
 * Uses 24-hour time via toLocaleTimeString with en-US locale.
 */
function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

// =============================================================================
// Sub-Components
// =============================================================================

/**
 * EventItem — Renders a single event card in the activity feed.
 *
 * Each card has two rows:
 * 1. Type badge (left) + timestamp (right)
 * 2. Agent label (cyan, optional) + summary text
 *
 * The GlowCard's `accent` prop tints the card's border glow to match
 * the event type color, creating a subtle color-coded visual indicator.
 */
function EventItem({ event }: { event: DashboardEvent }) {
  const color = typeColors[event.type] ?? "var(--text-dim)";

  return (
    <GlowCard style={eventItemStyle} accent={color}>
      {/* Row 1: type badge + timestamp */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
        <span
          style={{
            fontSize: 9,
            fontFamily: "var(--font-mono)",
            color,
            textTransform: "uppercase",
            letterSpacing: 1,
            fontWeight: 600,
          }}
        >
          {event.type}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-dim)" }}>
          {formatTime(event.timestamp)}
        </span>
      </div>

      {/* Row 2: agent label (if present) + event summary */}
      {event.agentLabel && (
        <span style={{ fontSize: 11, color: "var(--accent-cyan)", fontFamily: "var(--font-mono)" }}>
          {event.agentLabel}{" "}
        </span>
      )}
      <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{event.summary}</span>
    </GlowCard>
  );
}

// =============================================================================
// Main Component
// =============================================================================

/**
 * ActivityFeed — Renders the scrollable event feed sidebar.
 *
 * Subscribes to the events array from the Zustand store.
 * Shows a centered "Waiting for events..." placeholder when empty.
 */
export function ActivityFeed() {
  const events = useAgentStore((s) => s.events);

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>Activity Feed</div>
      <div style={listStyle}>
        {/* Empty state */}
        {events.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--text-dim)", padding: 40, fontSize: 13 }}>
            Waiting for events...
          </div>
        )}

        {/* Event list (newest first) */}
        {events.map((evt) => (
          <EventItem key={evt.id} event={evt} />
        ))}
      </div>
    </div>
  );
}
