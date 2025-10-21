import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export function ColorScanControls() {
  const { toast } = useToast();
  const [scanMode, setScanMode] = useState("all");
  const [isDryRun, setIsDryRun] = useState(true);
  const [useDateFilter, setUseDateFilter] = useState(false);
  const [createdAfter, setCreatedAfter] = useState("");

  const scanMutation = useMutation({
    mutationFn: async () => {
      const body: any = { 
        isDryRun,
        skipExisting: scanMode === "missing"
      };
      
      if (useDateFilter && createdAfter) {
        body.createdAfter = new Date(createdAfter).toISOString();
      }
      
      return apiRequest('POST', '/api/color-scan', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/scan/current'] });
      const modeDescription = scanMode === "missing" 
        ? "Only products without existing color metafields will be processed"
        : "All products will be processed";
      toast({
        title: "Color scan started",
        description: isDryRun ? `Dry run mode: ${modeDescription}` : `Live scan: ${modeDescription}`
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Scan failed",
        description: error.message,
        variant: "destructive"
      });
    }
  });

  const handleStartScan = () => {
    if (useDateFilter && !createdAfter) {
      toast({
        title: "Date required",
        description: "Please select a date to filter products",
        variant: "destructive"
      });
      return;
    }
    scanMutation.mutate();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <i className="fas fa-play-circle text-primary"></i>
          <span>Color Scan Controls</span>
        </CardTitle>
        <CardDescription>
          Extract colors from variant tags and assign metaobjects
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label className="block text-sm font-medium mb-2">Scan Mode</Label>
          <Select value={scanMode} onValueChange={setScanMode}>
            <SelectTrigger data-testid="select-color-scan-mode">
              <SelectValue placeholder="Select scan mode" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Products</SelectItem>
              <SelectItem value="missing">Missing Color Metafield Only</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mt-1">
            {scanMode === "missing" 
              ? "Skip products that already have color metafields (faster)" 
              : "Process all products, including those with existing color metafields"}
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Checkbox
            id="dryRun"
            checked={isDryRun}
            onCheckedChange={(checked) => setIsDryRun(checked as boolean)}
            data-testid="checkbox-dry-run"
          />
          <Label htmlFor="dryRun" className="text-sm font-normal cursor-pointer">
            Dry run (preview changes without updating)
          </Label>
        </div>

        <div className="space-y-2">
          <div className="flex items-center space-x-2">
            <Checkbox
              id="useDateFilter"
              checked={useDateFilter}
              onCheckedChange={(checked) => setUseDateFilter(checked as boolean)}
              data-testid="checkbox-date-filter"
            />
            <Label htmlFor="useDateFilter" className="text-sm font-normal cursor-pointer">
              Only scan new products (created after a specific date)
            </Label>
          </div>

          {useDateFilter && (
            <div className="ml-6">
              <Label htmlFor="createdAfter" className="text-sm">
                Created after
              </Label>
              <input
                id="createdAfter"
                type="date"
                value={createdAfter}
                onChange={(e) => setCreatedAfter(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-input rounded-md bg-background text-sm"
                data-testid="input-created-after"
              />
            </div>
          )}
        </div>

        <Button
          onClick={handleStartScan}
          disabled={scanMutation.isPending}
          className="w-full"
          data-testid="button-start-color-scan"
        >
          <i className="fas fa-palette mr-2"></i>
          {scanMutation.isPending ? "Starting..." : "Start Color Scan"}
        </Button>

        {isDryRun && (
          <p className="text-xs text-muted-foreground">
            <i className="fas fa-info-circle mr-1"></i>
            Dry run mode is enabled - no metafields will be modified
          </p>
        )}
      </CardContent>
    </Card>
  );
}
