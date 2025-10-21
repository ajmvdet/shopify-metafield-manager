import XLSX from 'xlsx';
import fs from 'fs';
import path from 'path';

const EXCEL_FILE_PATH = 'attached_assets/upsell_unique_1759403646511.xlsx';

async function importMappings() {
  try {
    console.log('Reading Excel file...');
    const workbook = XLSX.readFile(EXCEL_FILE_PATH);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];

    const mappings = data
      .slice(1)
      .filter(row => row[0] && row[1])
      .map(row => ({
        tag: row[0].toString().trim(),
        gid: row[1].toString().trim()
      }));

    console.log(`Found ${mappings.length} mappings in Excel file`);
    console.log('First few mappings:', mappings.slice(0, 3));

    const API_URL = process.env.API_URL || 'http://localhost:5000';
    
    console.log(`Calling bulk replace API at ${API_URL}/api/mappings/bulk-replace...`);
    const response = await fetch(`${API_URL}/api/mappings/bulk-replace`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mappings }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const result = await response.json();
    console.log('✓ Import complete!');
    console.log(`  - Added: ${result.added} mappings`);
    console.log(`  - Deleted: ${result.deleted} mappings (replaced with new data)`);
    console.log(`  - Preserved: ${result.preserved} mappings (not in Excel file)`);
    console.log('\nAll done! Mappings have been updated in the database.');
  } catch (error) {
    console.error('Error importing mappings:', error);
    process.exit(1);
  }
}

importMappings();
