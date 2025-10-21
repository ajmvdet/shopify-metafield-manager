import type { ColorMapping } from "@shared/schema";

export class ColorMappingService {
  private numberToColors: Map<string, string[]>;
  
  constructor(colorMappings: ColorMapping[]) {
    this.numberToColors = new Map();
    
    for (const mapping of colorMappings) {
      for (const number of mapping.colorNumbers) {
        const normalizedNumber = number.padStart(3, '0');
        
        if (!this.numberToColors.has(normalizedNumber)) {
          this.numberToColors.set(normalizedNumber, []);
        }
        
        this.numberToColors.get(normalizedNumber)!.push(mapping.metaobjectGid);
      }
    }
  }
  
  extractColorNumbers(tags: string): string[] {
    const numbers: string[] = [];
    const variantPattern = /variant_[^,\s]+-(\d+)-/gi;
    const matches = Array.from(tags.matchAll(variantPattern));
    
    for (const match of matches) {
      if (match[1]) {
        const number = match[1].padStart(3, '0');
        if (!numbers.includes(number)) {
          numbers.push(number);
        }
      }
    }
    
    return numbers;
  }
  
  getColorGids(colorNumber: string): string[] {
    const normalizedNumber = colorNumber.padStart(3, '0');
    return this.numberToColors.get(normalizedNumber) || [];
  }
  
  getColorsForProduct(tags: string): string[] {
    const numbers = this.extractColorNumbers(tags);
    const allColors: string[] = [];
    
    for (const number of numbers) {
      const colors = this.getColorGids(number);
      allColors.push(...colors);
    }
    
    return Array.from(new Set(allColors));
  }
}
