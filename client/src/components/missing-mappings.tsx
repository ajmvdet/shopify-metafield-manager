import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { MissingMapping } from "@shared/schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format } from "date-fns";

interface HistoricalMissing {
  modelTag: string;
  lastSeen: Date;
  scanCount: number;
}

export function MissingMappings() {
  const { data: missingMappings = [], isLoading } = useQuery<MissingMapping[]>({
    queryKey: ["/api/missing-mappings"],
    refetchInterval: 30000, // Refetch every 30 seconds
  });

  const { data: historicalMappings = [], isLoading: isLoadingHistory } = useQuery<HistoricalMissing[]>({
    queryKey: ["/api/missing-mappings/history"],
  });

  const { toast } = useToast();

  const handleCopyMapping = (upsellTag: string) => {
    navigator.clipboard.writeText(upsellTag);
    toast({
      title: "Copied to clipboard",
      description: `${upsellTag} has been copied to your clipboard`,
    });
  };

  const handleCreateCollection = (upsellTag: string) => {
    toast({
      title: "Collection creation",
      description: `This would create a collection for ${upsellTag}. Feature coming soon!`,
    });
  };

  if (isLoading && isLoadingHistory) {
    return (
      <div className="bg-card rounded-lg border border-border">
        <div className="p-6 border-b border-border">
          <h3 className="text-lg font-semibold">Missing Model Mappings</h3>
        </div>
        <div className="p-6">
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-amber-50 rounded-md animate-pulse"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg border border-border" data-testid="card-missing-mappings">
      <div className="p-6 border-b border-border">
        <h3 className="text-lg font-semibold">Missing Model Mappings</h3>
        <p className="text-sm text-muted-foreground mt-1">
          Models found in products that need upsell collections created
        </p>
      </div>
      <div className="p-6">
        <Tabs defaultValue="current" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="current" data-testid="tab-current-missing">
              Current ({missingMappings.length})
            </TabsTrigger>
            <TabsTrigger value="history" data-testid="tab-history-missing">
              History ({historicalMappings.length})
            </TabsTrigger>
          </TabsList>
          
          <TabsContent value="current" className="mt-4">
            <div className="space-y-3">
              {missingMappings.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <i className="fas fa-check-circle text-green-500 text-2xl mb-2"></i>
                  <p>All model mappings are configured!</p>
                </div>
              ) : (
                missingMappings.map((mapping) => (
                  <div
                    key={mapping.modelTag}
                    className="flex items-center justify-between p-3 bg-amber-50 border border-amber-200 rounded-md"
                    data-testid={`missing-mapping-${mapping.modelTag}`}
                  >
                    <div className="flex items-center space-x-3">
                      <i className="fas fa-exclamation-triangle text-amber-600"></i>
                      <div>
                        <span className="font-mono text-sm" data-testid={`text-upsell-tag-${mapping.modelTag}`}>
                          {mapping.upsellTag}
                        </span>
                        <p className="text-xs text-muted-foreground">
                          Found in {mapping.productCount} product{mapping.productCount !== 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button
                        size="sm"
                        onClick={() => handleCreateCollection(mapping.upsellTag)}
                        data-testid={`button-create-collection-${mapping.modelTag}`}
                      >
                        Create Collection
                      </Button>
                      <button
                        className="text-muted-foreground hover:text-foreground text-sm"
                        onClick={() => handleCopyMapping(mapping.upsellTag)}
                        data-testid={`button-copy-${mapping.modelTag}`}
                      >
                        <i className="fas fa-copy"></i>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            {missingMappings.length > 0 && (
              <div className="mt-4 text-center">
                <button 
                  className="text-sm text-primary hover:text-primary/80 font-medium"
                  data-testid="button-export-missing"
                >
                  Export Missing Mappings <i className="fas fa-download ml-1"></i>
                </button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <div className="space-y-3">
              {historicalMappings.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <i className="fas fa-history text-gray-400 text-2xl mb-2"></i>
                  <p>No historical missing mappings found</p>
                </div>
              ) : (
                historicalMappings.map((mapping) => (
                  <div
                    key={mapping.modelTag}
                    className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-md"
                    data-testid={`historical-mapping-${mapping.modelTag}`}
                  >
                    <div className="flex items-center space-x-3">
                      <i className="fas fa-history text-slate-500"></i>
                      <div>
                        <span className="font-mono text-sm" data-testid={`text-historical-tag-${mapping.modelTag}`}>
                          UPSELL-{mapping.modelTag}
                        </span>
                        <p className="text-xs text-muted-foreground">
                          Last seen: {format(new Date(mapping.lastSeen), "MMM d, yyyy")} • Found in {mapping.scanCount} scan{mapping.scanCount !== 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      className="text-muted-foreground hover:text-foreground text-sm"
                      onClick={() => handleCopyMapping(`UPSELL-${mapping.modelTag}`)}
                      data-testid={`button-copy-historical-${mapping.modelTag}`}
                    >
                      <i className="fas fa-copy"></i>
                    </button>
                  </div>
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
