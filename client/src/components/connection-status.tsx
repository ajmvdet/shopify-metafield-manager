import { useQuery } from "@tanstack/react-query";
import type { ConnectionStatus as ConnectionStatusType } from "@shared/schema";

export function ConnectionStatus() {
  const { data: status, isLoading } = useQuery<ConnectionStatusType>({
    queryKey: ["/api/connection-status"],
    refetchInterval: 30000, // Check every 30 seconds
  });

  if (isLoading) {
    return (
      <div className="bg-card rounded-lg border border-border p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-foreground">Connection Status</h2>
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 bg-muted rounded-full animate-pulse"></div>
            <span className="text-sm font-medium text-muted-foreground">Checking...</span>
          </div>
        </div>
      </div>
    );
  }

  const isConnected = status?.connected || false;
  const statusColor = isConnected ? "green" : "red";
  const statusText = isConnected ? "Connected" : "Disconnected";

  return (
    <div className="bg-card rounded-lg border border-border p-6" data-testid="card-connection-status">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-foreground">Connection Status</h2>
        <div className="flex items-center space-x-2">
          <div className={`w-3 h-3 bg-${statusColor}-500 rounded-full ${isConnected ? 'animate-pulse' : ''}`}></div>
          <span className={`text-sm font-medium text-${statusColor}-600`} data-testid="text-connection-status">
            {statusText}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="text-sm">
          <span className="text-muted-foreground">Store:</span>
          <span className="ml-2 font-medium" data-testid="text-store-domain">
            {status?.domain || "Not configured"}
          </span>
        </div>
        <div className="text-sm">
          <span className="text-muted-foreground">API Version:</span>
          <span className="ml-2 font-medium">2023-07</span>
        </div>
        <div className="text-sm">
          <span className="text-muted-foreground">Last Sync:</span>
          <span className="ml-2 font-medium" data-testid="text-last-sync">
            {status?.lastSync || "Never"}
          </span>
        </div>
      </div>
      {status?.error && (
        <div className="mt-4 p-3 bg-destructive/10 border border-destructive/20 rounded-md">
          <p className="text-sm text-destructive" data-testid="text-connection-error">
            {status.error}
          </p>
        </div>
      )}
    </div>
  );
}
