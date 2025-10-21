import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ConnectionStatus } from "@/components/connection-status";
import { ShopifyConfig } from "@/components/shopify-config";
import { ScanControls } from "@/components/scan-controls";
import { QuickStats } from "@/components/quick-stats";
import { MappingConfiguration } from "@/components/mapping-configuration";
import { ScanResults } from "@/components/scan-results";
import { MissingMappings } from "@/components/missing-mappings";
import { ScanHistory } from "@/components/scan-history";
import { StartMenu } from "@/components/start-menu";
import { ColorScanControls } from "@/components/color-scan-controls";
import { ColorMappingConfiguration } from "@/components/color-mapping-config";
import { Button } from "@/components/ui/button";
import type { AppModeStatus, AppMode } from "@shared/schema";

export default function Dashboard() {
  const [activeEditor, setActiveEditor] = useState<AppMode | null>(null);

  const { data: modeStatus } = useQuery<AppModeStatus>({
    queryKey: ['/api/mode'],
    refetchInterval: 5000, // Reduced from 2s to 5s for better performance
  });

  const switchModeMutation = useMutation({
    mutationFn: async (mode: AppMode) => {
      return apiRequest('POST', '/api/mode', { mode });
    },
    onSuccess: (_, mode) => {
      queryClient.invalidateQueries({ queryKey: ['/api/mode'] });
      setActiveEditor(mode);
    },
    onError: () => {
      setActiveEditor(null);
    },
  });

  const handleSelectMode = (mode: AppMode) => {
    switchModeMutation.mutate(mode);
  };

  const handleExitEditor = () => {
    setActiveEditor(null);
  };

  const showStartMenu = !activeEditor;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-2">
                <i className="fas fa-store text-primary text-2xl"></i>
                <h1 className="text-xl font-semibold text-foreground">Shopify Metafield Manager</h1>
              </div>
              <span className="bg-secondary text-secondary-foreground px-2 py-1 rounded-md text-xs font-medium">v3.0</span>
            </div>
            <div className="flex items-center space-x-4">
              {activeEditor && (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={handleExitEditor}
                  disabled={modeStatus?.scanRunning}
                  data-testid="button-exit-editor"
                >
                  <i className="fas fa-times mr-2"></i>
                  Exit Editor
                </Button>
              )}
              <button className="text-muted-foreground hover:text-foreground transition-colors" data-testid="button-help">
                <i className="fas fa-question-circle"></i>
              </button>
              <button className="text-muted-foreground hover:text-foreground transition-colors" data-testid="button-settings">
                <i className="fas fa-cog"></i>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {showStartMenu ? (
          <StartMenu onSelectMode={handleSelectMode} />
        ) : activeEditor === 'upsell' ? (
          <>
            {/* Connection Status */}
            <div className="mb-8">
              <ConnectionStatus />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column: Configuration */}
              <div className="lg:col-span-1 space-y-6">
                <ShopifyConfig />
                <ScanControls />
                <QuickStats />
              </div>

              {/* Right Column: Main Content */}
              <div className="lg:col-span-2 space-y-6">
                <MappingConfiguration />
                <ScanResults />
                <ScanHistory mode="upsell" />
                <MissingMappings />
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Connection Status */}
            <div className="mb-8">
              <ConnectionStatus />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column: Configuration */}
              <div className="lg:col-span-1 space-y-6">
                <ShopifyConfig />
                <ColorScanControls />
              </div>

              {/* Right Column: Main Content */}
              <div className="lg:col-span-2 space-y-6">
                <ColorMappingConfiguration />
                <ScanResults />
                <ScanHistory mode="color" />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
