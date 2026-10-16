import { useVoiceAudioEngineOptional } from "@/contexts/voice-context";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useHostFeatureAvailability } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { pluginListQueryKey } from "./plugin-list";
import { pluginRegistry } from "./registry";
import { syncPluginCatalog, type CatalogTrust } from "./catalog-sync-model";
import { pluginTrustStore } from "./trust-store";
import { hashClientBundle } from "./bundle-hash";

const trust: CatalogTrust = {
  hashBundle: hashClientBundle,
  hydrate: () => pluginTrustStore.hydrate(),
  subscribe: pluginTrustStore.subscribe,
};

export function PluginCatalogSync({
  serverId,
  client,
}: {
  serverId: string;
  client: DaemonClient;
}) {
  const audio = useVoiceAudioEngineOptional();
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeatureAvailability(serverId, "plugins");
  const queryClient = useQueryClient();

  useEffect(
    () =>
      syncPluginCatalog({
        serverId,
        client,
        audio,
        connected,
        supported,
        registry: pluginRegistry,
        onCatalogChanged: () => {
          void queryClient.invalidateQueries({ queryKey: pluginListQueryKey(serverId) });
        },
        trust,
      }),
    [audio, client, connected, queryClient, serverId, supported],
  );

  useEffect(() => () => pluginRegistry.removeHost(serverId), [serverId]);
  return null;
}
