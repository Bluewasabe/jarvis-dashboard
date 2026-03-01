/**
 * App.tsx — Root application component.
 *
 * Wires together the dashboard's top-level concerns:
 *
 * 1. **useGateway()** — Establishes and maintains the WebSocket connection
 *    to the OpenClaw gateway. Events flow into the Zustand store automatically.
 *
 * 2. **Layout** — The HUD shell that positions the four main zones:
 *    - StatusBar (top): Connection status, agent count, server version
 *    - AgentGraph (center): Force-directed agent hierarchy visualization
 *    - ActivityFeed (right): Scrolling real-time event log
 *    - AgentPanel (bottom): Detail view for the selected agent
 *
 * This component is intentionally thin — all state management happens in
 * the Zustand store (agentStore.ts), and all WebSocket logic lives in
 * the gateway client (gateway.ts) and hook (useGateway.ts).
 */

import { Layout } from "./components/Layout";
import { StatusBar } from "./components/StatusBar";
import { AgentGraph } from "./components/AgentGraph";
import { ActivityFeed } from "./components/ActivityFeed";
import { AgentPanel } from "./components/AgentPanel";
import { useGateway } from "./hooks/useGateway";

function App() {
  // Connect to the OpenClaw gateway (auto-reconnects, events → store)
  useGateway();

  return (
    <Layout
      statusBar={<StatusBar />}
      graph={<AgentGraph />}
      feed={<ActivityFeed />}
      panel={<AgentPanel />}
    />
  );
}

export default App;
