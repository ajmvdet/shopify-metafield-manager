import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Shopify Configuration
export const shopifyConfig = pgTable("shopify_config", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  domain: text("domain").notNull(),
  accessToken: text("access_token").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Tag to GID Mappings
export const tagMappings = pgTable("tag_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  modelTags: text("model_tags").array().notNull(),
  collectionGid: text("collection_gid").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Color Mappings (variant numbers to color metaobjects)
export const colorMappings = pgTable("color_mappings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  colorName: text("color_name").notNull(),
  colorNumbers: text("color_numbers").array().notNull(),
  metaobjectGid: text("metaobject_gid").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Scan Results
export const scanResults = pgTable("scan_results", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").notNull(), // 'idle' | 'running' | 'completed' | 'cancelled' | 'error'
  scanType: text("scan_type").default('upsell'), // 'upsell' | 'color'
  totalProducts: integer("total_products").default(0),
  processedProducts: integer("processed_products").default(0),
  createdMetafields: integer("created_metafields").default(0),
  skippedProducts: integer("skipped_products").default(0),
  missingMappings: integer("missing_mappings").default(0),
  isDryRun: boolean("is_dry_run").default(false),
  skipExisting: boolean("skip_existing").default(false),
  scanMode: text("scan_mode"),
  specificTag: text("specific_tag"),
  createdAfter: timestamp("created_after"),
  processedProductIds: text("processed_product_ids").array().default([]),
  startedAt: timestamp("started_at").defaultNow(),
  completedAt: timestamp("completed_at"),
  activityLog: jsonb("activity_log").$type<Array<{
    timestamp: string;
    type: 'success' | 'warning' | 'info' | 'error';
    message: string;
  }>>().default([]),
});

// Product Stats
export const productStats = pgTable("product_stats", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  totalProducts: integer("total_products").default(0),
  strapProducts: integer("strap_products").default(0),
  withMetafields: integer("with_metafields").default(0),
  missingMetafields: integer("missing_metafields").default(0),
  lastUpdated: timestamp("last_updated").defaultNow(),
});

// Product Changes (for revert functionality)
export const productChanges = pgTable("product_changes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  scanId: varchar("scan_id").notNull(),
  productId: text("product_id").notNull(),
  productTitle: text("product_title"),
  originalValue: text("original_value"),
  newValue: text("new_value"),
  changedAt: timestamp("changed_at").defaultNow(),
});

// Revert Operations (for tracking revert progress)
export const revertOperations = pgTable("revert_operations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  scanId: varchar("scan_id").notNull(),
  status: text("status").notNull(), // 'running' | 'completed' | 'error'
  totalChanges: integer("total_changes").default(0),
  processedChanges: integer("processed_changes").default(0),
  revertedChanges: integer("reverted_changes").default(0),
  failedChanges: integer("failed_changes").default(0),
  startedAt: timestamp("started_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});

// Schemas
export const insertShopifyConfigSchema = createInsertSchema(shopifyConfig).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertTagMappingSchema = createInsertSchema(tagMappings).omit({
  id: true,
  createdAt: true,
});

export const insertColorMappingSchema = createInsertSchema(colorMappings).omit({
  id: true,
  createdAt: true,
});

export const insertScanResultSchema = createInsertSchema(scanResults).omit({
  id: true,
  startedAt: true,
  completedAt: true,
});

export const insertProductStatsSchema = createInsertSchema(productStats).omit({
  id: true,
  lastUpdated: true,
});

export const insertProductChangeSchema = createInsertSchema(productChanges).omit({
  id: true,
  changedAt: true,
});

export const insertRevertOperationSchema = createInsertSchema(revertOperations).omit({
  id: true,
  startedAt: true,
  completedAt: true,
});

// Types
export type ShopifyConfig = typeof shopifyConfig.$inferSelect;
export type InsertShopifyConfig = z.infer<typeof insertShopifyConfigSchema>;

export type TagMapping = typeof tagMappings.$inferSelect;
export type InsertTagMapping = z.infer<typeof insertTagMappingSchema>;

export type ColorMapping = typeof colorMappings.$inferSelect;
export type InsertColorMapping = z.infer<typeof insertColorMappingSchema>;

export type ScanResult = typeof scanResults.$inferSelect;
export type InsertScanResult = z.infer<typeof insertScanResultSchema>;

export type ProductStats = typeof productStats.$inferSelect;
export type InsertProductStats = z.infer<typeof insertProductStatsSchema>;

export type ProductChange = typeof productChanges.$inferSelect;
export type InsertProductChange = z.infer<typeof insertProductChangeSchema>;

export type RevertOperation = typeof revertOperations.$inferSelect;
export type InsertRevertOperation = z.infer<typeof insertRevertOperationSchema>;

// API Response Types
export type ConnectionStatus = {
  connected: boolean;
  domain?: string;
  lastSync?: string;
  error?: string;
};

export type ActivityLogEntry = {
  timestamp: string;
  type: 'success' | 'warning' | 'info' | 'error';
  message: string;
};

export type ScanStatusResponse = ScanResult | {
  status: 'idle';
  totalProducts: number;
  processedProducts: number;
  createdMetafields: number;
  skippedProducts: number;
  missingMappings: number;
  activityLog: ActivityLogEntry[];
};

export type MissingMapping = {
  modelTag: string;
  productCount: number;
  upsellTag: string;
};

export const updateTagMappingSchema = z.object({
  modelTags: z.array(z.string().min(1, "Model tag cannot be empty")).min(1, "At least one model tag is required"),
  collectionGid: z.string().min(1, "Collection GID is required")
});

// App mode for tracking which metafield editor is active
export type AppMode = 'upsell' | 'color';

export interface AppModeStatus {
  mode: AppMode;
  scanRunning: boolean;
  scanId?: string;
}

