/**
 * gateway.ts — WebSocket client for the OpenClaw Gateway.
 *
 * Adapted from OpenClaw's GatewayBrowserClient (openclaw/ui/src/ui/gateway.ts).
 * Simplified for the JARVIS dashboard: token-only auth, no device identity,
 * no crypto.subtle (HMAC challenge not needed for "gateway-client" mode).
 *
 * ## Connection Flow
 *
 * 1. Client opens WebSocket to the gateway URL (e.g. ws://localhost:18789)
 * 2. Server sends a "connect.challenge" event containing a nonce
 * 3. Client responds with a "connect" request including auth token + client info
 * 4. Server validates and replies with "hello-ok" containing the full system snapshot
 * 5. Server begins broadcasting real-time events (agent, chat, health, etc.)
 *
 * ## Reconnection
 *
 * On disconnect, the client automatically reconnects with exponential backoff
 * starting at 800ms, capping at 15 seconds. The backoff resets on successful connect.
 *
 * ## Client Identity
 *
 * We use client id "gateway-client" with mode "backend". This is important because:
 * - "openclaw-control-ui" requires HTTPS or localhost (fails from Docker)
 * - "webchat" triggers browser origin checks that fail in cross-origin setups
 * - "gateway-client" with mode "backend" bypasses all browser security checks
 *
 * Reference: openclaw/src/gateway/protocol/client-info.ts
 */

import type { EventFrame, HelloOk, ResponseFrame } from "./types";

/**
 * Pending — Tracks an in-flight request waiting for a server response.
 *
 * Each request sent to the gateway gets a Promise. The resolve/reject
 * callbacks are stored here so handleMessage() can settle them when
 * the corresponding ResponseFrame arrives.
 */
type Pending = {
  resolve: (value: unknown) => void;  // Called when server responds with ok: true
  reject: (err: unknown) => void;     // Called when server responds with ok: false or connection drops
};

/**
 * GatewayClientOptions — Configuration for creating a GatewayClient.
 *
 * @param url          - WebSocket URL (e.g. "ws://localhost:18789")
 * @param token        - Auth token (must match OPENCLAW_GATEWAY_TOKEN on the server)
 * @param onHello      - Called after successful handshake with the hello-ok payload
 * @param onEvent      - Called for every broadcast event from the gateway
 * @param onClose      - Called when the WebSocket closes (with code and reason)
 * @param onStateChange - Called when connection state transitions occur
 */
export type GatewayClientOptions = {
  url: string;
  token: string;
  onHello?: (hello: HelloOk) => void;
  onEvent?: (evt: EventFrame) => void;
  onClose?: (info: { code: number; reason: string }) => void;
  onStateChange?: (state: "connecting" | "authenticating" | "connected" | "disconnected") => void;
};

/**
 * idCounter — Auto-incrementing counter for generating unique request IDs.
 * Combined with Date.now() to produce IDs like "jd-1707840000000-1".
 */
let idCounter = 0;

/**
 * generateId — Creates a unique request ID for correlating requests/responses.
 *
 * Format: "jd-{timestamp}-{counter}" where "jd" = "jarvis-dashboard".
 * The timestamp + counter combo ensures uniqueness across page reloads.
 */
function generateId(): string {
  return `jd-${Date.now()}-${++idCounter}`;
}

/**
 * GatewayClient — WebSocket client that manages the connection to OpenClaw's gateway.
 *
 * Handles the full lifecycle: connect, authenticate, send/receive messages,
 * reconnect on failure. Exposes a Promise-based `request()` method for
 * sending RPC calls and receiving typed responses.
 *
 * Usage:
 *   const client = new GatewayClient({ url, token, onEvent, ... });
 *   client.start();     // Opens WebSocket, begins handshake
 *   client.request("chat.send", { ... });  // Send an RPC
 *   client.stop();      // Clean shutdown
 */
export class GatewayClient {
  /** The active WebSocket connection (null when disconnected) */
  private ws: WebSocket | null = null;

  /** Map of pending request ID → Promise callbacks awaiting server response */
  private pending = new Map<string, Pending>();

  /** True after stop() is called — prevents reconnection attempts */
  private closed = false;

  /** Last received event sequence number (for gap detection, future use) */
  private lastSeq: number | null = null;

  /** Whether the "connect" RPC has been sent in the current session */
  private connectSent = false;

  /** Timer handle for the connect delay (cleared on early challenge arrival) */
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  /** Current reconnection backoff delay in milliseconds (grows exponentially) */
  private backoffMs = 800;

