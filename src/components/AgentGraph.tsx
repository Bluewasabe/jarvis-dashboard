/**
 * AgentGraph.tsx — Force-directed graph visualization of the agent hierarchy.
 *
 * This is the centerpiece of the JARVIS dashboard. It renders agents as
 * glowing nodes connected by lines showing parent-child relationships.
 * Uses the `react-force-graph-2d` library (powered by D3-force) for
 * physics-based layout with custom Canvas rendering for the JARVIS aesthetic.
 *
 * ## Visual Design
 *
 * - Each agent is a circle with color based on its status:
 *   - Cyan (#00d4ff):     Thinking (AI generating output)
 *   - Blue (#1a5fff):     Executing (running a tool)
 *   - Yellow (#fbbf24):   Waiting (needs approval)
 *   - Red (#ff3366):      Error
 *   - Green (#00ff88):    Completed
 *   - Dark gray (#2a3a4a): Idle
 *
 * - Active agents have a glow effect (Canvas shadowBlur)
 * - Selected agent has an outer cyan ring
 * - Main agents are larger (radius 10) than sub-agents (radius 7)
 * - Labels and status text are rendered below each node
 *
 * ## Links Between Agents
 *
 * - Parent-child connections are drawn as lines
 * - Active links (child is thinking/executing) are brighter and thicker
 * - Active links have an animated particle that travels along the line
 *
 * ## Empty State
 *
 * When no agents are present, shows a pulsing circle with
 * "Awaiting agents..." text as a placeholder.
 *
 * ## Interactions
 *
 * - Click a node: Selects the agent (opens AgentPanel)
 * - Mouse wheel: Zoom in/out
 * - Click + drag: Pan the graph
 * - Auto-fits the view when agents appear/disappear
 */

import { useCallback, useRef, useEffect } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import { useAgentStore } from "../stores/agentStore";
import type { AgentStatus } from "../api/types";

// =============================================================================
// Graph Data Types
// =============================================================================

/** GraphNode — A node in the force graph with agent-specific properties */
type GraphNode = {
  id: string;             // Agent ID (matches AgentNode.id)
  label: string;          // Display name (e.g. "main", "search")
  status: AgentStatus;    // Agent status (drives color and glow)
  val: number;            // Node size: 2 for main agents, 1 for sub-agents
};

/** GraphLink — A link representing a parent-child agent relationship */
type GraphLink = {
  source: string;   // Parent agent ID
  target: string;   // Child agent ID
  active: boolean;  // True if child is active (triggers animated particle)
};

// =============================================================================
// Visual Constants
// =============================================================================

/** statusColors — Maps each agent status to its display color */
const statusColors: Record<AgentStatus, string> = {
  idle: "#2a3a4a",       // Dark gray — dormant agent
  thinking: "#00d4ff",   // Cyan — AI model is generating output
  executing: "#1a5fff",  // Blue — tool is running
  waiting: "#fbbf24",    // Yellow — waiting for user approval
  error: "#ff3366",      // Red — agent encountered an error
  completed: "#00ff88",  // Green — agent finished successfully
};

/** statusGlow — Canvas shadowBlur radius for each status (0 = no glow) */
const statusGlow: Record<AgentStatus, number> = {
  idle: 0,
  thinking: 20,     // Strongest glow — actively thinking
  executing: 15,
  waiting: 10,
  error: 12,
  completed: 8,     // Subtle glow
};

// =============================================================================
// Component
// =============================================================================

/**
 * AgentGraph — Renders the force-directed agent visualization.
 *
 * Subscribes to agents, edges, selectAgent, and selectedAgentId from the store.
 * Transforms store data into react-force-graph-2d's expected format and
 * provides custom Canvas renderers for nodes and links.
 */
