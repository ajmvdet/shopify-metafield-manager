import type { TagMapping, MissingMapping } from "@shared/schema";

export class TagMappingService {
  private mappings: Map<string, string>;

  constructor(tagMappings: TagMapping[]) {
    this.mappings = new Map();
    tagMappings.forEach(mapping => {
      mapping.modelTags.forEach(modelTag => {
        this.mappings.set(modelTag, mapping.collectionGid);
      });
    });
  }

  getCollectionGid(modelTag: string): string | undefined {
    return this.mappings.get(modelTag);
  }

  updateMappings(tagMappings: TagMapping[]) {
    this.mappings.clear();
    tagMappings.forEach(mapping => {
      mapping.modelTags.forEach(modelTag => {
        this.mappings.set(modelTag, mapping.collectionGid);
      });
    });
  }

  generateMissingMappingsReport(missingTags: Map<string, number>): MissingMapping[] {
    const missingMappings: MissingMapping[] = [];
    
    missingTags.forEach((productCount, modelTag) => {
      missingMappings.push({
        modelTag,
        productCount,
        upsellTag: `UPSELL-${modelTag}`
      });
    });

    return missingMappings.sort((a, b) => b.productCount - a.productCount);
  }
}
