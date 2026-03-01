/**
 * Layout.tsx — Main HUD layout shell for the JARVIS dashboard.
 *
 * Defines the overall screen structure using CSS Flexbox:
 *
 *   ┌─────────────────────────────────────────────────┐
 *   │                  StatusBar                       │  ← Fixed height (48px)
 *   ├──────────────────────────────┬──────────────────┤
 *   │                              │                  │
 *   │       Agent Graph            │  Activity Feed   │  ← Fills remaining height
 *   │   (force-directed viz)       │  (event log)     │
 *   │                              │                  │
 *   ├──────────────────────────────┴──────────────────┤
 *   │                 Agent Panel                      │  ← Slides up when agent selected
 *   └─────────────────────────────────────────────────┘
 *
 * The layout uses the "scanline" CSS class on the outer shell, which adds
 * a subtle horizontal line overlay effect (defined in index.css) for the
 * JARVIS holographic aesthetic.
 *
 * All slot contents are passed as props — this component handles only
 * structure and sizing, not any business logic.
 */

import type { CSSProperties, ReactNode } from "react";

/**
 * LayoutProps — The four content slots for the dashboard layout.
 *
 * Each prop accepts a React node that fills its designated area:
 * - statusBar: Top bar with connection status, agent count, server info
 * - graph:     Center area with the force-directed agent graph
 * - feed:      Right sidebar with the scrolling activity feed
 * - panel:     Bottom area with the selected agent's detail panel
 */
type LayoutProps = {
  statusBar: ReactNode;  // Top status bar component
  graph: ReactNode;      // Center graph visualization
  feed: ReactNode;       // Right-side activity feed
  panel: ReactNode;      // Bottom detail panel (hidden when no agent selected)
};

/** Outer shell — fills the viewport, dark background, no overflow */
const shellStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100vh",           // Full viewport height
  width: "100vw",            // Full viewport width
  overflow: "hidden",        // Prevent scrollbars on the shell itself
  background: "var(--bg-primary)",  // Dark navy (#0a0e17)
};

/** Main content area — horizontal flex container for graph + feed */
const mainStyle: CSSProperties = {
  display: "flex",
  flex: 1,                   // Takes all remaining vertical space
  overflow: "hidden",
};

/** Graph area — fills available width, bordered on the right */
const graphAreaStyle: CSSProperties = {
  flex: 1,                   // Expands to fill space not used by feed
  position: "relative",      // For absolute-positioned overlays
  overflow: "hidden",
  borderRight: "1px solid rgba(0, 212, 255, 0.1)",  // Subtle cyan divider
};

/** Feed area — fixed width sidebar on the right */
const feedAreaStyle: CSSProperties = {
  width: "var(--feed-width)",  // 320px (defined in CSS variables)
  borderLeft: "1px solid rgba(0, 212, 255, 0.1)",  // Subtle cyan divider
  overflow: "hidden",
};

/**
 * Layout — Renders the four-zone dashboard layout.
 *
 * The "scanline" className adds a CSS pseudo-element overlay that creates
 * subtle horizontal lines across the entire dashboard, giving it the
 * JARVIS holographic scan-line effect. The overlay has pointer-events: none
 * so it doesn't interfere with clicking.
 */
export function Layout({ statusBar, graph, feed, panel }: LayoutProps) {
  return (
    <div style={shellStyle} className="scanline">
      {statusBar}
      <div style={mainStyle}>
        <div style={graphAreaStyle}>{graph}</div>
        <div style={feedAreaStyle}>{feed}</div>
      </div>
      {panel}
    </div>
  );
}
