import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { apiRequest } from "@/lib/queryClient";

export function ScanControls() {
  const [scanMode, setScanMode] = useState("all");
  const [isDryRun, setIsDryRun] = useState(true);
  const [specificTag, setSpecificTag] = useState("");
  const [useCreatedAfter, setUseCreatedAfter] = useState(false);
  const [createdAfter, setCreatedAfter] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const startScanMutation = useMutation({
    mutationFn: async (config: { isDryRun: boolean; scanMode: string; specificTag?: string; createdAfter?: string }) => {
      console.log("mutationFn called with:", config);
      try {
        const response = await apiRequest("POST", "/api/scan", config);
        console.log("Response status:", response.status);
        const data = await response.json();
        console.log("Response data:", data);
        return data;
      } catch (error) {
        console.error("Error in mutationFn:", error);
        throw error;
      }
    },
    onSuccess: (data) => {
      console.log("Mutation succeeded:", data);
      toast({
        title: "Scan started",
        description: `Product scan has been initiated (ID: ${data.scanId})`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/scan/current"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scans"] });
    },
    onError: (error) => {
      console.error("Mutation failed:", error);
      toast({
        title: "Scan failed",
        description: error instanceof Error ? error.message : "Failed to start scan",
        variant: "destructive",
      });
    },
  });

  const handleStartScan = () => {
    console.log("Start scan clicked", { scanMode, isDryRun, specificTag, useCreatedAfter, createdAfter });
    
    const config: { isDryRun: boolean; scanMode: string; specificTag?: string; createdAfter?: string } = { 
      isDryRun, 
      scanMode 
    };
    
    if (scanMode === "specific") {
      if (!specificTag.trim()) {
        toast({
          title: "Tag required",
          description: "Please enter a specific tag to scan",
          variant: "destructive",
        });
        return;
      }
      config.specificTag = specificTag.trim();
    }
    
    if (useCreatedAfter) {
      if (!createdAfter) {
        toast({
          title: "Date required",
          description: "Please select a date for filtering new products",
          variant: "destructive",
        });
        return;
      }
      config.createdAfter = createdAfter;
    }
    
    console.log("Calling mutate with config:", config);
    startScanMutation.mutate(config);
  };

  return (
    <div className="bg-card rounded-lg border border-border p-6" data-testid="card-scan-controls">
      <h3 className="text-lg font-semibold mb-4">Scan Products</h3>
      <div className="space-y-4">
        <div>
          <Label className="block text-sm font-medium text-foreground mb-2">Scan Mode</Label>
          <Select value={scanMode} onValueChange={setScanMode}>
            <SelectTrigger data-testid="select-scan-mode">
              <SelectValue placeholder="Select scan mode" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Products</SelectItem>
              <SelectItem value="strap">Strap Products Only</SelectItem>
              <SelectItem value="missing">Missing Metafields Only</SelectItem>
              <SelectItem value="specific">Specific Tag Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {scanMode === "specific" && (
          <div>
            <Label htmlFor="specific-tag" className="block text-sm font-medium text-foreground mb-2">
              Model Tag
            </Label>
            <input
              id="specific-tag"
              type="text"
              value={specificTag}
              onChange={(e) => setSpecificTag(e.target.value)}
              placeholder="e.g., APPLEWATCH, FENIX7X"
              className="w-full px-3 py-2 border border-input bg-background rounded-md text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              data-testid="input-specific-tag"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Enter the exact model tag to scan (case-insensitive)
            </p>
          </div>
        )}
        <div className="flex items-center space-x-2">
          <Checkbox
            id="new-products"
            checked={useCreatedAfter}
            onCheckedChange={(checked) => setUseCreatedAfter(checked as boolean)}
            data-testid="checkbox-new-products"
          />
          <Label htmlFor="new-products" className="text-sm">
            Only scan new products (created after a specific date)
          </Label>
        </div>
        {useCreatedAfter && (
          <div>
            <Label htmlFor="created-after" className="block text-sm font-medium text-foreground mb-2">
              Created After Date
            </Label>
            <input
              id="created-after"
              type="date"
              value={createdAfter}
              onChange={(e) => setCreatedAfter(e.target.value)}
              className="w-full px-3 py-2 border border-input bg-background rounded-md text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              data-testid="input-created-after"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Only products created after this date will be scanned
            </p>
          </div>
        )}
        <div className="flex items-center space-x-2">
          <Checkbox
            id="dry-run"
            checked={isDryRun}
            onCheckedChange={(checked) => setIsDryRun(checked as boolean)}
            data-testid="checkbox-dry-run"
          />
          <Label htmlFor="dry-run" className="text-sm">
            Dry Run (Preview Only)
          </Label>
        </div>
        <Button
          onClick={handleStartScan}
          disabled={
            startScanMutation.isPending || 
            (scanMode === "specific" && !specificTag.trim()) ||
            (useCreatedAfter && !createdAfter)
          }
          className="w-full"
          data-testid="button-start-scan"
        >
          {startScanMutation.isPending ? (
            <>
              <i className="fas fa-spinner fa-spin mr-2"></i>Starting...
            </>
          ) : (
            <>
              <i className="fas fa-search mr-2"></i>Start Scan
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
