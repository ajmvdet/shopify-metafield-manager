# Shopify Upsell Manager

## Overview

This is a full-stack web application for managing upsell metafields on Shopify products. The application allows users to configure Shopify store connections, create tag-to-collection mappings, scan products for model tags, and automatically assign upsell collection metafields to products based on their tags. The system is designed to streamline the process of adding cross-sell and upsell recommendations to Shopify product listings.

## User Preferences

Preferred communication style: Simple, everyday language.

## Recent Changes

**October 16, 2025:**
- **Quick Actions in Scan History:** Added Resume and Revert buttons directly to scan history cards for instant one-click actions - no need to open scan details and load heavy change data that can slow down or crash the app. Cancelled scans show "Resume (X done)" button, completed scans show "Revert" button, all scans have "Details" button for full info.
- **Color Scan Resume:** Implemented resume functionality for cancelled color scans - when a scan is cancelled, the app now tracks all processed products and offers to resume from where it left off instead of starting over. All original scan settings (dry run mode, skip existing, date filter) are preserved and restored when resuming. Perfect for those long 5+ hour scans that get interrupted!
- **Brand Tag Exclusion:** Fixed model tag detection to exclude brand tags (APPLE, GARMIN, UNIVERSAL) when counting model tags - products with brand + specific model tags now correctly use the specific tag (e.g., GARMIN + DESCENTMK3-43MM → uses DESCENTMK3-43MM)

**October 15, 2025:**
- **Color Scan Performance:** Optimized color scan to use concurrent batch processing (3 products at a time) instead of sequential processing - expect ~3x speed improvement from ~0.93 to ~2.8 products/second
- **Simplified Model Tag Detection:** Completely simplified upsell logic - if product has STRAP + any tag that exists in your upsell mappings, it gets that collection. No more brand/material filtering - the mappings themselves define what's valid!
- **Multiple Model Tags Handling:** Products with multiple specific model tags are still skipped to prevent incorrect collection assignments - brand tags (APPLE, GARMIN, UNIVERSAL) are excluded from this count

**October 13, 2025:**
- **Performance Optimizations:** Reduced API polling from 2s to 5s to prevent UI lag, limited scan history to 50 most recent scans for faster queries, optimized color scan metafield fetching to skip unnecessary API calls
- **Stale Scan Cleanup:** Fixed issue where scans from previous sessions appeared as "running" when app loaded - server now automatically cancels any incomplete scans on startup
- **Database Error Handling:** Added error handlers to prevent database connection issues (Neon disconnections) from crashing the app - errors are now logged but don't stop the server

## Bulk Mapping Import Feature

The application includes a bulk import feature for updating tag mappings from Excel files. This feature is designed to replace mappings while preserving any that aren't in the new import file, preventing data loss during updates.

### How to Import Mappings

1. **Prepare Your Excel File:**
   - Format: Two columns with headers "Tag" and "GID"
   - Example:
     ```
     Tag                  | GID
     APPLEWATCH          | gid://shopify/Collection/646072631679
     GALAXYWATCH7-44MM   | gid://shopify/Collection/646077972863
     ```

2. **Place Excel File:**
   - Put your Excel file in the `attached_assets/` directory
   - Update the file path in `tools/import-mappings.ts` if needed

3. **Run Import:**
   ```bash
   npx tsx tools/import-mappings.ts
   ```

### How It Works

The bulk import process:
- **Adds** all mappings from the Excel file (300 in the last import)
- **Deletes** existing mappings that match tags in the Excel file (87 in the last import)
- **Preserves** existing mappings NOT in the Excel file (201 in the last import)

This ensures custom mappings are never lost during bulk updates.

### Data Persistence

All mappings are stored in the PostgreSQL database (`tag_mappings` table), ensuring they persist through application restarts and deployments. The database-backed storage guarantees no data loss.

## Scan New Products Feature

The application includes a feature to scan only newly uploaded products, making it efficient to process only recent additions without re-scanning the entire product catalog.

### How to Use

1. **Enable Date Filter:**
   - In the Scan Products section, check "Only scan new products (created after a specific date)"
   
2. **Select Date:**
   - Choose the date after which products were created
   - Only products created after this date will be scanned
   
3. **Start Scan:**
   - Select your scan mode (All Products, Strap Products, etc.)
   - Enable/disable dry run as needed
   - Click "Start Scan"

### How It Works

- The feature uses Shopify's `created_at_min` API parameter to filter products by creation date
- Products are fetched only if they were created after the specified date
- All existing scan logic (model tag detection, collection assignment, etc.) applies to filtered products
- Can be combined with other scan modes (strap only, specific tag, etc.)

### Use Cases

- **After Bulk Upload:** Scan only the products you just uploaded without touching existing products
- **Daily Operations:** Check only products added today or this week
- **Testing New Mappings:** Test new tag mappings on recently added products before scanning everything

## System Architecture

### Frontend Architecture

