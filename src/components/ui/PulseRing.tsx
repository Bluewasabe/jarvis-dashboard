/**
 * PulseRing.tsx — Animated status indicator dot with expanding ring effect.
 *
 * A small colored dot that emits a pulsing ring animation when active.
 * Used in the dashboard as a visual heartbeat indicator for:
 * - Connection status in the StatusBar
 * - Agent status in the AgentPanel header
 * - Tool execution indicator in the AgentPanel tools section
 *
 * ## Visual Behavior
 *
 * - A solid colored circle with a matching-color glow (box-shadow)
 * - When active: an outer ring scales up/down (1x → 1.15x) with fading
 *   opacity, creating a "breathing" / radar-pulse effect
 * - When inactive: the ring is hidden (opacity 0, no animation)
 *
 * ## Props
 *
 * - size:   Dot diameter in pixels (default: 10)
 * - color:  Dot and ring color (default: cyan "#00d4ff")
 * - active: Whether to animate the pulse ring (default: true)
 */

import type { CSSProperties } from "react";

type PulseRingProps = {
  size?: number;    // Dot diameter in pixels
  color?: string;   // Color for dot, glow, and ring
  active?: boolean; // Animate the pulse ring when true
};

/**
 * PulseRing — Renders a colored dot with an optional pulsing ring animation.
 *
 * Structure:
 *   <span> (outer wrapper — inline-flex for alignment)
 *     <span> (dot — colored circle with glow shadow)
 *       <span> (ring — absolute-positioned, animated border circle)
 *     </span>
 *   </span>
 *
 * The ring animation ("pulse-ring") is defined in index.css:
 *   0%:   scale(1), opacity 0.8
 *   50%:  scale(1.15), opacity 0.4
 *   100%: scale(1), opacity 0.8
 */
export function PulseRing({ size = 10, color = "#00d4ff", active = true }: PulseRingProps) {
  /** Inner dot — solid colored circle with matching glow */
  const dotStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: "50%",
    backgroundColor: color,
    display: "inline-block",
    position: "relative",                   // Anchor for the absolute ring
    boxShadow: `0 0 ${size}px ${color}`,    // Glow effect matching dot size
  };

  /** Outer ring — positioned around the dot, animated when active */
  const ringStyle: CSSProperties = {
    position: "absolute",
    inset: -3,                                   // Extends 3px beyond the dot
    borderRadius: "50%",
    border: `1px solid ${color}`,                // Thin colored border
    animation: active ? "pulse-ring 2s ease-in-out infinite" : "none",
    opacity: active ? 1 : 0,                     // Hidden when inactive
  };

  return (
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <span style={dotStyle}>
        <span style={ringStyle} />
      </span>
    </span>
  );
}
