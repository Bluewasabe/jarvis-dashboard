/**
 * useGateway.ts — React hook that manages the WebSocket connection lifecycle.
 *
 * This hook is the bridge between the GatewayClient (pure WebSocket logic)
 * and the React component tree. It:
 *
 * 1. Reads gateway URL and auth token from environment variables
 * 2. Creates a GatewayClient instance on mount
 * 3. Wires gateway callbacks to the Zustand store actions
 * 4. Cleans up (disconnects) on unmount
 *
 * ## Environment Variables
 *
 * - VITE_GATEWAY_URL:   WebSocket URL (default: ws://localhost:18789)
 * - VITE_GATEWAY_TOKEN: Auth token matching OPENCLAW_GATEWAY_TOKEN on the server
 *
 * These are set in the .env file at the project root. Vite exposes them
 * via import.meta.env at build time (prefixed with VITE_ for security).
 *
 * ## Usage
 *
 * Called once in App.tsx at the top level. Returns a ref to the client
 * instance (useful for sending requests, though not currently used).
 *
 *   function App() {
 *     useGateway();  // Connects on mount, disconnects on unmount
 *     return <Layout ... />;
 *   }
 */

import { useEffect, useRef } from "react";
import { GatewayClient } from "../api/gateway";
import { useAgentStore } from "../stores/agentStore";

/** Gateway WebSocket URL — read from .env, falls back to localhost */
const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL ?? "ws://localhost:18789";

/** Gateway auth token — read from .env, must match server's OPENCLAW_GATEWAY_TOKEN */
const GATEWAY_TOKEN = import.meta.env.VITE_GATEWAY_TOKEN ?? "";

/**
 * useGateway — Connects to the OpenClaw gateway and syncs events to the store.
 *
 * Creates a single GatewayClient instance that persists across re-renders
 * (stored in a ref). The useEffect dependency array includes the store
 * action references, which are stable (Zustand guarantees this).
 *
 * @returns A ref to the GatewayClient instance (or null if not connected)
 */
export function useGateway() {
  /** Ref holding the GatewayClient instance — persists across re-renders */
  const clientRef = useRef<GatewayClient | null>(null);

  // Pull store actions — these are stable references (won't cause re-renders)
  const setConnectionState = useAgentStore((s) => s.setConnectionState);
  const handleHello = useAgentStore((s) => s.handleHello);
  const handleEvent = useAgentStore((s) => s.handleEvent);

  useEffect(() => {
    // Guard: don't connect if no token is configured
    if (!GATEWAY_TOKEN) {
      console.warn("[jarvis-dashboard] VITE_GATEWAY_TOKEN not set. Cannot connect to gateway.");
      return;
    }

    // Create the WebSocket client with callbacks wired to the Zustand store
    const client = new GatewayClient({
      url: GATEWAY_URL,
      token: GATEWAY_TOKEN,

      // Connection state changes → update the StatusBar indicator
      onStateChange: (state) => {
        setConnectionState(state);
      },

      // Successful handshake → log and hydrate store with server snapshot
      onHello: (hello) => {
        console.log("[jarvis-dashboard] Connected to gateway", {
          version: hello.server.version,
          methods: hello.features.methods.length,
          events: hello.features.events.length,
        });
        handleHello(hello);
      },

      // Incoming event → route to the store's event dispatcher
      onEvent: (evt) => {
        handleEvent(evt);
      },

      // Connection closed → log for debugging (reconnect is automatic)
      onClose: ({ code, reason }) => {
        console.log(`[jarvis-dashboard] Gateway closed: ${code} ${reason}`);
      },
    });

    // Store the client ref and start the connection
    clientRef.current = client;
    client.start();

    // Cleanup: disconnect when the component unmounts (or deps change)
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, [setConnectionState, handleHello, handleEvent]);

  return clientRef;
}