**Framework & Tooling:**
- React with TypeScript for type-safe component development
- Vite as the build tool and development server
- Wouter for lightweight client-side routing
- TanStack Query (React Query) for server state management and caching

**UI Component System:**
- shadcn/ui component library based on Radix UI primitives
- Tailwind CSS for utility-first styling with custom design tokens
- CSS variables for theming support (light/dark mode capability)
- Font Awesome icons for visual elements

**State Management:**
- React Query handles all server state with automatic caching and background refetching
- Component-level state using React hooks for local UI state
- Query invalidation patterns for keeping data fresh after mutations

**Key Design Patterns:**
- Component composition with separate concerns (connection status, scan controls, mappings, results)
- Custom hooks for shared logic (toast notifications, mobile detection)
- Centralized API request handling through query client utilities

### Backend Architecture

**Framework & Runtime:**
- Express.js server with TypeScript
- Node.js ESM modules for modern JavaScript support
- Development mode uses tsx for hot reloading, production uses compiled JavaScript

**API Design:**
- RESTful API endpoints under `/api/*` prefix
- JSON request/response format
- Middleware for request logging and response capture
- Error handling with appropriate HTTP status codes

**Data Storage Strategy:**
- In-memory storage implementation (`MemStorage`) for development/testing
- Interface-based storage abstraction (`IStorage`) allowing easy swap to database
- Database schema defined using Drizzle ORM with PostgreSQL dialect
- Schema includes: Shopify config, tag mappings, scan results, product stats

**External Service Integration:**
- ShopifyService class encapsulates all Shopify API interactions
- Uses Shopify Admin REST API (version 2023-07)
- Handles product fetching, metafield reading/writing
- Connection testing to validate credentials

**Business Logic Services:**
- TagMappingService manages the mapping between product model tags and collection GIDs
- Generates reports on missing mappings to guide configuration
- Maintains in-memory cache of mappings for fast lookups during scans

### Database Schema

**Tables Defined (Drizzle ORM):**
- `shopify_config`: Stores Shopify domain and access token
- `tag_mappings`: Maps model tags to collection GIDs for upsell assignments
- `scan_results`: Tracks scan progress, statistics, and activity logs
- `product_stats`: Aggregated statistics about products and metafields

**Database Provider:**
- Configured for PostgreSQL using Neon serverless driver
- Connection string via `DATABASE_URL` environment variable
- Migrations directory at `./migrations`
- Schema definition in `./shared/schema.ts`

### Architecture Decisions

**Monorepo Structure:**
- `client/`: Frontend React application
- `server/`: Backend Express API
- `shared/`: Shared TypeScript types and schemas between client/server
- Promotes code reuse and type safety across the full stack

**Type Safety:**
- Drizzle-zod for runtime schema validation from database schema
- Shared types ensure API contracts are enforced
- TypeScript paths configured for clean imports (@/, @shared/)

**Development vs Production:**
- Vite middleware mode in development for HMR
- Static file serving in production from built assets
- Environment-based configuration (NODE_ENV)

**Scan Architecture:**
- Dry-run capability to preview changes without writing metafields
- Activity logging to track scan progress and issues
- Progress tracking with real-time updates via polling
- Missing mapping detection to guide user configuration

**Product Processing Rules (Updated Oct 2025):**
- **Eligibility**: Products with STRAP OR ACCESSORY tags are processed
- **Model Tag Detection**: STRAP products need only a valid model tag (e.g., APPLEWATCH) - no separate brand tag required
- **Case-Insensitive Matching**: Model tags normalized to uppercase (iGNITE2 → IGNITE2)
- **Tag Filtering**: Tags containing "n8n" are ignored from model tag extraction
- **STRAP Products**: Receive model-specific upsell collection based on tag mappings (323+ mappings)
- **ACCESSORY Products**: Receive UNIVERSAL collection (gid://shopify/Collection/677601149311)
- **TOOLKITREQUIRED Products**: Receive TOOLKIT collection (gid://shopify/Collection/646088294783)
- **Collection Preservation**: If model tag has no mapping, existing collections are preserved (not deleted)
- **Additive Logic**: ACCESSORY and TOOLKIT collections are added to existing upsells, not replaced
- **Mixed Tags**: Products with multiple special tags receive all applicable collections

## External Dependencies

**Shopify Integration:**
- Shopify Admin REST API v2023-07
- Requires store domain and Admin API access token
- Permissions needed: read/write products, read/write metafields
- API operations: fetch products, read/write metafields, test connections

**Database:**
- PostgreSQL (configured via Neon serverless)
- Drizzle ORM for type-safe database queries
- connect-pg-simple for session storage (configured but not actively used)

**Third-Party Services:**
- None beyond Shopify API
- Application is self-contained once connected to Shopify

**Development Tools:**
- Replit-specific plugins for development banner and error overlay
- Replit cartographer for code navigation (development only)

**UI Libraries:**
- Radix UI primitives for accessible component foundations
- Tailwind CSS for styling
- Embla Carousel for carousel functionality
- date-fns for date manipulation
- Lucide React for additional icons