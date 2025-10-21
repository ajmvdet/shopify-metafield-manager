import type { ShopifyConfig } from "@shared/schema";

export interface ShopifyProduct {
  id: number;
  title: string;
  tags: string;
  handle: string;
}

export interface ShopifyMetafield {
  id?: number;
  namespace: string;
  key: string;
  type: string;
  value: string[];
}

class RateLimiter {
  private tokens: number;
  private capacity: number;
  private refillRate: number;
  private lastRefill: number;

  constructor(capacity: number = 4, refillRate: number = 2) {
    this.tokens = capacity;
    this.capacity = capacity;
    this.refillRate = refillRate;
    this.lastRefill = Date.now();
  }

  private refill() {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    const tokensToAdd = elapsed * this.refillRate;
    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  async waitForToken(): Promise<void> {
    this.refill();
    
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return;
    }

    const waitTime = (1 - this.tokens) / this.refillRate * 1000;
    await new Promise(resolve => setTimeout(resolve, waitTime));
    this.tokens = 0;
  }
}

export class ShopifyService {
  private config: ShopifyConfig;
  private rateLimiter: RateLimiter;
  private validModelTags: Set<string>;
  
  // Brand tags that should be excluded when counting model tags
  private static readonly BRAND_TAGS = new Set(['APPLE', 'GARMIN', 'UNIVERSAL']);

  constructor(config: ShopifyConfig, validModelTags: string[] = []) {
    this.config = config;
    this.rateLimiter = new RateLimiter();
    this.validModelTags = new Set(validModelTags.map(tag => tag.toUpperCase()));
  }

  private get baseUrl() {
    return `https://${this.config.domain}/admin/api/2023-07`;
  }

  private get headers() {
    return {
      "X-Shopify-Access-Token": this.config.accessToken,
      "Content-Type": "application/json"
    };
  }

  private async rateLimitedFetch(url: string, options?: RequestInit, retries = 3): Promise<Response> {
    await this.rateLimiter.waitForToken();

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, options);

