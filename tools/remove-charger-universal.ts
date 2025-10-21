import { storage } from '../server/storage.js';

const OLD_UNIVERSAL_COLLECTION_GID = 'gid://shopify/Collection/677601149311';
const NEW_CHARGER_COLLECTION_GID = 'gid://shopify/Collection/680166687103';
const UPSELL_METAFIELD_NAMESPACE = 'custom';
const UPSELL_METAFIELD_KEY = 'upsell_collection';

interface ShopifyMetafield {
  id: string;
  namespace: string;
  key: string;
  value: string;
  type: string;
}

interface ShopifyProduct {
  id: string;
  title: string;
  tags: string;
}

async function removeUniversalFromChargers() {
  console.log('🔧 Starting CHARGER collection replacement...\n');

  // Get Shopify config from storage
  console.log('Fetching Shopify configuration...');
  const config = await storage.getShopifyConfig();
  if (!config) {
    console.error('❌ No Shopify configuration found');
    process.exit(1);
  }

  const shopDomain = config.domain;
  const accessToken = config.accessToken;

  console.log(`📍 Connected to: ${shopDomain}\n`);

  // Fetch all products with CHARGER tag
  console.log('🔍 Fetching CHARGER products...');
  let allProducts: ShopifyProduct[] = [];
  let hasNextPage = true;
  let pageInfo: string | null = null;

  while (hasNextPage) {
    const url = new URL(`https://${shopDomain}/admin/api/2023-07/products.json`);
    url.searchParams.append('limit', '250');
    url.searchParams.append('fields', 'id,title,tags');
    if (pageInfo) {
      url.searchParams.append('page_info', pageInfo);
    }

    const response = await fetch(url.toString(), {
      headers: {
        'X-Shopify-Access-Token': accessToken,
      },
    });

    if (!response.ok) {
      console.error(`❌ Failed to fetch products: ${response.statusText}`);
      process.exit(1);
    }

    const data = await response.json();
    const products = data.products as ShopifyProduct[];

    // Filter for CHARGER tag
    const chargerProducts = products.filter((p) =>
      p.tags.toUpperCase().split(',').map((t) => t.trim()).includes('CHARGER')
    );

    allProducts.push(...chargerProducts);

    // Check for next page
    const linkHeader = response.headers.get('Link');
    if (linkHeader && linkHeader.includes('rel="next"')) {
      const match = linkHeader.match(/<[^>]*[?&]page_info=([^&>]+)>; rel="next"/);
      pageInfo = match ? match[1] : null;
      hasNextPage = !!pageInfo;
    } else {
      hasNextPage = false;
    }
  }

  console.log(`✅ Found ${allProducts.length} CHARGER products\n`);

  if (allProducts.length === 0) {
    console.log('✨ No CHARGER products found. Nothing to do!');
    return;
  }

  // Process each product
  let processed = 0;
  let removed = 0;
  let skipped = 0;

  for (const product of allProducts) {
    processed++;
    const productId = typeof product.id === 'string' && product.id.includes('/') 
      ? product.id.split('/').pop() 
      : product.id;
    console.log(`\n[${processed}/${allProducts.length}] Processing: ${product.title}`);
    console.log(`   Product ID: ${productId}`);

    // Fetch metafields
    const metafieldsUrl = `https://${shopDomain}/admin/api/2023-07/products/${productId}/metafields.json`;
    const metafieldsResponse = await fetch(metafieldsUrl, {
      headers: {
        'X-Shopify-Access-Token': accessToken,
      },
    });

    if (!metafieldsResponse.ok) {
      console.log(`   ⚠️  Failed to fetch metafields: ${metafieldsResponse.statusText}`);
      continue;
    }

    const metafieldsData = await metafieldsResponse.json();
    const metafields = metafieldsData.metafields as ShopifyMetafield[];

    // Find upsell_collection metafield
    const upsellMetafield = metafields.find(
      (m) => m.namespace === UPSELL_METAFIELD_NAMESPACE && m.key === UPSELL_METAFIELD_KEY
    );

    if (!upsellMetafield) {
      console.log('   ℹ️  No upsell collection metafield');
      skipped++;
      continue;
    }

    // Parse current value
    let collectionGids: string[];
    try {
      collectionGids = JSON.parse(upsellMetafield.value);
    } catch {
      console.log('   ⚠️  Failed to parse metafield value');
      continue;
    }

    // Check if old UNIVERSAL collection is present
    if (!collectionGids.includes(OLD_UNIVERSAL_COLLECTION_GID)) {
      console.log('   ℹ️  No old UNIVERSAL collection found');
      skipped++;
      continue;
    }

    // Replace old UNIVERSAL with new CHARGER collection
    const newCollectionGids = collectionGids.map((gid) => 
      gid === OLD_UNIVERSAL_COLLECTION_GID ? NEW_CHARGER_COLLECTION_GID : gid
    );

    console.log(`   🔄 Replacing UNIVERSAL with CHARGER collection`);
    console.log(`   Old: ${OLD_UNIVERSAL_COLLECTION_GID}`);
    console.log(`   New: ${NEW_CHARGER_COLLECTION_GID}`);

    // Update metafield
    const updateUrl = `https://${shopDomain}/admin/api/2023-07/products/${productId}/metafields/${upsellMetafield.id}.json`;
    const updateResponse = await fetch(updateUrl, {
      method: 'PUT',
      headers: {
        'X-Shopify-Access-Token': accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        metafield: {
          id: upsellMetafield.id,
          value: JSON.stringify(newCollectionGids),
          type: 'list.collection_reference',
        },
      }),
    });

    if (!updateResponse.ok) {
      console.log(`   ❌ Failed to update metafield: ${updateResponse.statusText}`);
      continue;
    }

    console.log('   ✅ Successfully replaced collection');
    removed++;

    // Rate limiting - pause between requests
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  console.log('\n' + '='.repeat(60));
  console.log('📊 Update Summary:');
  console.log('='.repeat(60));
  console.log(`Total CHARGER products: ${allProducts.length}`);
  console.log(`Processed: ${processed}`);
  console.log(`✅ Replaced UNIVERSAL → CHARGER: ${removed}`);
  console.log(`ℹ️  Skipped (no old UNIVERSAL): ${skipped}`);
  console.log('='.repeat(60));
  console.log('\n✨ Update complete!');
}

// Run the script
removeUniversalFromChargers().catch((error) => {
  console.error('❌ Script failed:', error);
  process.exit(1);
});
