import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/queryClient";
import type { TagMapping } from "@shared/schema";
import { Badge } from "@/components/ui/badge";

export function MappingConfiguration() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingMapping, setEditingMapping] = useState<TagMapping | null>(null);
  const [newModelTags, setNewModelTags] = useState("");
  const [newCollectionGid, setNewCollectionGid] = useState("");
  const [editModelTags, setEditModelTags] = useState("");
  const [editCollectionGid, setEditCollectionGid] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: mappings = [], isLoading } = useQuery<TagMapping[]>({
    queryKey: ["/api/mappings"],
  });

  const addMappingMutation = useMutation({
    mutationFn: async (mapping: { modelTags: string[]; collectionGid: string }) => {
      const response = await apiRequest("POST", "/api/mappings", mapping);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Mapping added",
        description: "Tag mapping has been successfully added",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mappings"] });
      setIsAddDialogOpen(false);
      setNewModelTags("");
      setNewCollectionGid("");
    },
    onError: (error) => {
      toast({
        title: "Failed to add mapping",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    },
  });

  const updateMappingMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: { modelTags: string[]; collectionGid: string } }) => {
      const response = await apiRequest("PUT", `/api/mappings/${id}`, updates);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Mapping updated",
        description: "Tag mapping has been successfully updated",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mappings"] });
      setIsEditDialogOpen(false);
      setEditingMapping(null);
      setEditModelTags("");
      setEditCollectionGid("");
    },
    onError: (error) => {
      toast({
        title: "Failed to update mapping",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    },
  });

  const deleteMappingMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/mappings/${id}`);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: "Mapping deleted",
        description: "Tag mapping has been successfully deleted",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/mappings"] });
    },
    onError: (error) => {
      toast({
        title: "Failed to delete mapping",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    },
  });

  const filteredMappings = mappings.filter(mapping => {
    if (!mapping || !mapping.modelTags || !mapping.collectionGid) {
      return false;
    }
    const search = searchTerm.toLowerCase();
    return (
      mapping.modelTags.some(tag => tag && tag.toLowerCase().includes(search)) ||
      mapping.collectionGid.toLowerCase().includes(search)
    );
  });

  const handleAddMapping = () => {
    const tagsArray = newModelTags
      .split(',')
      .map(t => t.trim().toUpperCase())
      .filter(t => t.length > 0);

    if (tagsArray.length === 0 || !newCollectionGid) {
      toast({
        title: "Missing information",
        description: "Please enter at least one model tag and a collection GID",
        variant: "destructive",
      });
      return;
    }

    addMappingMutation.mutate({
      modelTags: tagsArray,
      collectionGid: newCollectionGid,
    });
  };

  const handleEditMapping = (mapping: TagMapping) => {
    if (!mapping || !mapping.modelTags || !mapping.collectionGid) {
      return;
    }
    setEditingMapping(mapping);
    setEditModelTags(mapping.modelTags.join(', '));
    setEditCollectionGid(mapping.collectionGid);
    setIsEditDialogOpen(true);
  };

  const handleUpdateMapping = () => {
    if (!editingMapping) return;

    const tagsArray = editModelTags
      .split(',')
      .map(t => t.trim().toUpperCase())
      .filter(t => t.length > 0);

    if (tagsArray.length === 0 || !editCollectionGid) {
      toast({
        title: "Missing information",
        description: "Please enter at least one model tag and a collection GID",
        variant: "destructive",
      });
      return;
    }

    updateMappingMutation.mutate({
      id: editingMapping.id,
      updates: {
        modelTags: tagsArray,
        collectionGid: editCollectionGid,
      },
    });
  };

  const handleDeleteMapping = (mapping: TagMapping) => {
    if (!mapping || !mapping.modelTags) {
      return;
    }
    if (confirm(`Are you sure you want to delete the mapping for ${mapping.modelTags.join(', ')}?`)) {
      deleteMappingMutation.mutate(mapping.id);
    }
  };

  return (
    <div className="bg-card rounded-lg border border-border" data-testid="card-mapping-configuration">
      <div className="p-6 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Tag-to-GID Mapping</h3>
          <div className="flex items-center space-x-2">
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm" data-testid="button-add-mapping">
                  <i className="fas fa-plus mr-1"></i>Add Mapping
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add New Mapping</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="model-tags">Model Tags (comma-separated)</Label>
                    <Input
                      id="model-tags"
                      placeholder="e.g., APPLEWATCH, APPLEWATCH2"
                      value={newModelTags}
                      onChange={(e) => setNewModelTags(e.target.value)}
                      data-testid="input-new-model-tags"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Enter one or more tags separated by commas
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="collection-gid">Collection GID</Label>
                    <Input
                      id="collection-gid"
                      placeholder="gid://shopify/Collection/123456789"
                      value={newCollectionGid}
                      onChange={(e) => setNewCollectionGid(e.target.value)}
                      data-testid="input-new-collection-gid"
                    />
                  </div>
                  <Button 
                    onClick={handleAddMapping} 
                    disabled={addMappingMutation.isPending}
                    className="w-full"
                    data-testid="button-save-mapping"
                  >
                    {addMappingMutation.isPending ? "Adding..." : "Add Mapping"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Mapping</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-model-tags">Model Tags (comma-separated)</Label>
              <Input
                id="edit-model-tags"
                placeholder="e.g., APPLEWATCH, APPLEWATCH2"
                value={editModelTags}
                onChange={(e) => setEditModelTags(e.target.value)}
                data-testid="input-edit-model-tags"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Enter one or more tags separated by commas
              </p>
            </div>
            <div>
              <Label htmlFor="edit-collection-gid">Collection GID</Label>
              <Input
                id="edit-collection-gid"
                placeholder="gid://shopify/Collection/123456789"
                value={editCollectionGid}
                onChange={(e) => setEditCollectionGid(e.target.value)}
                data-testid="input-edit-collection-gid"
              />
            </div>
            <Button 
              onClick={handleUpdateMapping} 
              disabled={updateMappingMutation.isPending}
              className="w-full"
              data-testid="button-update-mapping"
            >
              {updateMappingMutation.isPending ? "Updating..." : "Update Mapping"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <div className="p-6">
        <div className="mb-4">
          <Input
            placeholder="Search mappings..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            data-testid="input-search-mappings"
          />
        </div>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-muted/30 rounded-md animate-pulse"></div>
              ))}
            </div>
          ) : filteredMappings.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm ? "No mappings found matching your search." : "No mappings configured."}
            </div>
          ) : (
            filteredMappings.map((mapping) => (
              <div
                key={mapping.id}
                className="flex items-center justify-between p-3 bg-muted/30 rounded-md border border-border/50"
                data-testid={`mapping-${mapping.id}`}
              >
                <div className="flex-1">
                  <div className="flex items-center space-x-2">
                    <div className="flex flex-wrap gap-1">
                      {mapping.modelTags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="font-mono text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <i className="fas fa-arrow-right text-muted-foreground text-xs"></i>
                    <span className="text-sm text-muted-foreground font-mono">
                      {mapping.collectionGid}
                    </span>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <button 
                    className="text-muted-foreground hover:text-foreground text-sm"
                    onClick={() => handleEditMapping(mapping)}
                    data-testid={`button-edit-${mapping.id}`}
                  >
                    <i className="fas fa-edit"></i>
                  </button>
                  <button
                    className="text-destructive hover:text-destructive/80 text-sm"
                    onClick={() => handleDeleteMapping(mapping)}
                    data-testid={`button-delete-${mapping.id}`}
                  >
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        {!isLoading && filteredMappings.length > 0 && (
          <div className="text-center py-2 mt-4">
            <span className="text-sm text-muted-foreground" data-testid="text-mapping-count">
              Showing {filteredMappings.length} of {mappings.length} mappings
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
