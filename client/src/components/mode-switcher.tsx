import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AppModeStatus, AppMode } from "@shared/schema";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

export function ModeSwitcher() {
  const { toast } = useToast();
  
  const { data: modeStatus } = useQuery<AppModeStatus>({
    queryKey: ['/api/mode'],
    refetchInterval: 5000, // Reduced from 2s to 5s for better performance
  });
  
  const switchModeMutation = useMutation({
    mutationFn: async (mode: AppMode) => {
      return apiRequest('POST', '/api/mode', { mode });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/mode'] });
    },
    onError: (error: Error) => {
      toast({
        title: "Cannot switch mode",
        description: error.message,
        variant: "destructive"
      });
    }
  });
  
  const handleModeChange = (value: string) => {
    if (value !== modeStatus?.mode) {
      switchModeMutation.mutate(value as AppMode);
    }
  };
  
  return (
    <Tabs 
      value={modeStatus?.mode || 'upsell'} 
      onValueChange={handleModeChange}
      className="w-auto"
    >
      <TabsList>
        <TabsTrigger 
          value="upsell" 
          disabled={modeStatus?.scanRunning}
          data-testid="tab-upsell-mode"
        >
          <i className="fas fa-tags mr-2"></i>
          Upsell Collections
        </TabsTrigger>
        <TabsTrigger 
          value="color" 
          disabled={modeStatus?.scanRunning}
          data-testid="tab-color-mode"
        >
          <i className="fas fa-palette mr-2"></i>
          Product Colors
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
