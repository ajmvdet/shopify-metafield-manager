import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/queryClient";

export function ShopifyConfig() {
  const [domain, setDomain] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Check connection status
  const { data: connectionStatus } = useQuery<{ connected: boolean; domain?: string; error?: string }>({
    queryKey: ["/api/connection-status"],
  });

  const testConnectionMutation = useMutation({
    mutationFn: async (config: { domain: string; accessToken: string }) => {
      const response = await apiRequest("POST", "/api/test-connection", config);
      return response.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        toast({
          title: "Connection successful",
          description: "Successfully connected to Shopify store",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/connection-status"] });
      } else {
        toast({
          title: "Connection failed",
          description: data.error || "Failed to connect to Shopify",
          variant: "destructive",
        });
      }
    },
    onError: (error) => {
      toast({
        title: "Connection failed",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    },
  });

  const handleTestConnection = () => {
    if (!domain || !accessToken) {
      toast({
        title: "Missing configuration",
        description: "Please enter both store domain and access token",
        variant: "destructive",
      });
      return;
    }

    testConnectionMutation.mutate({ domain, accessToken });
  };

  // Hide the form if already connected
  if (connectionStatus?.connected) {
    return null;
  }

  return (
    <div className="bg-card rounded-lg border border-border p-6" data-testid="card-shopify-config">
      <h3 className="text-lg font-semibold mb-4">Shopify Configuration</h3>
      <div className="space-y-4">
        <div>
          <Label htmlFor="domain" className="block text-sm font-medium text-foreground mb-2">
            Store Domain
          </Label>
          <Input
            id="domain"
            type="text"
            placeholder="your-store.myshopify.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            data-testid="input-domain"
          />
        </div>
        <div>
          <Label htmlFor="token" className="block text-sm font-medium text-foreground mb-2">
            Admin API Token
          </Label>
          <div className="relative">
            <Input
              id="token"
              type={showToken ? "text" : "password"}
              placeholder="shpat_••••••••••••••••••••••••••••••••"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              className="pr-10"
              data-testid="input-token"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowToken(!showToken)}
              data-testid="button-toggle-token"
            >
              <i className={`fas ${showToken ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
            </button>
          </div>
        </div>
        <Button
          onClick={handleTestConnection}
          disabled={testConnectionMutation.isPending}
          className="w-full"
          data-testid="button-test-connection"
        >
          {testConnectionMutation.isPending ? (
            <>
              <i className="fas fa-spinner fa-spin mr-2"></i>Testing...
            </>
          ) : (
            <>
              <i className="fas fa-plug mr-2"></i>Test Connection
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
