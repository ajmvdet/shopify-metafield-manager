const SHOPIFY_DOMAIN = process.env.SHOPIFY_DOMAIN || '';
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN || '';

const productIds = ['15335029342591', '15335029309823', '15335029277055'];

async function checkProduct(productId: string) {
  const response = await fetch(
    `https://${SHOPIFY_DOMAIN}/admin/api/2023-07/products/${productId}.json`,
    {
      headers: {
        'X-Shopify-Access-Token': SHOPIFY_ACCESS_TOKEN,
        'Content-Type': 'application/json',
      },
    }
  );

  if (!response.ok) {
    console.log(`❌ Product ${productId}: ${response.statusText}`);
    return;
  }

  const data = await response.json();
  const product = data.product;

  console.log(`\n📦 Product ${productId}:`);
  console.log(`   Title: ${product.title}`);
  console.log(`   Tags: ${product.tags}`);
  
  // Parse tags to check for STRAP/ACCESSORY
  const tags = product.tags.split(',').map((t: string) => t.trim().toUpperCase());
  const hasStrap = tags.includes('STRAP');
  const hasAccessory = tags.includes('ACCESSORY');
  
  console.log(`   Has STRAP: ${hasStrap}`);
  console.log(`   Has ACCESSORY: ${hasAccessory}`);
  
  // Simulate the NEW simplified tag logic
  // We need to check which tags exist in the mappings
  // For this test, I'll fetch the actual mappings
  const mappingsResponse = await fetch(`https://${SHOPIFY_DOMAIN}/.replit.dev/api/tag-mappings`);
  let validModelTags = new Set<string>();
  
  if (mappingsResponse.ok) {
    const mappingsData = await mappingsResponse.json();
    validModelTags = new Set(mappingsData.flatMap((m: any) => m.modelTags.map((t: string) => t.toUpperCase())));
  }

  // Check for UNIVERSAL first
  const hasUniversal = tags.some((tag: string) => tag.startsWith('UNIVERSAL-'));
  
  const modelTags = tags.filter((tag: string) => validModelTags.has(tag));

  console.log(`   Has UNIVERSAL tag: ${hasUniversal}`);
  console.log(`   Model tags found in mappings: ${modelTags.join(', ') || 'none'}`);
  console.log(`   Model tag count: ${hasUniversal ? 1 : modelTags.length}`);
}

async function main() {
  console.log('Checking why products did not get upsell collections...\n');
  
  for (const productId of productIds) {
    await checkProduct(productId);
  }
}

main().catch(console.error);
