import { PartyKitServer } from "partykit/server";
import { createClient } from "redis";
import { createRemoteJWKSet, jwtVerify } from "jose";

interface ConnectionState {
  userId: string;
  accountId: string;
  role: string;
  presence: "online" | "away";
  lastActivity: number;
}

const connections = new Map<string, ConnectionState>();
const accountRooms = new Map<string, Set<string>>();

let redis: ReturnType<typeof createClient> | null = null;
let JWKS: ReturnType<typeof createRemoteJWKSet> | null = null;

const REALTIME_JWT_SECRET = process.env.REALTIME_JWT_SECRET || process.env.NEXTAUTH_SECRET || "dev-secret-change-me";
const REDIS_URL = process.env.REDIS_URL || "redis://redis:6379";

async function initRedis() {
  redis = createClient({ url: REDIS_URL });
  redis.on("error", (err) => console.error("Redis error:", err));
  await redis.connect();
  console.log("Redis connected");
}

async function initJWKS() {
  const jwksUri = process.env.PARTYKIT_JWKS_URI || "http://wacrm-app:3000/api/auth/jwks";
  JWKS = createRemoteJWKSet(new URL(jwksUri));
  console.log("JWKS initialized:", jwksUri);
}

async function verifyToken(token: string): Promise<{ userId: string; accountId: string; role: string } | null> {
  if (!JWKS) await initJWKS();
  try {
    const { payload } = await jwtVerify(token, JWKS!, {
      issuer: process.env.NEXTAUTH_URL,
      audience: "realtime",
    });
    return {
      userId: payload.sub as string,
      accountId: payload.accountId as string,
      role: payload.role as string,
    };
  } catch (err) {
    console.warn("Token verification failed:", err);
    return null;
  }
}

function getRoomId(accountId: string) {
  return `account:${accountId}`;
}

function addToRoom(connectionId: string, accountId: string) {
  const roomId = getRoomId(accountId);
  if (!accountRooms.has(roomId)) {
    accountRooms.set(roomId, new Set());
  }
  accountRooms.get(roomId)!.add(connectionId);
}

function removeFromRoom(connectionId: string, accountId: string) {
  const roomId = getRoomId(accountId);
  const room = accountRooms.get(roomId);
  if (room) {
    room.delete(connectionId);
    if (room.size === 0) {
      accountRooms.delete(roomId);
    }
  }
}

function broadcastToAccount(accountId: string, message: unknown, excludeConnectionId?: string) {
  const roomId = getRoomId(accountId);
  const room = accountRooms.get(roomId);
  if (!room) return;

  const data = JSON.stringify(message);
  for (const connId of room) {
    if (connId !== excludeConnectionId) {
      const conn = PartyKitServer.getConnection(connId);
      if (conn) {
        conn.send(data);
      }
    }
  }
}

export default class RealtimeServer extends PartyKitServer {
  constructor(room: PartyKitServer) {
    super(room);
  }

  async onConnect(connection: PartyKitServer.Connection, request: Request) {
    const url = new URL(request.url);
    const token = url.searchParams.get("token") || request.headers.get("authorization")?.replace("Bearer ", "");

    if (!token) {
      connection.close(4001, "Missing auth token");
      return;
    }

    const payload = await verifyToken(token);
    if (!payload) {
      connection.close(4001, "Invalid auth token");
      return;
    }

    const connectionId = connection.id;
    connections.set(connectionId, {
      userId: payload.userId,
      accountId: payload.accountId,
      role: payload.role,
      presence: "online",
      lastActivity: Date.now(),
    });

    addToRoom(connectionId, payload.accountId);

    // Update presence in Redis
    if (redis) {
      await redis.hSet(`presence:${payload.accountId}`, payload.userId, JSON.stringify({
        status: "online",
        lastSeenAt: new Date().toISOString(),
      }));
      await redis.expire(`presence:${payload.accountId}`, 86400);
    }

    // Notify others in account
    broadcastToAccount(payload.accountId, {
      type: "presence_update",
      userId: payload.userId,
      status: "online",
      timestamp: new Date().toISOString(),
    }, connectionId);

    // Send current presence state to new connection
    if (redis) {
      const allPresence = await redis.hGetAll(`presence:${payload.accountId}`);
      connection.send(JSON.stringify({
        type: "presence_sync",
        presence: Object.fromEntries(
          Object.entries(allPresence).map(([k, v]) => [k, JSON.parse(v)])
        ),
      }));
    }

    console.log(`User ${payload.userId} connected to account ${payload.accountId}`);
  }

  async onMessage(connection: PartyKitServer.Connection, message: string) {
    const connectionId = connection.id;
    const state = connections.get(connectionId);
    if (!state) return;

    try {
      const data = JSON.parse(message);
      state.lastActivity = Date.now();

      switch (data.type) {
        case "ping":
          connection.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
          break;

        case "presence_update":
          if (redis) {
            await redis.hSet(`presence:${state.accountId}`, state.userId, JSON.stringify({
              status: data.status || "online",
              lastSeenAt: new Date().toISOString(),
            }));
          }
          broadcastToAccount(state.accountId, {
            type: "presence_update",
            userId: state.userId,
            status: data.status || "online",
            timestamp: new Date().toISOString(),
          }, connectionId);
          break;

        case "typing_start":
        case "typing_stop":
          broadcastToAccount(state.accountId, {
            type: data.type,
            userId: state.userId,
            conversationId: data.conversationId,
          }, connectionId);
          break;

        case "subscribe":
          // Client wants to subscribe to specific conversation
          if (data.conversationId) {
            // Could implement per-conversation rooms here
            connection.send(JSON.stringify({ type: "subscribed", conversationId: data.conversationId }));
          }
          break;

        default:
          console.warn("Unknown message type:", data.type);
      }
    } catch (err) {
      console.error("Message parse error:", err);
    }
  }

  async onClose(connection: PartyKitServer.Connection) {
    const connectionId = connection.id;
    const state = connections.get(connectionId);
    if (!state) return;

    removeFromRoom(connectionId, state.accountId);
    connections.delete(connectionId);

    // Update presence to offline
    if (redis) {
      await redis.hSet(`presence:${state.accountId}`, state.userId, JSON.stringify({
        status: "offline",
        lastSeenAt: new Date().toISOString(),
      }));
    }

    broadcastToAccount(state.accountId, {
      type: "presence_update",
      userId: state.userId,
      status: "offline",
      timestamp: new Date().toISOString(),
    });

    console.log(`User ${state.userId} disconnected from account ${state.accountId}`);
  }
}

// Health check endpoint
export function onRequest(request: Request): Response {
  if (request.url.endsWith("/health")) {
    return new Response("OK", { status: 200 });
  }
  return new Response("Not Found", { status: 404 });
}

// Background task: clean up stale connections
setInterval(() => {
  const now = Date.now();
  for (const [connId, state] of connections) {
    if (now - state.lastActivity > 300000) { // 5 minutes
      const conn = PartyKitServer.getConnection(connId);
      if (conn) {
        conn.close(4002, "Inactivity timeout");
      }
    }
  }
}, 60000);

// Initialize on startup
initRedis().catch(console.error);
initJWKS().catch(console.error);

console.log("Realtime server started on port 1999");