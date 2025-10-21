import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { ScrollArea } from "@/components/ui/scroll-area";
import { format } from "date-fns";
import { useState } from "react";
import { RefreshCw } from "lucide-react";

interface ProductChange {
  id: string;
  scanId: string;
  productId: string;
  productTitle: string | null;
  originalValue: string | null;
  newValue: string;
  changedAt: Date | null;
}

interface ScanResult {
  id: string;
  status: string;
  scanType?: string;
  isDryRun: boolean | null;
  skipExisting?: boolean | null;
  createdAfter?: Date | null;
  totalProducts: number | null;
  processedProducts: number | null;
  createdMetafields: number | null;
  skippedProducts: number | null;
  missingMappings: number | null;
  processedProductIds?: string[];
  startedAt: Date | null;
  completedAt: Date | null;
  activityLog: any[];
  productChanges?: ProductChange[];
}

interface ScanHistoryProps {
  mode?: 'upsell' | 'color';
}

export function ScanHistory({ mode }: ScanHistoryProps) {
  const { toast } = useToast();
  const [selectedScan, setSelectedScan] = useState<ScanResult | null>(null);

  const { data: allScans = [], isLoading, refetch } = useQuery<ScanResult[]>({
    queryKey: ["/api/scans"],
    refetchInterval: 5000,
  });

  // Filter scans based on current mode
  const scans = mode 
    ? allScans.filter(scan => scan.scanType === mode)
    : allScans;

  const { data: scanDetails } = useQuery<ScanResult>({
    queryKey: ["/api/scans", selectedScan?.id],
    enabled: !!selectedScan,
  });

  const revertMutation = useMutation({
    mutationFn: async (scanId: string) => {
      const response = await apiRequest("POST", `/api/scans/${scanId}/revert`);
      const data = await response.json();
      return data as { success: boolean; reverted: number; failed: number; total: number };
    },
    onSuccess: (data) => {
      toast({
        title: "Scan Reverted",
        description: `Successfully reverted ${data.reverted} of ${data.total} products${data.failed > 0 ? ` (${data.failed} failed)` : ""}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/scans"] });
      setSelectedScan(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Revert Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async (scan: ScanResult) => {
      const endpoint = scan.scanType === 'color' ? '/api/color-scan' : '/api/scan';
      const body: any = {
        resumeScanId: scan.id
      };
      
      // The backend will use the stored scan configuration, but we still need to pass
      // something to satisfy the endpoint validation (these will be ignored by the backend)
      return apiRequest("POST", endpoint, body);
    },
    onSuccess: () => {
      toast({
        title: "Scan Resumed",
        description: "Continuing from where the previous scan left off"
      });
      queryClient.invalidateQueries({ queryKey: ["/api/scans"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scan/current"] });
      setSelectedScan(null);
    },
    onError: (error: Error) => {
      toast({
        title: "Resume Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const formatDate = (date: Date | null | undefined) => {
    if (!date) return "N/A";
    return format(new Date(date), "MMM d, yyyy HH:mm");
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      completed: "default",
      running: "secondary",
      cancelled: "outline",
      failed: "destructive",
    };
    return <Badge variant={variants[status] || "outline"}>{status}</Badge>;
  };

  const getScanTypeBadge = (scanType?: string) => {
    if (scanType === 'color') {
      return (
        <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">
          <i className="fas fa-palette mr-1"></i>
          Color
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
        <i className="fas fa-tags mr-1"></i>
        Upsell
      </Badge>
    );
  };

  return (
    <Card data-testid="card-scan-history">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <i className="fas fa-history text-primary"></i>
              Scan History
            </CardTitle>
            <CardDescription>View and manage previous scans</CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            data-testid="button-refresh-scans"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">
            <i className="fas fa-spinner fa-spin mr-2"></i>
            Loading scan history...
          </div>
        ) : scans.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <i className="fas fa-inbox text-3xl mb-2"></i>
            <p>No scans yet</p>
          </div>
        ) : (
          <ScrollArea className="h-[400px]">
            <div className="space-y-3">
              {scans.map((scan) => (
                <Dialog key={scan.id}>
                  <div className="p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors"
                    data-testid={`card-scan-${scan.id}`}
                  >
                    <DialogTrigger asChild>
                      <div
                        onClick={() => setSelectedScan(scan)}
                        className="cursor-pointer"
                      >
                        <div className="flex justify-between items-start mb-2">
                          <div className="flex items-center gap-2">
                            {getScanTypeBadge(scan.scanType)}
                            {getStatusBadge(scan.status)}
                            {scan.isDryRun && (
                              <Badge variant="outline" className="text-xs">
                                Dry Run
                              </Badge>
                            )}
                          </div>
                          <span className="text-sm text-muted-foreground">
                            {formatDate(scan.startedAt)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>
                            <span className="text-muted-foreground">Products: </span>
                            <span className="font-medium">{scan.totalProducts || 0}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Created: </span>
                            <span className="font-medium text-green-600">{scan.createdMetafields || 0}</span>
                          </div>
                        </div>
                      </div>
                    </DialogTrigger>
                    
                    {/* Action Buttons - Show Resume or Revert directly on the card */}
                    <div className="mt-3 pt-3 border-t border-border flex gap-2">
                      {scan.status === "cancelled" && scan.processedProductIds && scan.processedProductIds.length > 0 && (
                        <Button
                          variant="default"
                          size="sm"
                          className="flex-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            resumeMutation.mutate(scan);
                          }}
                          disabled={resumeMutation.isPending}
                          data-testid={`button-resume-quick-${scan.id}`}
                        >
                          {resumeMutation.isPending ? (
                            <>
                              <i className="fas fa-spinner fa-spin mr-2"></i>
                              Resuming...
                            </>
                          ) : (
                            <>
                              <i className="fas fa-play mr-2"></i>
                              Resume ({scan.processedProductIds.length.toLocaleString()} done)
                            </>
                          )}
                        </Button>
                      )}
                      
                      {!scan.isDryRun && scan.status === "completed" && (
                        <Button
                          variant="destructive"
                          size="sm"
                          className="flex-1"
                          onClick={(e) => {
                            e.stopPropagation();
                            revertMutation.mutate(scan.id);
                          }}
                          disabled={revertMutation.isPending}
                          data-testid={`button-revert-quick-${scan.id}`}
                        >
                          {revertMutation.isPending ? (
                            <>
                              <i className="fas fa-spinner fa-spin mr-2"></i>
                              Reverting...
                            </>
                          ) : (
                            <>
                              <i className="fas fa-undo mr-2"></i>
                              Revert
                            </>
                          )}
                        </Button>
                      )}
                      
                      <DialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedScan(scan)}
                          data-testid={`button-details-${scan.id}`}
                        >
                          <i className="fas fa-info-circle mr-2"></i>
                          Details
                        </Button>
                      </DialogTrigger>
                    </div>
                  </div>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Scan Details</DialogTitle>
                      <DialogDescription>
                        {formatDate(scan.startedAt)} - {formatDate(scan.completedAt)}
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="text-sm text-muted-foreground">Scan Type</label>
                          <div className="mt-1">{getScanTypeBadge(scan.scanType)}</div>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Status</label>
                          <div className="mt-1">{getStatusBadge(scan.status)}</div>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Mode</label>
                          <div className="mt-1">
                            {scan.isDryRun ? (
                              <Badge variant="outline">Dry Run</Badge>
                            ) : (
                              <Badge>Live Scan</Badge>
                            )}
                          </div>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Total Products</label>
                          <p className="text-lg font-semibold">{scan.totalProducts || 0}</p>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Processed</label>
                          <p className="text-lg font-semibold">{scan.processedProducts || 0}</p>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Created Metafields</label>
                          <p className="text-lg font-semibold text-green-600">
                            {scan.createdMetafields || 0}
                          </p>
                        </div>
                        <div>
                          <label className="text-sm text-muted-foreground">Skipped</label>
                          <p className="text-lg font-semibold">{scan.skippedProducts || 0}</p>
                        </div>
                      </div>

                      {scanDetails?.productChanges && scanDetails.productChanges.length > 0 ? (
                        <div>
                          <label className="text-sm text-muted-foreground mb-2 block">
                            Product Changes ({scanDetails.productChanges.length})
                          </label>
                          <ScrollArea className="h-[400px] border rounded-md p-2">
                            <div className="space-y-2">
                              {scanDetails.productChanges.map((change) => (
                                <div
                                  key={change.id}
                                  className="text-sm p-2 bg-accent rounded"
                                  data-testid={`change-${change.id}`}
                                >
                                  <div className="font-medium">{change.productTitle}</div>
                                  <div className="text-muted-foreground text-xs">
                                    Product ID: {change.productId}
                                  </div>
                                  <div className="text-xs mt-1">
                                    {change.originalValue === null ? (
                                      <span className="text-green-600">Added metafield</span>
                                    ) : (
                                      <span>
                                        Changed from{" "}
                                        <code className="bg-background px-1 rounded">
                                          {change.originalValue}
                                        </code>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </ScrollArea>
                        </div>
                      ) : scan.createdMetafields && scan.createdMetafields > 0 ? (
                        <div className="p-4 bg-muted/30 rounded-lg border border-dashed">
                          <div className="flex items-start space-x-3">
                            <i className="fas fa-info-circle text-blue-500 mt-0.5"></i>
                            <div>
                              <p className="text-sm font-medium mb-1">Change Tracking Not Available</p>
                              <p className="text-xs text-muted-foreground">
                                This scan created {scan.createdMetafields} metafield{scan.createdMetafields !== 1 ? 's' : ''}, but detailed change tracking wasn't enabled when it ran. Change tracking is now available for all new scans.
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {scan.status === "cancelled" && scan.processedProductIds && scan.processedProductIds.length > 0 && (
                        <div className="pt-4 border-t">
                          <Button
                            variant="default"
                            className="w-full"
                            onClick={() => resumeMutation.mutate(scan)}
                            disabled={resumeMutation.isPending}
                            data-testid={`button-resume-${scan.id}`}
                          >
                            {resumeMutation.isPending ? (
                              <>
                                <i className="fas fa-spinner fa-spin mr-2"></i>
                                Resuming...
                              </>
                            ) : (
                              <>
                                <i className="fas fa-play mr-2"></i>
                                Resume This Scan
                              </>
                            )}
                          </Button>
                          <p className="text-xs text-muted-foreground mt-2 text-center">
                            Continue from {scan.processedProductIds.length.toLocaleString()} products already processed
                            {scan.isDryRun && " (Dry run mode)"}
                            {scan.skipExisting && " • Skip existing"}
                            {scan.createdAfter && ` • Created after ${new Date(scan.createdAfter).toLocaleDateString()}`}
                          </p>
                        </div>
                      )}

                      {!scan.isDryRun && scan.status === "completed" && (
                        <div className="pt-4 border-t">
                          <Button
                            variant="destructive"
                            className="w-full"
                            onClick={() => revertMutation.mutate(scan.id)}
                            disabled={revertMutation.isPending}
                            data-testid={`button-revert-${scan.id}`}
                          >
                            {revertMutation.isPending ? (
                              <>
                                <i className="fas fa-spinner fa-spin mr-2"></i>
                                Reverting...
                              </>
                            ) : (
                              <>
                                <i className="fas fa-undo mr-2"></i>
                                Revert This Scan
                              </>
                            )}
                          </Button>
                          <p className="text-xs text-muted-foreground mt-2 text-center">
                            This will restore all products to their original state
                          </p>
                        </div>
                      )}
                    </div>
                  </DialogContent>
                </Dialog>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  );
}
