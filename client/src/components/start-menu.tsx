import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface StartMenuProps {
  onSelectMode: (mode: 'upsell' | 'color') => void;
}

export function StartMenu({ onSelectMode }: StartMenuProps) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="max-w-4xl w-full px-4">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-4">Shopify Metafield Manager</h1>
          <p className="text-muted-foreground text-lg">Choose a metafield editor to get started</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Upsell Collections Editor */}
          <Card className="hover:border-primary transition-colors cursor-pointer group" onClick={() => onSelectMode('upsell')} data-testid="card-upsell-editor">
            <CardHeader>
              <div className="w-16 h-16 bg-primary/10 rounded-lg flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
                <i className="fas fa-tags text-3xl text-primary"></i>
              </div>
              <CardTitle className="text-2xl">Upsell Collections</CardTitle>
              <CardDescription className="text-base">
                Manage custom.upsell_collection metafield
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">
                Assign model-specific upsell collections to products based on their tags. Supports 336+ model mappings.
              </p>
              <Button className="w-full" data-testid="button-open-upsell">
                Open Editor
                <i className="fas fa-arrow-right ml-2"></i>
              </Button>
            </CardContent>
          </Card>

          {/* Product Colors Editor */}
          <Card className="hover:border-primary transition-colors cursor-pointer group" onClick={() => onSelectMode('color')} data-testid="card-color-editor">
            <CardHeader>
              <div className="w-16 h-16 bg-primary/10 rounded-lg flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
                <i className="fas fa-palette text-3xl text-primary"></i>
              </div>
              <CardTitle className="text-2xl">Product Colors</CardTitle>
              <CardDescription className="text-base">
                Manage custom.product_color_metaobject metafield
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">
                Extract color codes from variant tags and assign color metaobjects. Supports 20 color mappings with 429 color codes.
              </p>
              <Button className="w-full" data-testid="button-open-color">
                Open Editor
                <i className="fas fa-arrow-right ml-2"></i>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
