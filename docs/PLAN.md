# J.A.R.V.I.S. Dashboard — Implementation Plan

> Full implementation plan with multiple approaches for each major decision.

---

## Architecture Decisions

### Decision 1: Rendering Approach
| Option | Verdict |
|--------|---------|
| **A: Canvas 2D (Chosen)** | react-force-graph-2d + React DOM panels |
| B: Full WebGL/Three.js | Visually stunning but impractical for text |
| C: SVG + DOM | Good for small graphs, performance degrades |
| D: Hybrid Canvas + Three.js | Complex, potential for ambient effects later |

### Decision 2: State Management
| Option | Verdict |
|--------|---------|
| **A: Zustand (Chosen)** | Minimal boilerplate, great for real-time |
| B: Redux Toolkit | Overkill for this use case |
| C: React Context | Performance issues with frequent updates |
| D: Jotai/Recoil | Good alternative but Zustand subscribe is better for WS |

### Decision 3: WebSocket Client
| Option | Verdict |
|--------|---------|
| **A: Adapt OpenClaw's client (Chosen)** | Uses exact protocol, proven code |
| B: Write from scratch | More work, risk of mismatches |
| C: socket.io-client | Protocol mismatch, OpenClaw doesn't use socket.io |

### Decision 4: CSS Approach
| Option | Verdict |
|--------|---------|
| **A: Plain CSS + Variables (Chosen)** | No runtime overhead, easy theming |
| B: Tailwind CSS | Harder to achieve custom glow effects |
| C: styled-components | Runtime overhead |
| D: ARWES Framework | Alpha quality, too risky |

### Decision 5: Design Concept
| Option | Verdict |
|--------|---------|
| **A: Command Center (Chosen)** | Grid layout, information-dense, best for daily use |
| B: Holographic Panels | Floating glassmorphism, best for demos |
| C: Arc Reactor Core | Radial layout, most artistic but least practical |

---

## Implementation Phases

### Phase 1: Foundation (Current)
1. Project scaffold (Vite + React + TypeScript)
2. WebSocket client adapted from OpenClaw
3. TypeScript type definitions
4. Zustand store
5. JARVIS theme CSS and base components
6. Basic layout shell

### Phase 2: Visualization
1. Force-directed agent graph with custom Canvas rendering
2. Agent list sidebar with status indicators
3. Activity feed with color-coded events
4. Status bar with connection state
5. Agent detail panel

### Phase 3: Polish
1. Execution approval UI
2. Graph animations (pulse, particle flow)
3. Event filtering and search
4. Scan-line and ambient effects
5. Keyboard shortcuts

### Phase 4: Advanced (Future)
1. Three.js background effects
2. Historical timeline playback
3. Multi-gateway support
4. Docker container
5. Authentik SSO integration

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Build | Vite 5.x |
| UI | React 18.x |
| Language | TypeScript 5.x |
| State | Zustand 4.x |
| Graph | react-force-graph-2d |
| Icons | lucide-react |
| Fonts | JetBrains Mono + Inter |

---

## Project Structure

```
jarvis-dashboard/
  docs/
    RESEARCH.md
    PLAN.md
  src/
    main.tsx
    App.tsx
    index.css
    api/
      gateway.ts        # WebSocket client
      types.ts          # TypeScript types
    stores/
      agentStore.ts     # Zustand store
    components/
      Layout.tsx
      AgentGraph.tsx
      AgentPanel.tsx
      ActivityFeed.tsx
      StatusBar.tsx
      ui/
        GlowCard.tsx
        PulseRing.tsx
    hooks/
      useGateway.ts
      useAgentTree.ts
```
