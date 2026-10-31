import { useLocalQuery } from "@/data/query";
import { getDesktopDaemonStatus, shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { useHostRuntimeActiveConnectionId } from "@/runtime/host-runtime";
import { connectionFromListen } from "@/types/host-connection";

const DESKTOP_DAEMON_SERVER_ID_QUERY_KEY = ["desktop-daemon-server-id"] as const;

export type LocalDaemonServerIdState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "resolved"; serverId: string | null };

type DesktopDaemonIdentity =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "resolved";
      serverId: string | null;
      /** The connection the app uses for the desktop's own daemon, from its listen address. */
      connectionId: string | null;
    };

async function loadDesktopDaemonIdentity(): Promise<DesktopDaemonIdentity> {
  const status = await getDesktopDaemonStatus();
  const serverId = status.serverId.trim();
  const connectionId = status.listen ? (connectionFromListen(status.listen)?.id ?? null) : null;
  if (serverId.length > 0) {
    return { status: "resolved", serverId, connectionId };
  }
  // The desktop answers rather than rejects while it cannot name its daemon yet.
  if (status.status === "starting") {
    return { status: "loading" };
  }
  if (status.status === "errored") {
    return { status: "error" };
  }
  return { status: "resolved", serverId: null, connectionId: null };
}

function useLocalDaemonServerIdQuery() {
  const isDesktopApp = shouldUseDesktopDaemon();

  return useLocalQuery({
    queryKey: DESKTOP_DAEMON_SERVER_ID_QUERY_KEY,
    queryFn: loadDesktopDaemonIdentity,
    enabled: isDesktopApp,
    dataShape: "value",
    staleTimeMs: "untilInvalidated",
    gcTime: Infinity,
    refetchInterval: (activeQuery) => {
      const identity = activeQuery.state.data;
      return identity?.status === "resolved" && identity.serverId && identity.connectionId
        ? false
        : 1000;
    },
    refetchOnMount: false,
    retry: false,
  });
}

export function useLocalDaemonServerId(): string | null {
  const identity = useLocalDaemonServerIdState();
  return identity.status === "resolved" ? identity.serverId : null;
}

export function useLocalDaemonServerIdState(): LocalDaemonServerIdState {
  const isDesktopApp = shouldUseDesktopDaemon();
  const query = useLocalDaemonServerIdQuery();

  if (!isDesktopApp) {
    return { status: "resolved", serverId: null };
  }
  if (query.isError) {
    return { status: "error" };
  }
  if (!query.data) {
    return { status: "loading" };
  }
  return query.data.status === "resolved"
    ? { status: "resolved", serverId: query.data.serverId }
    : query.data;
}

/**
 * A host is the local daemon only while the app talks to it over the desktop
 * daemon's own listen connection. The server id alone is what a daemon reports
 * about itself, so a remote daemon could copy it; the connection is the app's
 * own knowledge.
 */
export function isLocalDaemonConnection(input: {
  serverId: string;
  activeConnectionId: string | null;
  local: { serverId: string | null; connectionId: string | null };
}): boolean {
  const serverId = input.serverId.trim();
  if (!serverId || !input.local.serverId || !input.local.connectionId) return false;
  return serverId === input.local.serverId && input.activeConnectionId === input.local.connectionId;
}

export function useIsLocalDaemon(serverId: string): boolean {
  const query = useLocalDaemonServerIdQuery();
  const activeConnectionId = useHostRuntimeActiveConnectionId(serverId.trim());
  if (!shouldUseDesktopDaemon()) return false;
  const resolved = query.data?.status === "resolved" ? query.data : null;
  return isLocalDaemonConnection({
    serverId,
    activeConnectionId,
    local: {
      serverId: resolved?.serverId ?? null,
      connectionId: resolved?.connectionId ?? null,
    },
  });
}

/** True once the local daemon is known and it is some other host; false while that is unknown. */
export function useIsConfirmedNotLocalDaemon(serverId: string): boolean {
  const identity = useLocalDaemonServerIdState();
  return identity.status === "resolved" && identity.serverId !== serverId.trim();
}