        const apiCallLimit = response.headers.get("X-Shopify-Shop-Api-Call-Limit");
        if (apiCallLimit) {
          const [used, total] = apiCallLimit.split("/").map(Number);
          if (used >= total - 4) {
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        }

        if (response.status === 429) {
          const retryAfter = response.headers.get("Retry-After");
          const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, attempt) * 1000;
          console.log(`Rate limited, waiting ${waitTime}ms before retry ${attempt + 1}/${retries}`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        }

        if (response.status >= 500 && attempt < retries) {
          const waitTime = Math.pow(2, attempt) * 1000;
          console.log(`Server error ${response.status}, waiting ${waitTime}ms before retry ${attempt + 1}/${retries}`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          continue;
        }

        return response;
      } catch (error) {
        if (attempt === retries) throw error;
        const waitTime = Math.pow(2, attempt) * 1000;
        console.log(`Request failed, waiting ${waitTime}ms before retry ${attempt + 1}/${retries}`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }

    throw new Error("Max retries exceeded");
  }

  async testConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      const response = await this.rateLimitedFetch(`${this.baseUrl}/shop.json`, {
        headers: this.headers
      });

      if (!response.ok) {
        return { 
          success: false, 
          error: `API Error: ${response.status} ${response.statusText}` 
        };
      }

      return { success: true };
    } catch (error) {
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  async *iterateProducts(createdAfter?: Date): AsyncGenerator<ShopifyProduct[], void, unknown> {
    let baseQuery = `${this.baseUrl}/products.json?limit=250&fields=id,title,tags,handle`;
    
    if (createdAfter) {
      const isoDate = createdAfter.toISOString();
      baseQuery += `&created_at_min=${encodeURIComponent(isoDate)}`;
    }
    
    let url: string | null = baseQuery;

    while (url) {
      const response = await this.rateLimitedFetch(url, { headers: this.headers });
      
      if (!response.ok) {
        throw new Error(`Failed to fetch products: ${response.statusText}`);
      }

      const data = await response.json();
      yield data.products;

      const linkHeader = response.headers.get("Link");
      url = null;
      
      if (linkHeader && linkHeader.includes('rel="next"')) {
        const parts = linkHeader.split(",");
        for (const part of parts) {
          if (part.includes('rel="next"')) {
            url = part.split(";")[0].trim().slice(1, -1);
            break;
          }
        }
      }
    }
  }

  async getAllProducts(): Promise<ShopifyProduct[]> {
    const products: ShopifyProduct[] = [];
    for await (const page of this.iterateProducts()) {
      products.push(...page);
    }
    return products;
  }

  async getProductMetafields(productId: number): Promise<ShopifyMetafield[]> {
    const response = await this.rateLimitedFetch(`${this.baseUrl}/products/${productId}/metafields.json`, {
      headers: this.headers
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch metafields: ${response.statusText}`);
    }

    const data = await response.json();
    return data.metafields || [];
  }

  // Helper to normalize metafield value - handles JSON strings from Shopify API
  normalizeMetafieldValue(value: any): string | null {
    if (!value) return null;
    
    // If value is a JSON string, parse it
    if (typeof value === 'string' && value.startsWith('[')) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : null;
      } catch {
        return value;
      }
    }
    
    // If value is already an array, take first element
    if (Array.isArray(value)) {
      return value.length > 0 ? value[0] : null;
    }
    
    // Otherwise return as-is
    return value;
  }

  // Helper to get metafield value as an array of collections
  normalizeMetafieldValueAsArray(value: any): string[] {
    if (!value) return [];
    
    // If value is a JSON string, parse it
    if (typeof value === 'string' && value.startsWith('[')) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [value];
      }
    }
    
    // If value is already an array, return it
    if (Array.isArray(value)) {
      return value;
    }
    
    // Otherwise wrap in array
    return [value];
  }

  // Helper to check if a product has TOOLKITREQUIRED tag
  hasToolkitRequiredTag(tags: string): boolean {
    const tagList = tags.split(",").map(tag => tag.trim());
    return tagList.some(t => t.toUpperCase() === "TOOLKITREQUIRED");
  }

  hasAccessoryTag(tags: string): boolean {
    const tagList = tags.split(",").map(tag => tag.trim());
    return tagList.some(t => t.toUpperCase() === "ACCESSORY");
  }

  // Check if product is eligible for upsell processing (has STRAP or ACCESSORY tag)
  isEligibleForUpsell(tags: string): boolean {
    return this.isStrapProduct(tags) || this.hasAccessoryTag(tags);
  }

  async createUpsellMetafield(productId: number, collectionGid: string): Promise<boolean> {
    const payload = {
      metafield: {
        namespace: "custom",
        key: "upsell_collection",
        type: "list.collection_reference",
        value: JSON.stringify([collectionGid])
      }
    };

    const response = await this.rateLimitedFetch(`${this.baseUrl}/products/${productId}/metafields.json`, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify(payload)
    });

    return response.ok;
  }

  async createUpsellMetafieldArray(productId: number, collectionGids: string[]): Promise<boolean> {
    const payload = {
      metafield: {
        namespace: "custom",
        key: "upsell_collection",
        type: "list.collection_reference",
        value: JSON.stringify(collectionGids)
      }
    };

    const response = await this.rateLimitedFetch(`${this.baseUrl}/products/${productId}/metafields.json`, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify(payload)
    });

    return response.ok;
  }

  async updateUpsellMetafield(metafieldId: number, productId: number, collectionGid: string): Promise<boolean> {
    const payload = {
      metafield: {
        id: metafieldId,
        value: JSON.stringify([collectionGid]),
        type: "list.collection_reference"
      }
    };

    const response = await this.rateLimitedFetch(
      `${this.baseUrl}/products/${productId}/metafields/${metafieldId}.json`,
      {
        method: "PUT",
        headers: this.headers,
        body: JSON.stringify(payload)
      }
    );

    return response.ok;
  }

  async updateUpsellMetafieldArray(metafieldId: number, productId: number, collectionGids: string[]): Promise<boolean> {
    const payload = {
      metafield: {
        id: metafieldId,
        value: JSON.stringify(collectionGids),
        type: "list.collection_reference"
      }
    };

    const response = await this.rateLimitedFetch(
      `${this.baseUrl}/products/${productId}/metafields/${metafieldId}.json`,
      {
        method: "PUT",
        headers: this.headers,
        body: JSON.stringify(payload)
      }
    );

    return response.ok;
  }

  async updateColorMetafield(productId: string, colorGids: string[]): Promise<boolean> {
    const numericId = parseInt(productId);
    const metafields = await this.getProductMetafields(numericId);
    const colorMetafield = metafields.find(m => 
      m.namespace === 'custom' && m.key === 'product_color_metaobject'
    );

    if (colorMetafield) {
      // Update existing metafield
      const payload = {
        metafield: {
          id: colorMetafield.id,
          value: JSON.stringify(colorGids),
          type: "list.metaobject_reference"
        }
      };

      const response = await this.rateLimitedFetch(
        `${this.baseUrl}/products/${numericId}/metafields/${colorMetafield.id}.json`,
        {
          method: "PUT",
          headers: this.headers,
          body: JSON.stringify(payload)
        }
      );

      return response.ok;
    } else {
      // Create new metafield
      const payload = {
        metafield: {
          namespace: "custom",
          key: "product_color_metaobject",
          value: JSON.stringify(colorGids),
          type: "list.metaobject_reference"
        }
      };

      const response = await this.rateLimitedFetch(
        `${this.baseUrl}/products/${numericId}/metafields.json`,
        {
          method: "POST",
          headers: this.headers,
          body: JSON.stringify(payload)
        }
      );

      return response.ok;
    }
  }

  async deleteUpsellMetafield(productId: string): Promise<boolean> {
    try {
      const metafields = await this.getProductMetafields(parseInt(productId));
      const upsellMetafield = metafields.find(m => 
        m.namespace === 'custom' && m.key === 'upsell_collection'
      );

      if (!upsellMetafield) {
        return true;
      }

      const response = await this.rateLimitedFetch(
        `${this.baseUrl}/products/${productId}/metafields/${upsellMetafield.id}.json`,
        {
          method: "DELETE",
          headers: this.headers
        }
      );

      return response.ok;
    } catch (error) {
      console.error(`Failed to delete metafield for product ${productId}:`, error);
      return false;
    }
  }

  extractModelTag(tags: string): string | null {
    const tagList = tags.split(",").map(tag => tag.trim());
    
    const hasStrap = tagList.some(t => t.toLowerCase().includes("strap"));
    if (!hasStrap) {
      return null;
    }

    // Check for UNIVERSAL-* tags first (special case)
    const universalTag = tagList.find(t => t.toUpperCase().startsWith("UNIVERSAL-"));
    if (universalTag) {
      return "UNIVERSAL"; // Normalize all UNIVERSAL-* variants to just UNIVERSAL
    }

    // First, try to find a SPECIFIC model tag (not a brand tag)
    for (const tag of tagList) {
      const tagUpper = tag.toUpperCase();
      if (this.validModelTags.has(tagUpper) && !ShopifyService.BRAND_TAGS.has(tagUpper)) {
        return tagUpper; // Return the specific model tag
      }
    }

    // If no specific tag found, check for brand tags as fallback
    for (const tag of tagList) {
      const tagUpper = tag.toUpperCase();
      if (this.validModelTags.has(tagUpper) && ShopifyService.BRAND_TAGS.has(tagUpper)) {
        return tagUpper; // Return brand tag only if no specific tag exists
      }
    }
    
    return null;
  }

  // Count how many valid model tags a product has (excluding brand tags)
  countModelTags(tags: string): number {
    const tagList = tags.split(",").map(tag => tag.trim());
    
    const hasStrap = tagList.some(t => t.toLowerCase().includes("strap"));
    if (!hasStrap) {
      return 0;
    }

    // Check for UNIVERSAL-* tags - treat all variants as ONE tag
    const hasUniversal = tagList.some(t => t.toUpperCase().startsWith("UNIVERSAL-"));
    if (hasUniversal) {
      return 1; // UNIVERSAL counts as 1 tag
    }
    
    // Count ONLY specific model tags (exclude brand tags)
    let count = 0;
    for (const tag of tagList) {
      const tagUpper = tag.toUpperCase();
      if (this.validModelTags.has(tagUpper) && !ShopifyService.BRAND_TAGS.has(tagUpper)) {
        count++;
      }
    }
    
    return count;
  }

  hasUpsellMetafield(metafields: ShopifyMetafield[]): boolean {
    return metafields.some(mf => 
      mf.namespace === "custom" && mf.key === "upsell_collection"
    );
  }

  isStrapProduct(tags: string): boolean {
    return tags.toLowerCase().includes("strap");
  }
}