export function AgentGraph() {
  // --- Store subscriptions ---
  const agents = useAgentStore((s) => s.agents);
  const edges = useAgentStore((s) => s.edges);
  const selectAgent = useAgentStore((s) => s.selectAgent);
  const selectedAgentId = useAgentStore((s) => s.selectedAgentId);

  // --- Refs ---
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);

  // --- Transform store data into graph format ---
  const nodes: GraphNode[] = [...agents.values()].map((a) => ({
    id: a.id,
    label: a.label,
    status: a.status,
    val: a.parentId ? 1 : 2,  // Main agents are bigger (val 2)
  }));

  const links: GraphLink[] = edges.map((e) => ({
    source: e.source,
    target: e.target,
    active: e.active,
  }));

  const graphData = { nodes, links };

  // --- Auto-fit camera when node count changes ---
  useEffect(() => {
    if (fgRef.current && nodes.length > 0) {
      setTimeout(() => {
        fgRef.current?.zoomToFit(400, 60);  // 400ms animation, 60px padding
      }, 500);
    }
  }, [nodes.length]);

  /**
   * nodeCanvasObject — Custom Canvas renderer for each graph node.
   *
   * Draws (in order): glow → selection ring → filled circle → stroke → label → status text.
   * The react-force-graph library calls this for each node on every animation frame.
   */
  const nodeCanvasObject = useCallback(
    (node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      // D3-force mutates node objects with x,y positions during simulation
      const x = (node as unknown as { x: number }).x;
      const y = (node as unknown as { y: number }).y;
      const radius = node.val === 2 ? 10 : 7;  // Main = 10px, sub-agent = 7px
      const color = statusColors[node.status];
      const glow = statusGlow[node.status];
      const isSelected = selectedAgentId === node.id;

      // Glow effect via Canvas shadow
      if (glow > 0) {
        ctx.shadowColor = color;
        ctx.shadowBlur = glow;
      }

      // Selection ring — outer cyan circle when this node is selected
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 4, 0, 2 * Math.PI);
        ctx.strokeStyle = "#00d4ff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Main node circle — filled with status color, stroked with border
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = node.status === "idle" ? "#1a2a3a" : color;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Reset shadow so it doesn't bleed into text
      ctx.shadowBlur = 0;

      // Agent label below the circle
      const fontSize = Math.max(10 / globalScale, 3);
      ctx.font = `500 ${fontSize}px 'JetBrains Mono', monospace`;
      ctx.fillStyle = "var(--text-primary)";
      ctx.fillStyle = "#e0e8f0";  // Direct hex — Canvas doesn't support CSS vars
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(node.label, x, y + radius + 4 / globalScale);

      // Status text below label (only for active/error agents)
      if (node.status !== "idle" && node.status !== "completed") {
        const statusFontSize = Math.max(8 / globalScale, 2.5);
        ctx.font = `400 ${statusFontSize}px 'JetBrains Mono', monospace`;
        ctx.fillStyle = color;
        ctx.fillText(node.status.toUpperCase(), x, y + radius + (4 + fontSize + 2) / globalScale);
      }
    },
    [selectedAgentId]
  );

  /**
   * linkCanvasObject — Custom Canvas renderer for each graph link.
   *
   * Draws a line between connected agents. Active links are brighter with
   * an animated particle that travels parent → child every 2 seconds.
   */
  const linkCanvasObject = useCallback(
    (link: GraphLink, ctx: CanvasRenderingContext2D) => {
      // D3-force replaces source/target strings with position objects
      const source = link.source as unknown as { x: number; y: number };
      const target = link.target as unknown as { x: number; y: number };
      if (!source || !target) return;

      // Connection line
      ctx.beginPath();
      ctx.moveTo(source.x, source.y);
      ctx.lineTo(target.x, target.y);
      ctx.strokeStyle = link.active
        ? "rgba(0, 212, 255, 0.6)"   // Bright for active
        : "rgba(0, 212, 255, 0.15)"; // Faint for inactive
      ctx.lineWidth = link.active ? 1.5 : 0.8;
      ctx.stroke();

      // Animated particle on active links — a small dot traveling along the line
      if (link.active) {
        const t = (Date.now() % 2000) / 2000;  // 0→1 every 2 seconds
        const px = source.x + (target.x - source.x) * t;
        const py = source.y + (target.y - source.y) * t;
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, 2 * Math.PI);
        ctx.fillStyle = "#00d4ff";
        ctx.shadowColor = "#00d4ff";
        ctx.shadowBlur = 6;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    },
    []
  );

  // ==========================================================================
  // Render
  // ==========================================================================

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", background: "transparent" }}
    >
      {nodes.length === 0 ? (
        /* Empty state — pulsing circle placeholder */
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: "100%",
            color: "var(--text-dim)",
            fontFamily: "var(--font-mono)",
            fontSize: 14,
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: "50%",
              border: "2px solid rgba(0, 212, 255, 0.2)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              animation: "glow-pulse 3s ease-in-out infinite",
            }}
          >
            <div
              style={{
                width: 20,
                height: 20,
                borderRadius: "50%",
                background: "rgba(0, 212, 255, 0.15)",
                boxShadow: "0 0 15px rgba(0, 212, 255, 0.2)",
              }}
            />
          </div>
          <span>Awaiting agents...</span>
        </div>
      ) : (
        /* Force graph — renders when agents exist */
        <ForceGraph2D
          ref={fgRef as React.MutableRefObject<ForceGraphMethods | undefined>}
          graphData={graphData}
          nodeCanvasObject={nodeCanvasObject as unknown as (node: object, ctx: CanvasRenderingContext2D, globalScale: number) => void}
          linkCanvasObject={linkCanvasObject as unknown as (link: object, ctx: CanvasRenderingContext2D, globalScale: number) => void}
          nodeRelSize={6}
          linkDirectionalParticles={0}
          backgroundColor="transparent"
          onNodeClick={(node) => selectAgent((node as GraphNode).id)}
          cooldownTicks={100}
          d3VelocityDecay={0.3}
        />
      )}
    </div>
  );
}