  /** Nonce received from the server's connect.challenge event (for auth) */
  private connectNonce: string | null = null;

  /**
   * Constructor — stores configuration but does NOT connect yet.
   * Call start() to initiate the WebSocket connection.
   */
  constructor(private opts: GatewayClientOptions) {}

  /**
   * start — Opens the WebSocket connection and begins the handshake.
   * Sets closed = false so reconnection is allowed on disconnect.
   */
  start() {
    this.closed = false;
    this.connect();
  }

  /**
   * stop — Gracefully shuts down the client.
   *
   * Closes the WebSocket, rejects all pending requests with an error,
   * and sets closed = true to prevent automatic reconnection.
   */
  stop() {
    this.closed = true;
    this.ws?.close();
    this.ws = null;
    this.flushPending(new Error("gateway client stopped"));
    this.opts.onStateChange?.("disconnected");
  }

  /**
   * connected — Read-only property: true if the WebSocket is open and ready.
   */
  get connected() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * connect — Creates a new WebSocket and wires up event handlers.
   *
   * Called internally by start() and by scheduleReconnect(). Sets up
   * handlers for open, message, close, and error events.
   *
   * Flow:
   * 1. "open" → notify "authenticating" state, queue the connect handshake
   * 2. "message" → parse and route to handleMessage()
   * 3. "close" → reject pending requests, notify disconnected, schedule reconnect
   * 4. "error" → ignored (the close handler will fire immediately after)
   */
  private connect() {
    if (this.closed) return;
    this.opts.onStateChange?.("connecting");

    this.ws = new WebSocket(this.opts.url);

    // WebSocket opened — start the authentication handshake
    this.ws.addEventListener("open", () => {
      this.opts.onStateChange?.("authenticating");
      this.queueConnect();
    });

    // Incoming message — parse and route
    this.ws.addEventListener("message", (ev) => {
      this.handleMessage(String(ev.data ?? ""));
    });

    // Connection closed — clean up and reconnect
    this.ws.addEventListener("close", (ev) => {
      const reason = String(ev.reason ?? "");
      this.ws = null;
      this.flushPending(new Error(`gateway closed (${ev.code}): ${reason}`));
      this.opts.onClose?.({ code: ev.code, reason });
      this.opts.onStateChange?.("disconnected");
      this.scheduleReconnect();
    });

    // Error — no-op; the close handler fires right after and handles cleanup
    this.ws.addEventListener("error", () => {
      // close handler will fire
    });
  }

