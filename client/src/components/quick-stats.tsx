import { useQuery } from "@tanstack/react-query";
import type { ProductStats } from "@shared/schema";

export function QuickStats() {
  const { data: stats, isLoading } = useQuery<ProductStats>({
    queryKey: ["/api/stats"],
    refetchInterval: 60000, // Refetch every minute
  });

  if (isLoading) {
    return (
      <div className="bg-card rounded-lg border border-border p-6">
        <h3 className="text-lg font-semibold mb-4">Quick Stats</h3>
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex justify-between items-center">
              <div className="h-4 bg-muted rounded w-24 animate-pulse"></div>
              <div className="h-4 bg-muted rounded w-12 animate-pulse"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const displayStats = {
    totalProducts: stats?.totalProducts ?? 0,
    strapProducts: stats?.strapProducts ?? 0,
    withMetafields: stats?.withMetafields ?? 0,
    missingMetafields: stats?.missingMetafields ?? 0,
  };

  return (
    <div className="bg-card rounded-lg border border-border p-6" data-testid="card-quick-stats">
      <h3 className="text-lg font-semibold mb-4">Quick Stats</h3>
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <span className="text-sm text-muted-foreground">Total Products</span>
          <span className="font-medium" data-testid="text-total-products">
            {displayStats.totalProducts.toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-muted-foreground">Strap Products</span>
          <span className="font-medium" data-testid="text-strap-products">
            {displayStats.strapProducts.toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-muted-foreground">With Metafields</span>
          <span className="font-medium text-green-600" data-testid="text-with-metafields">
            {displayStats.withMetafields.toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-muted-foreground">Missing Metafields</span>
          <span className="font-medium text-amber-600" data-testid="text-missing-metafields">
            {displayStats.missingMetafields.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}
