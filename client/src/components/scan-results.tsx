import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { ScanStatusResponse } from "@shared/schema";

export function ScanResults() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  
  const { data: scanResult, isLoading } = useQuery<ScanStatusResponse>({
    queryKey: ["/api/scan/current"],
    refetchInterval: (query) => {
      // Refetch every 2 seconds if scan is running, otherwise every 10 seconds
      return query.state.data?.status === "running" ? 2000 : 10000;
    },
  });

  const stopScanMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/scan/stop", {});
      return await response.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Stop requested",
        description: data.message || "Scan will stop after the current batch",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/scan/current"] });
    },
    onError: (error) => {
      toast({
        title: "Stop failed",
        description: error instanceof Error ? error.message : "Failed to stop scan",
        variant: "destructive",
      });
    },
  });

  if (isLoading) {
    return (
      <div className="bg-card rounded-lg border border-border">
        <div className="p-6 border-b border-border">
          <h3 className="text-lg font-semibold">Scan Results</h3>
        </div>
        <div className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-4 bg-muted rounded w-3/4"></div>
            <div className="h-8 bg-muted rounded"></div>
            <div className="grid grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-16 bg-muted rounded"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const result = scanResult || {
    status: "idle",
    totalProducts: 0,
    processedProducts: 0,
    createdMetafields: 0,
    skippedProducts: 0,
    missingMappings: 0,
    activityLog: []
  };

  const progressPercentage = (result.totalProducts ?? 0) > 0 
    ? Math.round(((result.processedProducts ?? 0) / (result.totalProducts ?? 1)) * 100)
    : 0;

  const isResumedScan = (result: any) => {
    return result.status === "running" && (result as any).processedProductIds && (result as any).processedProductIds.length > 0;
  };

  const getStatusBadge = (status: string) => {
    const isResumed = isResumedScan(result);
    
    switch (status) {
      case "running":
        return (
          <div className="flex items-center gap-2">
            <Badge variant="default" className="bg-blue-100 text-blue-800">
              {isResumed ? "Resuming" : "Running"}
            </Badge>
            {isResumed && (
              <span className="text-xs text-muted-foreground">
                ({(result as any).processedProductIds?.length || 0} already processed)
              </span>
            )}
          </div>
        );
      case "completed":
        return <Badge variant="default" className="bg-green-100 text-green-800">Completed</Badge>;
      case "cancelled":
        return <Badge variant="default" className="bg-amber-100 text-amber-800">Cancelled</Badge>;
      case "error":
        return <Badge variant="destructive">Error</Badge>;
      default:
        return <Badge variant="secondary">Idle</Badge>;
    }
  };

  const getLogIcon = (type: string) => {
    switch (type) {
      case "success":
        return <i className="fas fa-check-circle text-green-500 text-xs w-4"></i>;
      case "warning":
        return <i className="fas fa-exclamation-triangle text-amber-500 text-xs w-4"></i>;
      case "error":
        return <i className="fas fa-times-circle text-red-500 text-xs w-4"></i>;
      default:
        return <i className="fas fa-info-circle text-blue-500 text-xs w-4"></i>;
    }
  };

  return (
    <div className="bg-card rounded-lg border border-border" data-testid="card-scan-results">
      <div className="p-6 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Scan Results</h3>
          <div className="flex items-center space-x-2">
            {getStatusBadge(result.status)}
            {result.status === "running" && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => stopScanMutation.mutate()}
                disabled={stopScanMutation.isPending}
                data-testid="button-stop-scan"
              >
                {stopScanMutation.isPending ? "Stopping..." : "Stop Scan"}
              </Button>
            )}
            <button className="text-sm text-muted-foreground hover:text-foreground" data-testid="button-download-results">
              <i className="fas fa-download"></i>
            </button>
          </div>
        </div>
      </div>
      <div className="p-6">
        {/* Progress Bar */}
        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium">Scanning Progress</span>
            <span className="text-sm text-muted-foreground" data-testid="text-scan-progress">
              {result.processedProducts}/{result.totalProducts} products
            </span>
          </div>
          <Progress value={progressPercentage} className="h-2" />
        </div>

        {/* Results Summary */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="text-center p-4 bg-muted/30 rounded-lg">
            <div className="text-2xl font-bold text-foreground" data-testid="text-processed-count">
              {result.processedProducts}
            </div>
            <div className="text-sm text-muted-foreground">Processed</div>
          </div>
          <div className="text-center p-4 bg-green-50 rounded-lg">
            <div className="text-2xl font-bold text-green-600" data-testid="text-created-count">
              {result.createdMetafields}
            </div>
            <div className="text-sm text-muted-foreground">Created</div>
          </div>
          <div className="text-center p-4 bg-blue-50 rounded-lg">
            <div className="text-2xl font-bold text-blue-600" data-testid="text-skipped-count">
              {result.skippedProducts}
            </div>
            <div className="text-sm text-muted-foreground">Skipped</div>
          </div>
          <div className="text-center p-4 bg-amber-50 rounded-lg">
            <div className="text-2xl font-bold text-amber-600" data-testid="text-missing-count">
              {result.missingMappings}
            </div>
            <div className="text-sm text-muted-foreground">Missing</div>
          </div>
        </div>

        {/* Activity Log */}
        <div className="space-y-2 max-h-64 overflow-y-auto">
          <h4 className="font-medium text-sm mb-3">Activity Log</h4>
          {result.activityLog && result.activityLog.length > 0 ? (
            result.activityLog.slice().reverse().map((log, index) => (
              <div 
                key={index} 
                className="flex items-center space-x-3 text-sm p-2 hover:bg-muted/30 rounded"
                data-testid={`log-entry-${index}`}
              >
                {getLogIcon(log.type)}
                <span className="font-mono text-xs text-muted-foreground">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
                <span>{log.message}</span>
              </div>
            ))
          ) : (
            <div className="text-center py-4 text-muted-foreground">
              No activity logged yet
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