  /**
   * scheduleReconnect — Schedules a reconnection attempt with exponential backoff.
   *
   * Backoff starts at 800ms and grows by 1.7x each attempt, capping at 15 seconds.
   * The backoff resets to 800ms after a successful connect handshake.
   * Does nothing if the client has been stopped (this.closed === true).
   */
  private scheduleReconnect() {
    if (this.closed) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 1.7, 15_000);
    setTimeout(() => this.connect(), delay);
  }

  /**
   * flushPending — Rejects all in-flight requests with the given error.
   *
   * Called on disconnect or stop to ensure no Promises hang indefinitely.
   * Clears the pending map after rejecting all entries.
   */
  private flushPending(err: Error) {
    for (const [, p] of this.pending) {
      p.reject(err);
    }
    this.pending.clear();
  }

  /**
   * sendConnect — Sends the "connect" RPC to authenticate with the gateway.
   *
   * This is the core handshake. It sends client identity, auth token,
   * requested role/scopes, and protocol version. On success, the server
   * responds with HelloOk containing the full system snapshot.
   *
   * Client identity uses "gateway-client" with mode "backend" to bypass
   * browser security checks (origin validation, HTTPS requirement).
   *
   * Only runs once per connection attempt (guarded by this.connectSent).
   */
  private sendConnect() {
    if (this.connectSent) return;
    this.connectSent = true;

    // Cancel the fallback timer if the challenge arrived early
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }

    // Build the connect parameters
    const params = {
      minProtocol: 3,              // Minimum supported protocol version
      maxProtocol: 3,              // Maximum supported protocol version
      client: {
        id: "gateway-client",     // Client type — must be in OpenClaw's allowed list
        version: "1.0.0",         // Dashboard version
        platform: navigator.platform ?? "web",  // OS platform
        mode: "backend",          // "backend" mode bypasses browser security checks
      },
      role: "operator",            // Requested role (operator has admin access)
      scopes: ["operator.admin", "operator.approvals"],  // Requested permissions
      caps: ["tool-events"],       // Requested capabilities (receive tool event details)
      auth: { token: this.opts.token },  // Auth token (matches OPENCLAW_GATEWAY_TOKEN)
      userAgent: navigator.userAgent,    // Browser user agent string
      locale: navigator.language,        // Browser locale (e.g. "en-US")
    };

    console.log("[jarvis-dashboard] sending connect with token:", this.opts.token ? "***" + this.opts.token.slice(-8) : "(empty)");

    // Send the connect request and handle the response
    this.request<HelloOk>("connect", params)
      .then((hello) => {
        console.log("[jarvis-dashboard] hello-ok received!", hello.server);
        this.backoffMs = 800;  // Reset backoff on successful connection
        this.opts.onStateChange?.("connected");
        this.opts.onHello?.(hello);
      })
      .catch((err) => {
        console.error("[jarvis-dashboard] connect failed:", err);
        this.ws?.close(4008, "connect failed");  // Close with custom error code
      });
  }

  /**
   * handleMessage — Parses and routes an incoming WebSocket message.
   *
   * Routes to one of two paths:
   *
   * 1. Event frames (type: "event"):
   *    - "connect.challenge": Extracts nonce and triggers sendConnect()
   *    - All other events: Tracks sequence numbers, forwards to onEvent callback
   *
   * 2. Response frames (type: "res"):
   *    - Matches by ID to a pending request
   *    - Resolves or rejects the pending Promise based on ok/error
   *
   * Invalid JSON is silently ignored (malformed frames from the server).
   */
  private handleMessage(raw: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;  // Silently ignore malformed JSON
    }

    const frame = parsed as { type?: unknown };

    // --- Handle broadcast events ---
    if (frame.type === "event") {
      const evt = parsed as EventFrame;

      // Special case: connect challenge contains the nonce for authentication
      if (evt.event === "connect.challenge") {
        const payload = evt.payload as { nonce?: unknown } | undefined;
        const nonce =
          payload && typeof payload.nonce === "string" ? payload.nonce : null;
        if (nonce) {
          this.connectNonce = nonce;
          this.sendConnect();  // Send auth immediately upon receiving challenge
        }
        return;
      }

      // Track sequence numbers for gap detection
      const seq = typeof evt.seq === "number" ? evt.seq : null;
      if (seq !== null) {
        this.lastSeq = seq;
      }

      // Forward event to the application callback
      try {
        this.opts.onEvent?.(evt);
      } catch (err) {
        console.error("[jarvis-dashboard] event handler error:", err);
      }
      return;
    }

    // --- Handle request responses ---
    if (frame.type === "res") {
      const res = parsed as ResponseFrame;
      const pending = this.pending.get(res.id);
      if (!pending) return;  // Response for unknown request (stale/duplicate)
      this.pending.delete(res.id);
      if (res.ok) {
        pending.resolve(res.payload);   // Success — resolve with payload
      } else {
        pending.reject(new Error(res.error?.message ?? "request failed"));  // Failure
      }
    }
  }

  /**
   * request — Sends an RPC request to the gateway and returns a typed Promise.
   *
   * Creates a unique ID, builds a request frame, sends it over WebSocket,
   * and returns a Promise that resolves when the server responds.
   *
   * @param method - The gateway RPC method name (e.g. "connect", "chat.send")
   * @param params - Method-specific parameters (optional)
   * @returns Promise that resolves with the response payload or rejects on error
   *
   * @throws Error if the WebSocket is not currently connected
   */
  request<T = unknown>(method: string, params?: unknown): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("gateway not connected"));
    }
    const id = generateId();
    const frame = { type: "req", id, method, params };

    // Create a Promise and store its callbacks for later resolution
    const p = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (v) => resolve(v as T), reject });
    });

    this.ws.send(JSON.stringify(frame));
    return p;
  }

  /**
   * queueConnect — Prepares for the connect handshake after WebSocket opens.
   *
   * Resets connect state and starts a 750ms timer. This delay gives the
   * server time to send the "connect.challenge" event. If the challenge
   * arrives before the timer fires, sendConnect() is called immediately
   * from handleMessage() instead.
   *
   * The timer acts as a fallback — if no challenge arrives within 750ms,
   * we send the connect request anyway (some server configurations skip
   * the challenge step).
   */
  private queueConnect() {
    this.connectNonce = null;
    this.connectSent = false;
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
    }
    this.connectTimer = setTimeout(() => {
      this.sendConnect();
    }, 750);
  }
}
