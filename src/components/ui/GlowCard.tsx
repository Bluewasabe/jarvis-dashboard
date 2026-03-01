/**
 * GlowCard.tsx — Reusable sci-fi card component with glowing border effect.
 *
 * A translucent card with a subtle glow around its edges. The glow color
 * can be customized via the `accent` prop, and the intensity increases
 * when `active` is true. Used throughout the dashboard for:
 * - Activity Feed event cards (accent matches event type color)
 * - Agent Panel detail sections
 *
 * ## Visual Behavior
 *
 * - Default state: Faint outer + inner glow (8px spread, 10% opacity)
 * - Active state: Stronger outer + inner glow (20px spread, 25% opacity)
 *   with a brighter border
 * - Background uses backdrop-filter blur for glassmorphism effect
 * - Smooth 200ms transition between states
 */

import { type CSSProperties, type ReactNode } from "react";

/**
 * GlowCardProps — Configuration for the GlowCard component.
 *
 * @param children  - Card content (React nodes)
 * @param className - Optional CSS class name
 * @param style     - Additional inline styles (merged with base + glow styles)
 * @param accent    - Glow color (default: cyan "rgba(0, 212, 255)")
 * @param onClick   - Click handler (adds pointer cursor when present)
 * @param active    - When true, intensifies the glow effect
 */
type GlowCardProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  accent?: string;         // Glow color override
  onClick?: () => void;    // Click handler
  active?: boolean;        // Intensified glow when true
};

/** Base card styles — shared across all GlowCard instances */
const baseStyle: CSSProperties = {
  background: "var(--bg-card)",       // Translucent dark blue (rgba(10, 20, 40, 0.85))
  border: "var(--border-glow)",       // 1px solid rgba(0, 212, 255, 0.2)
  borderRadius: 4,
  backdropFilter: "blur(10px)",       // Frosted glass effect
  transition: "box-shadow 0.2s, border-color 0.2s",  // Smooth glow transitions
};

/**
 * GlowCard — A translucent card with customizable glow border effect.
 *
 * Merges base styles, glow calculations, and any additional styles
 * passed via props. The glow intensity is controlled by the `active` prop.
 */
export function GlowCard({ children, className, style, accent, onClick, active }: GlowCardProps) {
  // Use the accent color or default to cyan
  const color = accent ?? "rgba(0, 212, 255)";

  // Merge all styles: base → glow → custom overrides
  const merged: CSSProperties = {
    ...baseStyle,
    // Box shadow: outer glow + inner glow (intensity varies by active state)
    boxShadow: active
      ? `0 0 20px ${color} / 0.25, inset 0 0 15px ${color} / 0.06`   // Strong glow
      : `0 0 8px ${color} / 0.1, inset 0 0 8px ${color} / 0.03`,     // Subtle glow
    borderColor: active ? `${color} / 0.4` : undefined,  // Brighter border when active
    cursor: onClick ? "pointer" : undefined,              // Pointer cursor if clickable
    ...style,  // Caller's style overrides take precedence
  };

  return (
    <div className={className} style={merged} onClick={onClick}>
      {children}
    </div>
  );
}
