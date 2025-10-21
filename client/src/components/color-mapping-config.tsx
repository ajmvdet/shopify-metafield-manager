import { useQuery } from "@tanstack/react-query";
import type { ColorMapping } from "@shared/schema";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

export function ColorMappingConfiguration() {
  const { data: colorMappings, isLoading } = useQuery<ColorMapping[]>({
    queryKey: ['/api/color-mappings'],
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Color Mappings</CardTitle>
          <CardDescription>Loading color mappings...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const totalColorCodes = colorMappings?.reduce((sum, mapping) => sum + mapping.colorNumbers.length, 0) || 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <i className="fas fa-palette text-primary"></i>
            <span>Color Mappings</span>
          </div>
          <div className="flex items-center space-x-2">
            <Badge variant="secondary" data-testid="badge-mapping-count">
              {colorMappings?.length || 0} colors
            </Badge>
            <Badge variant="outline" data-testid="badge-code-count">
              {totalColorCodes} codes
            </Badge>
          </div>
        </CardTitle>
        <CardDescription>
          Color codes extracted from variant tags mapped to metaobject GIDs
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!colorMappings || colorMappings.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <i className="fas fa-palette text-4xl mb-2"></i>
            <p>No color mappings configured</p>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Color Name</TableHead>
                  <TableHead>Color Codes</TableHead>
                  <TableHead>Metaobject GID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {colorMappings.map((mapping) => (
                  <TableRow key={mapping.id} data-testid={`row-color-${mapping.id}`}>
                    <TableCell className="font-medium">{mapping.colorName}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {mapping.colorNumbers.map((code, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs">
                            {code}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {mapping.metaobjectGid.split('/').pop()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
