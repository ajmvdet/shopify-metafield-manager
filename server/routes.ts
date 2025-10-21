import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { ShopifyService } from "./services/shopify";
import { TagMappingService } from "./services/tagMappings";
import { modeManager } from "./services/modeManager";
import { 
  insertShopifyConfigSchema, 
  insertTagMappingSchema,
  updateTagMappingSchema,
  insertColorMappingSchema,
  type ConnectionStatus,
  type ScanStatusResponse,
  type ActivityLogEntry,
  type MissingMapping,
  type AppMode
} from "@shared/schema";

export async function registerRoutes(app: Express): Promise<Server> {
  
  // Mode management routes
  app.get("/api/mode", async (req, res) => {
    res.json(modeManager.getStatus());
  });
  
  app.post("/api/mode", async (req, res) => {
    try {
      const { mode } = req.body as { mode: AppMode };
      if (!mode || (mode !== 'upsell' && mode !== 'color')) {
        return res.status(400).json({ error: "Invalid mode. Must be 'upsell' or 'color'" });
      }
      modeManager.setMode(mode);
      res.json(modeManager.getStatus());
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Failed to switch mode" });
    }
  });
  
  // Get connection status
  app.get("/api/connection-status", async (req, res) => {
    try {
      const config = await storage.getShopifyConfig();
      
      if (!config) {
        return res.json({ 
          connected: false, 
          error: "No Shopify configuration found" 
        } as ConnectionStatus);
      }

      const shopify = new ShopifyService(config, []);
      const testResult = await shopify.testConnection();
      
      if (testResult.success) {
        return res.json({
          connected: true,
          domain: config.domain,
          lastSync: "Connected"
        } as ConnectionStatus);
      } else {
        return res.json({
          connected: false,
          domain: config.domain,
          error: testResult.error
        } as ConnectionStatus);
      }
    } catch (error) {
      res.status(500).json({ 
        connected: false, 
        error: error instanceof Error ? error.message : "Unknown error" 
      } as ConnectionStatus);
    }
  });

  // Test Shopify connection
  app.post("/api/test-connection", async (req, res) => {
    try {
      const validatedData = insertShopifyConfigSchema.parse(req.body);
      const testConfig = {
        id: '',
        ...validatedData,
        createdAt: null,
        updatedAt: null
      };
      const shopify = new ShopifyService(testConfig, []);
      const result = await shopify.testConnection();
      
      if (result.success) {
        await storage.createOrUpdateShopifyConfig(validatedData);
      }
      
      res.json(result);
    } catch (error) {
      res.status(400).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Validation failed" 
      });
    }
  });

  // Debug product endpoint
  app.get("/api/debug-product/:productId", async (req, res) => {
    try {
      const config = await storage.getShopifyConfig();
      if (!config) {
        return res.status(400).json({ error: "No Shopify configuration found" });
      }

      const mappings = await storage.getAllTagMappings();
      const validModelTags = mappings.flatMap(m => m.modelTags);
      const shopify = new ShopifyService(config, validModelTags);
      
      const productId = req.params.productId;
      const url = `https://${config.domain}/admin/api/2023-07/products/${productId}.json`;
      
      const response = await fetch(url, {
        headers: {
          'X-Shopify-Access-Token': config.accessToken,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        return res.status(response.status).json({ error: `Shopify API error: ${response.statusText}` });
      }

      const data = await response.json();
      const product = data.product;

      // Ensure tags is a string (Shopify sometimes returns it as string, sometimes as array)
      const tagsString = Array.isArray(product.tags) ? product.tags.join(", ") : (product.tags || "");

      // Analyze the product
      const analysis: any = {
        productId: product.id,
        title: product.title,
        tags: tagsString,
        tagsType: typeof product.tags,
        isEligibleForUpsell: shopify.isEligibleForUpsell(tagsString),
        isStrapProduct: shopify.isStrapProduct(tagsString),
        hasAccessoryTag: shopify.hasAccessoryTag(tagsString),
        hasToolkitRequiredTag: shopify.hasToolkitRequiredTag(tagsString),
        modelTagCount: 0,
        modelTag: null,
        collectionGid: null,
        reason: ""
      };

      if (analysis.isStrapProduct) {
        analysis.modelTagCount = shopify.countModelTags(tagsString);
        
        if (analysis.modelTagCount > 1) {
          analysis.reason = "Product has MULTIPLE model tags - SKIPPED to prevent incorrect collection assignment";
        } else if (analysis.modelTagCount === 1) {
          analysis.modelTag = shopify.extractModelTag(tagsString);
          if (analysis.modelTag) {
            const mappingService = new TagMappingService(mappings);
            analysis.collectionGid = mappingService.getCollectionGid(analysis.modelTag);
            if (!analysis.collectionGid) {
              analysis.reason = `Model tag "${analysis.modelTag}" found but NO MAPPING exists`;
            } else {
              analysis.reason = `Model tag "${analysis.modelTag}" mapped to collection ${analysis.collectionGid}`;
            }
          }
        } else {
          analysis.reason = "STRAP product with NO model tags - would be skipped unless has ACCESSORY/TOOLKIT";
        }
      } else if (!analysis.isEligibleForUpsell) {
        analysis.reason = "Product does NOT have STRAP or ACCESSORY tag - NOT eligible for upsell";
      }

      res.json(analysis);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Debug failed" });
    }
  });

  // Get product stats
  app.get("/api/stats", async (req, res) => {
    try {
      const stats = await storage.getProductStats();
      
      if (!stats) {
        return res.json({
          totalProducts: 0,
          strapProducts: 0,
          withMetafields: 0,
          missingMetafields: 0
        });
      }
      
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get tag mappings
  app.get("/api/mappings", async (req, res) => {
    try {
      const mappings = await storage.getAllTagMappings();
      res.json(mappings);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Add tag mapping
  app.post("/api/mappings", async (req, res) => {
    try {
      const validatedData = insertTagMappingSchema.parse(req.body);
      const mapping = await storage.createTagMapping(validatedData);
      res.json(mapping);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Validation failed" });
    }
  });

  // Update tag mapping
  app.put("/api/mappings/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const validatedData = updateTagMappingSchema.parse(req.body);
      
      const mapping = await storage.updateTagMapping(id, validatedData);
      res.json(mapping);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Update failed" });
    }
  });

  // Delete tag mapping
  app.delete("/api/mappings/:id", async (req, res) => {
    try {
      const { id } = req.params;
      await storage.deleteTagMapping(id);
      res.json({ success: true });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Delete failed" });
    }
  });

  // Bulk replace mappings
  app.post("/api/mappings/bulk-replace", async (req, res) => {
    try {
      const { mappings } = req.body;
      
      if (!Array.isArray(mappings)) {
        return res.status(400).json({ error: "Mappings must be an array" });
      }
      
      for (const mapping of mappings) {
        if (!mapping.tag || !mapping.gid) {
          return res.status(400).json({ error: "Each mapping must have tag and gid properties" });
        }
      }
      
      const result = await storage.bulkReplaceMappings(mappings);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Bulk replace failed" });
    }
  });

  // Color Mappings API Routes
  app.get("/api/color-mappings", async (req, res) => {
    try {
      const mappings = await storage.getAllColorMappings();
      res.json(mappings);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  app.post("/api/color-mappings", async (req, res) => {
    try {
      const validated = insertColorMappingSchema.parse(req.body);
      const mapping = await storage.createColorMapping(validated);
      res.json(mapping);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Create failed" });
    }
  });

  app.patch("/api/color-mappings/:id", async (req, res) => {
    try {
      const validated = insertColorMappingSchema.partial().parse(req.body);
      const updated = await storage.updateColorMapping(req.params.id, validated);
      res.json(updated);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Update failed" });
    }
  });

  app.delete("/api/color-mappings/:id", async (req, res) => {
    try {
      await storage.deleteColorMapping(req.params.id);
      res.json({ success: true });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Delete failed" });
    }
  });

  // Start product scan (upsell mode)
  app.post("/api/scan", async (req, res) => {
    try {
      // Check mode and scanning status
      if (modeManager.isScanning()) {
        return res.status(409).json({ error: "A scan is already running. Please wait for it to complete." });
      }
      
      const { isDryRun = false, scanMode = "all", specificTag: rawSpecificTag, createdAfter: rawCreatedAfter, resumeScanId } = req.body;
      
      const config = await storage.getShopifyConfig();
      if (!config) {
        return res.status(400).json({ error: "No Shopify configuration found" });
      }

      let scanResult;
      let finalIsDryRun = isDryRun;
      let finalScanMode = scanMode;
      let finalSpecificTag: string | undefined;
      let finalCreatedAfter: Date | undefined;

      // Resume existing scan or create new one
      if (resumeScanId) {
        const existingScan = await storage.getScanResult(resumeScanId);
        if (!existingScan) {
          return res.status(404).json({ error: "Resume scan not found" });
        }
        if (existingScan.status !== 'cancelled') {
          return res.status(400).json({ error: "Can only resume cancelled scans" });
        }
        
        // Use the ORIGINAL scan configuration, not the new request values
        finalIsDryRun = existingScan.isDryRun ?? false;
        finalScanMode = existingScan.scanMode ?? "all";
        finalSpecificTag = existingScan.specificTag ?? undefined;
        finalCreatedAfter = existingScan.createdAfter ? new Date(existingScan.createdAfter) : undefined;
        
        // Update existing scan to running status
        scanResult = await storage.updateScanResult(resumeScanId, {
          status: "running"
        });
        scanResult = { ...existingScan, ...scanResult, id: resumeScanId };
      } else {
        // Validate and normalize specific tag for new scans
        if (scanMode === "specific") {
          const trimmedTag = rawSpecificTag?.trim();
          if (!trimmedTag) {
            return res.status(400).json({ error: "Specific tag is required for specific tag scan mode" });
          }
          finalSpecificTag = trimmedTag.toUpperCase();
        }

        // Parse createdAfter date if provided
        if (rawCreatedAfter) {
          finalCreatedAfter = new Date(rawCreatedAfter);
          if (isNaN(finalCreatedAfter.getTime())) {
            return res.status(400).json({ error: "Invalid date format for createdAfter" });
          }
        }

        // Create initial scan result
        scanResult = await storage.createScanResult({
          status: "running",
          scanType: "upsell",
          isDryRun,
          scanMode,
          specificTag: finalSpecificTag,
          createdAfter: finalCreatedAfter,
          totalProducts: 0,
          processedProducts: 0,
          createdMetafields: 0,
          skippedProducts: 0,
          missingMappings: 0,
          activityLog: []
        });
      }

      // Register scan with mode manager
      try {
        modeManager.startScan(scanResult.id, 'upsell');
      } catch (error) {
        return res.status(409).json({ error: error instanceof Error ? error.message : "Cannot start scan" });
      }

      // Start scan in background with the final configuration
      const resumeDesc = resumeScanId ? " (resuming)" : "";
      const modeDesc = finalScanMode !== "all" ? ` with mode ${finalScanMode}` : "";
      const dateDesc = finalCreatedAfter ? ` (created after ${finalCreatedAfter.toISOString()})` : '';
      console.log(`Starting background scan ${scanResult.id}${resumeDesc}${modeDesc}${dateDesc}`);
      runProductScan(scanResult.id, config, finalIsDryRun, finalScanMode, finalSpecificTag, finalCreatedAfter).catch(error => {
        console.error("Scan error:", error);
      });
      
      res.json({ scanId: scanResult.id, status: "started" });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Scan failed to start" });
    }
  });

  // Start color scan
  app.post("/api/color-scan", async (req, res) => {
    try {
      // Check mode and scanning status
      if (modeManager.isScanning()) {
        return res.status(409).json({ error: "A scan is already running. Please wait for it to complete." });
      }
      
      const { isDryRun = false, skipExisting = false, createdAfter: rawCreatedAfter, resumeScanId } = req.body;
      
      const config = await storage.getShopifyConfig();
      if (!config) {
        return res.status(400).json({ error: "No Shopify configuration found" });
      }

      // Parse createdAfter date if provided
      let createdAfter: Date | undefined;
      if (rawCreatedAfter) {
        createdAfter = new Date(rawCreatedAfter);
        if (isNaN(createdAfter.getTime())) {
          return res.status(400).json({ error: "Invalid date format for createdAfter" });
        }
      }

      let scanResult;
      let finalIsDryRun = isDryRun;
      let finalSkipExisting = skipExisting;
      let finalCreatedAfter = createdAfter;
      
      // Resume existing scan or create new one
      if (resumeScanId) {
        const existingScan = await storage.getScanResult(resumeScanId);
        if (!existingScan) {
          return res.status(404).json({ error: "Resume scan not found" });
        }
        if (existingScan.status !== 'cancelled') {
          return res.status(400).json({ error: "Can only resume cancelled scans" });
        }
        
        // Use the ORIGINAL scan configuration, not the new request values
        finalIsDryRun = existingScan.isDryRun ?? false;
        finalSkipExisting = existingScan.skipExisting ?? false;
        finalCreatedAfter = existingScan.createdAfter ? new Date(existingScan.createdAfter) : undefined;
        
        // Update existing scan to running status
        scanResult = await storage.updateScanResult(resumeScanId, {
          status: "running"
        });
        scanResult = { ...existingScan, ...scanResult, id: resumeScanId };
      } else {
        // Create initial scan result
        scanResult = await storage.createScanResult({
          status: "running",
          scanType: "color",
          isDryRun,
          skipExisting,
          createdAfter,
          totalProducts: 0,
          processedProducts: 0,
          createdMetafields: 0,
          skippedProducts: 0,
          missingMappings: 0,
          activityLog: []
        });
      }

      // Register scan with mode manager
      try {
        modeManager.startScan(scanResult.id, 'color');
      } catch (error) {
        return res.status(409).json({ error: error instanceof Error ? error.message : "Cannot start scan" });
      }

      // Start scan in background with the final configuration
      const resumeDesc = resumeScanId ? " (resuming)" : "";
      const modeDesc = finalSkipExisting ? " (skip existing)" : "";
      const dateDesc = finalCreatedAfter ? ` (created after ${finalCreatedAfter.toISOString()})` : '';
      console.log(`Starting background color scan ${scanResult.id}${resumeDesc}${modeDesc}${dateDesc}`);
      runColorScan(scanResult.id, config, finalIsDryRun, finalSkipExisting, finalCreatedAfter).catch(error => {
        console.error("Color scan error:", error);
      });
      
      res.json({ scanId: scanResult.id, status: resumeScanId ? "resumed" : "started" });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Scan failed to start" });
    }
  });

  // Check for cancelled scans that can be resumed
  app.get("/api/scan/check-resume", async (req, res) => {
    try {
      const scanType = req.query.scanType as string || 'color';
      const scans = await storage.getAllScanResults();
      
      // Find the most recent cancelled scan of the specified type
      const cancelledScan = scans
        .filter(scan => scan.scanType === scanType && scan.status === 'cancelled' && scan.processedProductIds && scan.processedProductIds.length > 0)
        .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime())
        [0];
      
      if (cancelledScan) {
        res.json({
          canResume: true,
          scanId: cancelledScan.id,
          processedCount: cancelledScan.processedProductIds?.length || 0,
          totalProducts: cancelledScan.totalProducts,
          startedAt: cancelledScan.startedAt,
          isDryRun: cancelledScan.isDryRun,
          skipExisting: cancelledScan.skipExisting,
          createdAfter: cancelledScan.createdAfter
        });
      } else {
        res.json({ canResume: false });
      }
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get scan results
  app.get("/api/scan/current", async (req, res) => {
    try {
      const scanResult = await storage.getCurrentScanResult();
      
      if (!scanResult) {
        const idleResponse: ScanStatusResponse = {
          status: "idle",
          totalProducts: 0,
          processedProducts: 0,
          createdMetafields: 0,
          skippedProducts: 0,
          missingMappings: 0,
          activityLog: []
        };
        return res.json(idleResponse);
      }
      
      res.json(scanResult as ScanStatusResponse);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get missing mappings
  app.get("/api/missing-mappings", async (req, res) => {
    try {
      const missingMappings = await storage.getMissingMappings();
      res.json(missingMappings);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get historical missing mappings from past scans
  app.get("/api/missing-mappings/history", async (req, res) => {
    try {
      const scans = await storage.getAllScanResults();
      
      const historicalMappings = new Map<string, { modelTag: string; lastSeen: Date; scanIds: Set<string> }>();
      
      for (const scan of scans) {
        if (scan.activityLog && Array.isArray(scan.activityLog)) {
          const tagsInThisScan = new Set<string>();
          
          for (const logEntry of scan.activityLog) {
            if (logEntry.type === "warning" && logEntry.message && 
                typeof logEntry.message === "string" && logEntry.message.includes("Missing UPSELL-")) {
              const match = logEntry.message.match(/Missing UPSELL-([A-Z0-9\-]+) mapping/);
              if (match && match[1]) {
                tagsInThisScan.add(match[1]);
              }
            }
          }
          
          Array.from(tagsInThisScan).forEach(modelTag => {
            const existing = historicalMappings.get(modelTag);
            const scanDate = scan.completedAt || scan.startedAt || new Date();
            
            if (!existing) {
              historicalMappings.set(modelTag, {
                modelTag,
                lastSeen: scanDate,
                scanIds: new Set([scan.id])
              });
            } else {
              existing.scanIds.add(scan.id);
              if (new Date(scanDate) > new Date(existing.lastSeen)) {
                existing.lastSeen = scanDate;
              }
            }
          });
        }
      }
      
      const result = Array.from(historicalMappings.values())
        .map(item => ({
          modelTag: item.modelTag,
          lastSeen: item.lastSeen,
          scanCount: item.scanIds.size
        }))
        .sort((a, b) => 
          new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime()
        );
      
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get all scan history
  app.get("/api/scans", async (req, res) => {
    try {
      const scans = await storage.getAllScanResults();
      res.json(scans);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Get specific scan with product changes
  app.get("/api/scans/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const scan = await storage.getScanResult(id);
      
      if (!scan) {
        return res.status(404).json({ error: "Scan not found" });
      }
      
      const changes = await storage.getProductChangesForScan(id);
      res.json({ ...scan, productChanges: changes });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
    }
  });

  // Revert a scan
  // Get revert operation status
  app.get("/api/scans/:id/revert/status", async (req, res) => {
    try {
      const { id } = req.params;
      const operation = await storage.getRevertOperation(id);
      
      if (!operation) {
        return res.status(404).json({ error: "No revert operation found for this scan" });
      }
      
      res.json(operation);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Failed to get revert status" });
    }
  });

  // Cancel a stuck revert operation
  app.post("/api/scans/:id/revert/cancel", async (req, res) => {
    try {
      const { id } = req.params;
      const operation = await storage.getRevertOperation(id);
      
      if (!operation) {
        return res.status(404).json({ error: "No revert operation found for this scan" });
      }

      // Mark as cancelled
      await storage.updateRevertOperation(operation.id, {
        status: "cancelled",
        completedAt: new Date(),
      });

      res.json({ success: true, message: "Revert operation cancelled" });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Cancel failed" });
    }
  });

  // Start revert operation (runs in background)
  app.post("/api/scans/:id/revert", async (req, res) => {
    try {
      const { id } = req.params;
      const config = await storage.getShopifyConfig();
      
      if (!config) {
        return res.status(400).json({ error: "Shopify not configured" });
      }

      const scan = await storage.getScanResult(id);
      if (!scan) {
        return res.status(404).json({ error: "Scan not found" });
      }

      if (scan.isDryRun) {
        return res.status(400).json({ error: "Cannot revert a dry run scan" });
      }

      const changes = await storage.getProductChangesForScan(id);
      
      if (changes.length === 0) {
        return res.status(400).json({ error: "No changes to revert" });
      }

      // Check if revert is already running for this scan
      const existingOp = await storage.getRevertOperation(id);
      if (existingOp && existingOp.status === "running") {
        return res.status(400).json({ error: "Revert already in progress for this scan" });
      }

      // Create revert operation to track progress
      const operation = await storage.createRevertOperation({
        scanId: id,
        status: "running",
        totalChanges: changes.length,
        processedChanges: 0,
        revertedChanges: 0,
        failedChanges: 0,
      });

      // Start background revert
      runRevert(operation.id, id, config).catch(error => {
        console.error(`Revert operation ${operation.id} failed:`, error);
      });

      res.json({ 
        success: true, 
        operationId: operation.id,
        message: "Revert started in background" 
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Revert failed" });
    }
  });

  // Background revert function
  async function runRevert(operationId: string, scanId: string, config: any) {
    try {
      const changes = await storage.getProductChangesForScan(scanId);
      
      // Initialize Shopify service
      const tagMappings = await storage.getAllTagMappings();
      const validModelTags = tagMappings.flatMap(m => m.modelTags);
      const shopify = new ShopifyService(config, validModelTags);

      let reverted = 0;
      let failed = 0;
      let processed = 0;

      // Revert each product change
      for (const change of changes) {
        try {
          // Parse values - they might be JSON arrays or single values
          let originalCollections: string[] = [];
          let newCollections: string[] = [];

          if (change.originalValue) {
            try {
              // Try to parse as JSON array
              originalCollections = JSON.parse(change.originalValue);
            } catch {
              // Fall back to single value
              originalCollections = [change.originalValue];
            }
          }

          if (change.newValue) {
            try {
              // Try to parse as JSON array
              newCollections = JSON.parse(change.newValue);
            } catch {
              // Fall back to single value
              newCollections = [change.newValue];
            }
          }

          if (change.newValue === null) {
            // We REMOVED a metafield, so restore the original value
            if (change.originalValue !== null) {
              const success = originalCollections.length === 1
                ? await shopify.createUpsellMetafield(parseInt(change.productId), originalCollections[0])
                : await shopify.createUpsellMetafieldArray(parseInt(change.productId), originalCollections);
              
              if (success) {
                reverted++;
              } else {
                failed++;
              }
            } else {
              // Both were null, nothing to do
              reverted++;
            }
          } else if (change.originalValue === null) {
            // Product didn't have a metafield before, so delete the one we added
            const success = await shopify.deleteUpsellMetafield(change.productId);
            if (success) {
              reverted++;
            } else {
              failed++;
            }
          } else {
            // Product had a different value, restore it using UPDATE (safer)
            // First get the current metafield to get its ID
            const metafields = await shopify.getProductMetafields(parseInt(change.productId));
            const currentMetafield = metafields.find((m: any) => 
              m.namespace === 'custom' && m.key === 'upsell_collection'
            );
            
            if (currentMetafield && currentMetafield.id) {
              // Update existing metafield to original value(s)
              const success = originalCollections.length === 1
                ? await shopify.updateUpsellMetafield(currentMetafield.id, parseInt(change.productId), originalCollections[0])
                : await shopify.updateUpsellMetafieldArray(currentMetafield.id, parseInt(change.productId), originalCollections);
              
              if (success) {
                reverted++;
              } else {
                failed++;
              }
            } else {
              // Metafield was deleted somehow, recreate it
              const success = originalCollections.length === 1
                ? await shopify.createUpsellMetafield(parseInt(change.productId), originalCollections[0])
                : await shopify.createUpsellMetafieldArray(parseInt(change.productId), originalCollections);
              
              if (success) {
                reverted++;
              } else {
                failed++;
              }
            }
          }
        } catch (error) {
          console.error(`Failed to revert product ${change.productId}:`, error);
          failed++;
        }

        processed++;

        // Update progress every 10 items or at the end
        if (processed % 10 === 0 || processed === changes.length) {
          await storage.updateRevertOperation(operationId, {
            processedChanges: processed,
            revertedChanges: reverted,
            failedChanges: failed,
          });
        }
      }

      // Mark as completed
      await storage.updateRevertOperation(operationId, {
        status: "completed",
        processedChanges: processed,
        revertedChanges: reverted,
        failedChanges: failed,
        completedAt: new Date(),
      });

      console.log(`Revert operation ${operationId} completed: ${reverted} reverted, ${failed} failed`);
    } catch (error) {
      console.error(`Revert operation ${operationId} failed:`, error);
      await storage.updateRevertOperation(operationId, {
        status: "error",
        completedAt: new Date(),
      });
    }
  }

  const httpServer = createServer(app);

  // Track active scans that can be cancelled
  const activeScanCancellations = new Set<string>();

  // Stop/cancel a running scan
  app.post("/api/scan/stop", async (req, res) => {
    try {
      const currentScan = await storage.getCurrentScanResult();
      
      if (!currentScan || currentScan.status !== "running") {
        return res.status(400).json({ error: "No active scan to stop" });
      }

      // Mark this scan for cancellation
      activeScanCancellations.add(currentScan.id);
      
      console.log(`[SCAN ${currentScan.id}] Stop requested by user`);
      
      // Add log entry to scan activity log
      const updatedLog = [
        ...(currentScan.activityLog || []),
        {
          timestamp: new Date().toISOString(),
          type: "warning" as const,
          message: "Stop requested - scan will halt after current batch"
        }
      ];
      
      await storage.updateScanResult(currentScan.id, {
        activityLog: updatedLog.slice(-50)
      });
      
      res.json({ 
        success: true, 
        message: "Scan stop requested. It will stop after the current batch." 
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "Stop failed" });
    }
  });

  // Process a batch of products with controlled concurrency
  async function processProductBatch(
    products: any[], 
    shopify: ShopifyService, 
    mappingService: TagMappingService,
    isDryRun: boolean,
    scanMode: string,
    scanId: string,
    stats: { processedProducts: number; createdMetafields: number; skippedProducts: number },
    missingTags: Map<string, number>,
    activityLog: ActivityLogEntry[],
    allModelCollectionGids: Set<string>
  ) {

    const concurrency = 3;
    const batches: any[][] = [];
    for (let i = 0; i < products.length; i += concurrency) {
      batches.push(products.slice(i, i + concurrency));
    }

    for (const batch of batches) {
      // Check for cancellation before processing each batch
      if (activeScanCancellations.has(scanId)) {
        break;
      }
      
      await Promise.all(batch.map(async (product) => {
        // Check if product is eligible for upsell (has STRAP or ACCESSORY tag)
        if (!shopify.isEligibleForUpsell(product.tags)) {
          stats.processedProducts++;
          return;
        }

        const isStrapProduct = shopify.isStrapProduct(product.tags);
        const isAccessoryProduct = shopify.hasAccessoryTag(product.tags);
        
        let collectionGid: string | undefined = undefined;
        
        // For STRAP products, extract model tag and get collection mapping
        if (isStrapProduct) {
          // Count how many model tags this product has
          const modelTagCount = shopify.countModelTags(product.tags);
          
          // If product has MULTIPLE model tags, SKIP it entirely (don't modify)
          if (modelTagCount > 1) {
            stats.skippedProducts++;
            stats.processedProducts++;
            return;
          }

          // Product has exactly 1 model tag - get the collection
          if (modelTagCount === 1) {
            const modelTag = shopify.extractModelTag(product.tags);
            if (modelTag) {
              collectionGid = mappingService.getCollectionGid(modelTag);
              if (!collectionGid) {
                const count = missingTags.get(modelTag) || 0;
                missingTags.set(modelTag, count + 1);
                activityLog.push({
                  timestamp: new Date().toISOString(),
                  type: "warning",
                  message: `Missing UPSELL-${modelTag} mapping for product #${product.id} (${product.title})`
                });
                // If STRAP-only (no ACCESSORY/TOOLKIT), skip to avoid deleting existing collections
                if (!isAccessoryProduct && !shopify.hasToolkitRequiredTag(product.tags)) {
                  stats.processedProducts++;
                  return;
                }
              }
            }
          } else if (modelTagCount === 0) {
            // STRAP product with NO model tag - skip if no ACCESSORY/TOOLKIT to add
            if (!isAccessoryProduct && !shopify.hasToolkitRequiredTag(product.tags)) {
              stats.processedProducts++;
              return;
            }
          }
        }

        // Get existing metafield and collections
        const metafields = await shopify.getProductMetafields(product.id);
        const existingUpsellMetafield = metafields.find((m: any) => 
          m.namespace === 'custom' && m.key === 'upsell_collection'
        );
        
        const existingMetafieldId = existingUpsellMetafield?.id ?? null;
        const existingCollections = existingUpsellMetafield 
          ? shopify.normalizeMetafieldValueAsArray(existingUpsellMetafield.value)
          : [];

        // Build new collection array with ADD logic
        let newCollections: string[] = [];
        
        // 1. Keep existing collections based on whether we have a valid model collection to replace
        for (const col of existingCollections) {
          // Check if this collection GID is in our model mappings
          if (allModelCollectionGids.has(col)) {
            // This is a model-specific upsell
            if (collectionGid) {
              // We have a new model collection - keep only if it's the CORRECT one
              if (col === collectionGid) {
                newCollections.push(col);
              }
              // Wrong model upsells are filtered out (not added to newCollections)
            } else {
              // No model collection found - PRESERVE existing model-specific collections
              newCollections.push(col);
            }
          } else {
            // Not a model-specific upsell, keep it (like TOOLKIT or other manually-added collections)
            newCollections.push(col);
          }
        }

        // 2. Add the correct model-specific upsell if not already present (only if we found one)
        if (collectionGid && !newCollections.includes(collectionGid)) {
          newCollections.push(collectionGid);
        }

        // 3. Add TOOLKIT collection if TOOLKITREQUIRED tag exists
        const toolkitGid = "gid://shopify/Collection/646088294783";
        if (shopify.hasToolkitRequiredTag(product.tags) && !newCollections.includes(toolkitGid)) {
          newCollections.push(toolkitGid);
        }

        // 4. Add UNIVERSAL collection if ACCESSORY tag exists
        const universalGid = "gid://shopify/Collection/677601149311";
        if (shopify.hasAccessoryTag(product.tags) && !newCollections.includes(universalGid)) {
          newCollections.push(universalGid);
        }

        // De-duplicate and sort for consistent results
        newCollections = Array.from(new Set(newCollections)).sort();

        // VERIFICATION: Check if product already has the correct upsell collection
        // Every product is verified by building what it SHOULD have (newCollections)
        // and comparing to what it currently HAS (existingCollections)
        // If they match, product is already correct - skip Shopify API call
        // If they differ (including from previous incorrect scans), we'll update it
        const collectionsChanged = JSON.stringify(existingCollections.sort()) !== JSON.stringify(newCollections);
        
        if (!collectionsChanged) {
          stats.skippedProducts++;
          stats.processedProducts++;
          return;
        }

        // Update the metafield
        if (!isDryRun) {
          let success = false;
          
          try {
            if (existingMetafieldId !== null) {
              // Update existing metafield
              success = await shopify.updateUpsellMetafieldArray(existingMetafieldId, product.id, newCollections);
            } else {
              // Create new metafield
              success = await shopify.createUpsellMetafieldArray(product.id, newCollections);
            }
            
            if (success) {
              // Record the change for revert (store as JSON strings)
              await storage.recordProductChange({
                scanId: scanId,
                productId: product.id.toString(),
                productTitle: product.title,
                originalValue: existingCollections.length > 0 ? JSON.stringify(existingCollections) : null,
                newValue: JSON.stringify(newCollections)
              });
              
              stats.createdMetafields++;
              const action = existingCollections.length > 0 ? "Updated" : "Added";
              activityLog.push({
                timestamp: new Date().toISOString(),
                type: "success",
                message: `${action} metafield for product #${product.id} (${product.title}): ${newCollections.length} collections`
              });
            } else {
              activityLog.push({
                timestamp: new Date().toISOString(),
                type: "warning",
                message: `Failed to update product #${product.id} (${product.title})`
              });
            }
          } catch (error) {
            console.error(`Error updating product ${product.id}:`, error);
            activityLog.push({
              timestamp: new Date().toISOString(),
              type: "warning",
              message: `Error updating product #${product.id}: ${error instanceof Error ? error.message : 'Unknown error'}`
            });
          }
        } else {
          stats.createdMetafields++;
          const action = existingCollections.length > 0 ? "update" : "add";
          activityLog.push({
            timestamp: new Date().toISOString(),
            type: "info",
            message: `[DRY RUN] Would ${action} metafield for product #${product.id} (${product.title}): ${newCollections.length} collections`
          });
        }

        stats.processedProducts++;
      }));
    }
  }

  // Background scan function
  async function runProductScan(scanId: string, config: any, isDryRun: boolean, scanMode: string, specificTag?: string, createdAfter?: Date) {
    try {
      console.log(`[SCAN ${scanId}] Starting scan - mode: ${scanMode}, tag: ${specificTag}, dryRun: ${isDryRun}${createdAfter ? `, createdAfter: ${createdAfter.toISOString()}` : ''}`);
      const tagMappings = await storage.getAllTagMappings();
      const validModelTags = tagMappings.flatMap(m => m.modelTags);
      const shopify = new ShopifyService(config, validModelTags);
      const mappingService = new TagMappingService(tagMappings);
      
      // Build set of all model-specific collection GIDs once for entire scan (performance)
      const allModelCollectionGids = new Set(
        tagMappings.flatMap(m => m.modelTags.map(tag => mappingService.getCollectionGid(tag))).filter(Boolean) as string[]
      );
      
      await storage.updateScanResult(scanId, {
        totalProducts: 0,
        activityLog: [{
          timestamp: new Date().toISOString(),
          type: "info",
          message: `Starting scan${isDryRun ? " (dry run)" : ""}${createdAfter ? ` (products created after ${createdAfter.toLocaleDateString()})` : ''}...`
        }]
      });

      let totalProducts = 0;
      let totalFetched = 0;
      let strapProducts = 0;
      const missingTags = new Map<string, number>();
      const activityLog: ActivityLogEntry[] = [];
      let lastUpdate = Date.now();
      let pageNum = 0;

      const stats = { 
        processedProducts: 0, 
        createdMetafields: 0, 
        skippedProducts: 0 
      };

      console.log(`[SCAN ${scanId}] Starting to fetch and process products page by page...`);

      for await (const page of shopify.iterateProducts(createdAfter)) {
        // Check if scan was cancelled
        if (activeScanCancellations.has(scanId)) {
          console.log(`[SCAN ${scanId}] Cancellation detected, stopping scan...`);
          activityLog.push({
            timestamp: new Date().toISOString(),
            type: "warning",
            message: "Scan stopped by user"
          });
          break;
        }

        pageNum++;
        totalFetched += page.length;

        let targetProducts = page;
        if (scanMode === "strap" || scanMode === "specific") {
          targetProducts = page.filter(p => shopify.isStrapProduct(p.tags));
        }

        if (scanMode === "specific" && specificTag) {
          const beforeFilter = targetProducts.length;
          targetProducts = targetProducts.filter(p => {
            const modelTag = shopify.extractModelTag(p.tags);
            const matches = modelTag?.toUpperCase() === specificTag.toUpperCase();
            if (pageNum <= 2 && matches) {
              console.log(`[SCAN ${scanId}] Found match: product ${p.id}, tag: "${modelTag}", looking for: "${specificTag}"`);
            }
            return matches;
          });
          if (pageNum <= 5 && beforeFilter > 0) {
            console.log(`[SCAN ${scanId}] Page ${pageNum}: ${beforeFilter} strap products, ${targetProducts.length} matching "${specificTag}"`);
          }
        }

        totalProducts += targetProducts.length;
        strapProducts += page.filter(p => shopify.isStrapProduct(p.tags)).length;

        activityLog.push({
          timestamp: new Date().toISOString(),
          type: "info",
          message: `Fetched page ${pageNum} (${page.length} items), found ${targetProducts.length} targets, total ${totalFetched} fetched, ${totalProducts} targets`
        });

        await storage.updateScanResult(scanId, {
          totalProducts,
          activityLog: activityLog.slice(-50)
        });

        if (targetProducts.length > 0) {
          await processProductBatch(
            targetProducts, 
            shopify, 
            mappingService, 
            isDryRun, 
            scanMode,
            scanId,
            stats,
            missingTags, 
            activityLog,
            allModelCollectionGids
          );

          const now = Date.now();
          if (now - lastUpdate >= 2000 || stats.processedProducts % 10 === 0) {
            const currentMissingMappings = mappingService.generateMissingMappingsReport(missingTags);
            await storage.updateMissingMappings(currentMissingMappings);
            
            await storage.updateScanResult(scanId, {
              totalProducts,
              processedProducts: stats.processedProducts,
              createdMetafields: stats.createdMetafields,
              skippedProducts: stats.skippedProducts,
              missingMappings: missingTags.size,
              activityLog: activityLog.slice(-50)
            });
            lastUpdate = now;
          }
        }
      }

      console.log(`[SCAN ${scanId}] Finished fetching. Total: ${totalFetched} fetched, ${totalProducts} targets, ${stats.processedProducts} processed`);

      const missingMappings = mappingService.generateMissingMappingsReport(missingTags);
      await storage.updateMissingMappings(missingMappings);

      await storage.updateProductStats({
        totalProducts: totalFetched,
        strapProducts,
        withMetafields: strapProducts - missingTags.size,
        missingMetafields: missingTags.size
      });

      // Check if scan was cancelled
      const wasCancelled = activeScanCancellations.has(scanId);
      if (wasCancelled) {
        activeScanCancellations.delete(scanId);
      }

      await storage.updateScanResult(scanId, {
        status: wasCancelled ? "cancelled" : "completed",
        totalProducts,
        processedProducts: stats.processedProducts,
        createdMetafields: stats.createdMetafields,
        skippedProducts: stats.skippedProducts,
        missingMappings: missingTags.size,
        completedAt: new Date(),
        activityLog: [
          ...activityLog.slice(-45),
          {
            timestamp: new Date().toISOString(),
            type: wasCancelled ? "warning" : "success",
            message: wasCancelled 
              ? `Scan stopped: ${stats.createdMetafields} metafields ${isDryRun ? "would be " : ""}created, ${stats.skippedProducts} skipped before stopping`
              : `Scan completed: ${stats.createdMetafields} metafields ${isDryRun ? "would be " : ""}created, ${stats.skippedProducts} skipped, ${missingTags.size} missing mappings`
          }
        ]
      });

    } catch (error) {
      console.error(`[SCAN ${scanId}] Error:`, error);
      await storage.updateScanResult(scanId, {
        status: "error",
        activityLog: [{
          timestamp: new Date().toISOString(),
          type: "error",
          message: `Scan failed: ${error instanceof Error ? error.message : "Unknown error"}`
        }]
      });
    } finally {
      // Always cleanup the cancellation flag
      if (activeScanCancellations.has(scanId)) {
        activeScanCancellations.delete(scanId);
      }
      // Release the mode manager lock
      modeManager.endScan();
    }
  }

  async function runColorScan(scanId: string, config: any, isDryRun: boolean, skipExisting: boolean, createdAfter?: Date) {
    try {
      const skipDesc = skipExisting ? " (skip existing)" : "";
      const dateDesc = createdAfter ? `, createdAfter: ${createdAfter.toISOString()}` : '';
      console.log(`[COLOR SCAN ${scanId}] Starting scan - dryRun: ${isDryRun}${skipDesc}${dateDesc}`);
      const colorMappings = await storage.getAllColorMappings();
      const shopify = new ShopifyService(config, []);
      const { ColorMappingService } = await import('./services/colorMappings');
      const colorService = new ColorMappingService(colorMappings);
      
      const modeMessage = skipExisting ? " (skipping products with existing color metafields)" : "";
      const dateMessage = createdAfter ? ` (products created after ${createdAfter.toLocaleDateString()})` : '';
      await storage.updateScanResult(scanId, {
        totalProducts: 0,
        activityLog: [{
          timestamp: new Date().toISOString(),
          type: "info",
          message: `Starting color scan${isDryRun ? " (dry run)" : ""}${modeMessage}${dateMessage}...`
        }]
      });

      let totalProducts = 0;
      const missingColors = new Map<string, number>();
      const activityLog: ActivityLogEntry[] = [];
      let lastUpdate = Date.now();

      const stats = { 
        processedProducts: 0, 
        createdMetafields: 0, 
        skippedProducts: 0 
      };

      // Load already-processed product IDs for resume capability
      const scanResult = await storage.getScanResult(scanId);
      const processedProductIds = new Set<string>(scanResult?.processedProductIds || []);
      console.log(`[COLOR SCAN ${scanId}] Starting to fetch and process products... (${processedProductIds.size} already processed)`);

      for await (const page of shopify.iterateProducts(createdAfter)) {
        // Check if scan was cancelled
        if (activeScanCancellations.has(scanId)) {
          console.log(`[COLOR SCAN ${scanId}] Cancellation detected, stopping scan...`);
          activityLog.push({
            timestamp: new Date().toISOString(),
            type: "warning",
            message: "Scan stopped by user"
          });
          break;
        }

        totalProducts += page.length;

        // Process products in batches of 3 for better performance (like upsell scan)
        const concurrency = 3;
        const batches: any[][] = [];
        for (let i = 0; i < page.length; i += concurrency) {
          batches.push(page.slice(i, i + concurrency));
        }

        for (const batch of batches) {
          // Check for cancellation before processing each batch
          if (activeScanCancellations.has(scanId)) {
            break;
          }

          await Promise.all(batch.map(async (product) => {
            const productId = product.id.toString();
            
            // Skip if already processed (for resume capability)
            if (processedProductIds.has(productId)) {
              stats.skippedProducts++;
              return;
            }
            
            const colorNumbers = colorService.extractColorNumbers(product.tags);
            
            if (colorNumbers.length === 0) {
              stats.skippedProducts++;
              processedProductIds.add(productId);
              return;
            }

            const colorGids = colorService.getColorsForProduct(product.tags);
            
            if (colorGids.length === 0) {
              // No mapping found for this color code
              const colorCode = colorNumbers[0];
              missingColors.set(colorCode, (missingColors.get(colorCode) || 0) + 1);
              stats.skippedProducts++;
              processedProductIds.add(productId);
              return;
            }

            // Only fetch metafields when necessary (performance optimization)
            // - Always fetch if in skipExisting mode (to check if we should skip)
            // - Fetch if NOT dry run (for change tracking)
            // - Skip fetch if dry run and NOT in skipExisting mode (saves API calls)
            let existingColorMetafield: any = null;
            let originalValue: string | null = null;

            if (skipExisting || !isDryRun) {
              const productIdNum = typeof product.id === 'string' ? parseInt(product.id) : product.id;
              const metafields = await shopify.getProductMetafields(productIdNum);
              existingColorMetafield = metafields.find(m => 
                m.namespace === 'custom' && m.key === 'product_color_metaobject'
              );
              originalValue = existingColorMetafield?.value || null;

              // Skip if skipExisting mode is enabled and product already has a color metafield
              if (skipExisting && existingColorMetafield) {
                stats.skippedProducts++;
                processedProductIds.add(productId);
                return;
              }
            }

            // Update metafield
            stats.processedProducts++;
            if (!isDryRun) {
              const success = await shopify.updateColorMetafield(product.id.toString(), colorGids);
              
              if (success) {
                stats.createdMetafields++;
                
                // Record the change for revert capability
                await storage.recordProductChange({
                  scanId: scanId,
                  productId: product.id.toString(),
                  productTitle: product.title,
                  originalValue: typeof originalValue === 'string' ? originalValue : null,
                  newValue: JSON.stringify(colorGids)
                });
              }
            } else {
              stats.createdMetafields++;
            }
            
            // Mark product as processed for resume capability
            processedProductIds.add(productId);
          }));
        }

        // If we broke out of the batch loop due to cancellation, break the page loop too
        if (activeScanCancellations.has(scanId)) {
          break;
        }

        // Update scan progress periodically
        const now = Date.now();
        if (now - lastUpdate > 2000 || page.length === 0) {
          await storage.updateScanResult(scanId, {
            totalProducts,
            processedProducts: stats.processedProducts,
            createdMetafields: stats.createdMetafields,
            skippedProducts: stats.skippedProducts,
            missingMappings: missingColors.size,
            processedProductIds: Array.from(processedProductIds),
            activityLog: activityLog.slice(-50)
          });
          lastUpdate = now;
        }
      }

      console.log(`[COLOR SCAN ${scanId}] Finished. Total: ${totalProducts}, processed: ${stats.processedProducts}`);

      const wasCancelled = activeScanCancellations.has(scanId);
      if (wasCancelled) {
        activeScanCancellations.delete(scanId);
      }

      await storage.updateScanResult(scanId, {
        status: wasCancelled ? "cancelled" : "completed",
        totalProducts,
        processedProducts: stats.processedProducts,
        createdMetafields: stats.createdMetafields,
        skippedProducts: stats.skippedProducts,
        missingMappings: missingColors.size,
        processedProductIds: Array.from(processedProductIds),
        completedAt: new Date(),
        activityLog: [
          ...activityLog.slice(-45),
          {
            timestamp: new Date().toISOString(),
            type: wasCancelled ? "warning" : "success",
            message: wasCancelled 
              ? `Scan stopped: ${stats.createdMetafields} metafields ${isDryRun ? "would be " : ""}assigned, ${stats.skippedProducts} skipped`
              : `Scan completed: ${stats.createdMetafields} metafields ${isDryRun ? "would be " : ""}assigned, ${stats.skippedProducts} skipped, ${missingColors.size} missing color codes`
          }
        ]
      });

    } catch (error) {
      console.error(`[COLOR SCAN ${scanId}] Error:`, error);
      await storage.updateScanResult(scanId, {
        status: "error",
        activityLog: [{
          timestamp: new Date().toISOString(),
          type: "error",
          message: `Scan failed: ${error instanceof Error ? error.message : "Unknown error"}`
        }]
      });
    } finally {
      if (activeScanCancellations.has(scanId)) {
        activeScanCancellations.delete(scanId);
      }
      modeManager.endScan();
    }
  }

  return httpServer;
}
