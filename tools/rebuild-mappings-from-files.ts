import fs from 'fs';
import XLSX from 'xlsx';

const FILE1 = 'attached_assets/Pasted-UPSELL-APPLEWATCH-gid-shopify-Collection-646072631679-UPSELL-GALAXYWATCHULTRA-gid-shopify-Co-1759243169244_1759243169248.txt';
const FILE2 = 'attached_assets/Pasted-UPSELL-APPLEWATCH-gid-shopify-Collection-646072631679-UPSELL-GALAXYWATCHULTRA-gid-shopify-Co-1759300997250_1759300997254.txt';
const CSV_FILE = 'attached_assets/upsell_collections_1759310861541.csv';

interface Mapping {
  tag: string;
  gid: string;
}

const uniqueMappings = new Map<string, string>();

console.log('📖 Reading CSV file...');
const csvContent = fs.readFileSync(CSV_FILE, 'utf-8');
const lines = csvContent.split('\n');
for (let i = 1; i < lines.length; i++) {
  const line = lines[i].trim();
  if (!line) continue;
  const [tag, gid] = line.split(',').map(s => s.trim());
  if (tag && gid) {
    const cleanTag = tag.replace(/^UPSELL-/, '');
    uniqueMappings.set(gid, cleanTag);
  }
}

console.log(`✓ CSV processed: ${uniqueMappings.size} unique mappings`);

console.log('\n📖 Reading text files...');
const parseTextFile = (filePath: string) => {
  const content = fs.readFileSync(filePath, 'utf-8');
  const regex = /UPSELL-([A-Z0-9-]+)\s*[-–]\s*(gid:\/\/shopify\/Collection\/\d+)/g;
  let match;
  let count = 0;
  
  while ((match = regex.exec(content)) !== null) {
    const tag = match[1];
    const gid = match[2];
    if (!uniqueMappings.has(gid)) {
      uniqueMappings.set(gid, tag);
      count++;
    }
  }
  
  return count;
};

const file1Count = parseTextFile(FILE1);
const file2Count = parseTextFile(FILE2);

console.log(`✓ Text file 1: ${file1Count} additional unique mappings`);
console.log(`✓ Text file 2: ${file2Count} additional unique mappings`);

console.log(`\n📊 Total unique mappings: ${uniqueMappings.size}`);

const mappings: Mapping[] = Array.from(uniqueMappings.entries()).map(([gid, tag]) => ({
  tag,
  gid
}));

const tagCounts = new Map<string, number>();
mappings.forEach(m => {
  tagCounts.set(m.tag, (tagCounts.get(m.tag) || 0) + 1);
});

const duplicateTags = Array.from(tagCounts.entries()).filter(([_, count]) => count > 1);
if (duplicateTags.length > 0) {
  console.log(`\n⚠️  Found ${duplicateTags.length} duplicate tags:`);
  duplicateTags.forEach(([tag, count]) => {
    console.log(`  - ${tag}: ${count} times`);
    const gids = mappings.filter(m => m.tag === tag).map(m => m.gid);
    console.log(`    GIDs: ${gids.join(', ')}`);
  });
}

const gidCounts = new Map<string, number>();
mappings.forEach(m => {
  gidCounts.set(m.gid, (gidCounts.get(m.gid) || 0) + 1);
});

const duplicateGids = Array.from(gidCounts.entries()).filter(([_, count]) => count > 1);
if (duplicateGids.length > 0) {
  console.log(`\n⚠️  Found ${duplicateGids.length} duplicate GIDs:`);
  duplicateGids.forEach(([gid, count]) => {
    console.log(`  - ${gid}: ${count} times`);
    const tags = mappings.filter(m => m.gid === gid).map(m => m.tag);
    console.log(`    Tags: ${tags.join(', ')}`);
  });
}

console.log('\n🔄 Calling API to replace all mappings...');

const API_URL = process.env.API_URL || 'http://localhost:5000';

async function replaceAllMappings() {
  try {
    const response = await fetch(`${API_URL}/api/mappings/bulk-replace`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    console.log('\n✅ Database updated successfully!');
    console.log(`  - Added: ${result.added} mappings`);
    console.log(`  - Deleted: ${result.deleted} old mappings`);
    console.log(`  - Preserved: ${result.preserved} mappings`);
    console.log(`\n📋 Final database count: ${result.added + result.preserved} mappings`);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

replaceAllMappings();
