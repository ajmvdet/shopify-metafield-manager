import { 
  type ShopifyConfig, 
  type InsertShopifyConfig,
  type TagMapping,
  type InsertTagMapping,
  type ColorMapping,
  type InsertColorMapping,
  type ScanResult,
  type InsertScanResult,
  type ProductStats,
  type InsertProductStats,
  type ProductChange,
  type InsertProductChange,
  type RevertOperation,
  type InsertRevertOperation,
  type ConnectionStatus,
  type MissingMapping,
  shopifyConfig,
  tagMappings,
  colorMappings,
  scanResults,
  productStats,
  productChanges,
  revertOperations
} from "@shared/schema";
import { randomUUID } from "crypto";
import { drizzle } from "drizzle-orm/neon-serverless";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { eq, desc } from "drizzle-orm";
import ws from "ws";

// Configure Neon to use ws WebSocket library
neonConfig.webSocketConstructor = ws;

export interface IStorage {
  // Shopify Config
  getShopifyConfig(): Promise<ShopifyConfig | undefined>;
  createOrUpdateShopifyConfig(config: InsertShopifyConfig): Promise<ShopifyConfig>;
  
  // Tag Mappings
  getAllTagMappings(): Promise<TagMapping[]>;
  getTagMapping(id: string): Promise<TagMapping | undefined>;
  createTagMapping(mapping: InsertTagMapping): Promise<TagMapping>;
  updateTagMapping(id: string, updates: Partial<InsertTagMapping>): Promise<TagMapping>;
  deleteTagMapping(id: string): Promise<void>;
  
  // Color Mappings
  getAllColorMappings(): Promise<ColorMapping[]>;
  getColorMapping(id: string): Promise<ColorMapping | undefined>;
  createColorMapping(mapping: InsertColorMapping): Promise<ColorMapping>;
  updateColorMapping(id: string, updates: Partial<InsertColorMapping>): Promise<ColorMapping>;
  deleteColorMapping(id: string): Promise<void>;
  bulkImportColorMappings(mappings: InsertColorMapping[]): Promise<{ imported: number }>;
  
  // Scan Results
  getCurrentScanResult(): Promise<ScanResult | undefined>;
  getAllScanResults(): Promise<ScanResult[]>;
  getScanResult(id: string): Promise<ScanResult | undefined>;
  createScanResult(result: InsertScanResult): Promise<ScanResult>;
  updateScanResult(id: string, updates: Partial<ScanResult>): Promise<ScanResult>;
  
  // Product Stats
  getProductStats(): Promise<ProductStats | undefined>;
  updateProductStats(stats: InsertProductStats): Promise<ProductStats>;
  
  // Missing Mappings
  getMissingMappings(): Promise<MissingMapping[]>;
  updateMissingMappings(mappings: MissingMapping[]): Promise<void>;
  
  // Product Changes (for revert functionality)
  recordProductChange(change: InsertProductChange): Promise<ProductChange>;
  getProductChangesForScan(scanId: string): Promise<ProductChange[]>;
  getChangedProductCount(scanId: string): Promise<number>;
  
  // Revert Operations (for tracking revert progress)
  createRevertOperation(operation: InsertRevertOperation): Promise<RevertOperation>;
  updateRevertOperation(id: string, updates: Partial<RevertOperation>): Promise<RevertOperation>;
  getRevertOperation(scanId: string): Promise<RevertOperation | undefined>;
  
  // Bulk operations
  bulkReplaceMappings(newMappings: Array<{ tag: string; gid: string }>): Promise<{ added: number; deleted: number; preserved: number }>;
}

export class MemStorage implements IStorage {
  private shopifyConfig?: ShopifyConfig;
  private tagMappings: Map<string, TagMapping>;
  private colorMappings: Map<string, ColorMapping>;
  private scanResults: Map<string, ScanResult>;
  private productStats?: ProductStats;
  private missingMappings: MissingMapping[];
  private productChanges: Map<string, ProductChange>;

  constructor() {
    this.tagMappings = new Map();
    this.colorMappings = new Map();
    this.scanResults = new Map();
    this.missingMappings = [];
    this.productChanges = new Map();
    this.initializeDefaultMappings();
  }

  private initializeDefaultMappings() {
    // Load all the provided tag mappings (using arrays for model tags)
    const defaultMappings = [
      { modelTags: ["APPLEWATCH"], collectionGid: "gid://shopify/Collection/646072631679" },
      { modelTags: ["GALAXYWATCHULTRA"], collectionGid: "gid://shopify/Collection/646077940095" },
      { modelTags: ["GALAXYWATCH7-44MM"], collectionGid: "gid://shopify/Collection/646077972863" },
      { modelTags: ["GALAXYWATCH7-40MM"], collectionGid: "gid://shopify/Collection/646078005631" },
      { modelTags: ["GALAXYWATCH6-40MM"], collectionGid: "gid://shopify/Collection/646078628223" },
      { modelTags: ["GALAXYWATCH6-44MM"], collectionGid: "gid://shopify/Collection/646078660991" },
      { modelTags: ["GALAXYWATCH6-CLASSIC47MM"], collectionGid: "gid://shopify/Collection/646078824831" },
      { modelTags: ["GALAXYWATCH6-CLASSIC43MM"], collectionGid: "gid://shopify/Collection/646078955903" },
      { modelTags: ["GALAXYWATCH5-44MM"], collectionGid: "gid://shopify/Collection/646079283583" },
      { modelTags: ["GALAXYWATCH5-40MM"], collectionGid: "gid://shopify/Collection/646079611263" },
      { modelTags: ["GALAXYWATCH5-PRO"], collectionGid: "gid://shopify/Collection/646079676799" },
      { modelTags: ["GALAXYWATCH4-40MM"], collectionGid: "gid://shopify/Collection/646079807871" },
      { modelTags: ["GALAXYWATCH4-44MM"], collectionGid: "gid://shopify/Collection/646079840639" },
      { modelTags: ["GALAXYWATCH4-CLASSIC46MM"], collectionGid: "gid://shopify/Collection/646080004479" },
      { modelTags: ["GALAXYWATCH4-CLASSIC42MM"], collectionGid: "gid://shopify/Collection/646080037247" },
      { modelTags: ["GALAXYWATCH3-45MM"], collectionGid: "gid://shopify/Collection/646080102783" },
      { modelTags: ["GALAXYWATCH3-41MM"], collectionGid: "gid://shopify/Collection/646080168319" },
      { modelTags: ["GALAXYWATCH-42MM"], collectionGid: "gid://shopify/Collection/646080430463" },
      { modelTags: ["GALAXYWATCH-46MM"], collectionGid: "gid://shopify/Collection/646080463231" },
      { modelTags: ["GALAXYWATCH-FE"], collectionGid: "gid://shopify/Collection/646080528767" },
      { modelTags: ["GALAXYWATCH-ACTIVE"], collectionGid: "gid://shopify/Collection/646086558079" },
      { modelTags: ["GALAXYWATCH-ACTIVE2-44MM"], collectionGid: "gid://shopify/Collection/646086590847" },
      { modelTags: ["GEARS3"], collectionGid: "gid://shopify/Collection/646086656383" },
      { modelTags: ["GEARSPORT"], collectionGid: "gid://shopify/Collection/646086689151" },
      { modelTags: ["VIVOACTIVE5"], collectionGid: "gid://shopify/Collection/646086754687" },
      { modelTags: ["VIVOACTIVE4"], collectionGid: "gid://shopify/Collection/646086787455" },
      { modelTags: ["VIVOACTIVE4S"], collectionGid: "gid://shopify/Collection/646086820223" },
      { modelTags: ["GEARFIT2"], collectionGid: "gid://shopify/Collection/646086852991" },
      { modelTags: ["VIVOACTIVE3"], collectionGid: "gid://shopify/Collection/646086885759" },
      { modelTags: ["GALAXYFIT3"], collectionGid: "gid://shopify/Collection/646086918527" },
      { modelTags: ["GALAXYFIT2"], collectionGid: "gid://shopify/Collection/646086951295" },
      { modelTags: ["FENIX8-51MM"], collectionGid: "gid://shopify/Collection/646086984063" },
      { modelTags: ["GALAXYFIT"], collectionGid: "gid://shopify/Collection/646087016831" },
      { modelTags: ["FENIX8-47MM"], collectionGid: "gid://shopify/Collection/646087049599" },
      { modelTags: ["GALAXYFITE"], collectionGid: "gid://shopify/Collection/646087082367" },
      { modelTags: ["FENIX8-43MM"], collectionGid: "gid://shopify/Collection/646087115135" },
      { modelTags: ["CHARGE6"], collectionGid: "gid://shopify/Collection/646087147903" },
      { modelTags: ["CHARGE5"], collectionGid: "gid://shopify/Collection/646087180671" },
      { modelTags: ["CHARGE4"], collectionGid: "gid://shopify/Collection/646087213439" },
      { modelTags: ["CHARGE3"], collectionGid: "gid://shopify/Collection/646087246207" },
      { modelTags: ["CHARGE2"], collectionGid: "gid://shopify/Collection/646087278975" },
      { modelTags: ["VERSA4"], collectionGid: "gid://shopify/Collection/646087311743" },
      { modelTags: ["VERSA3"], collectionGid: "gid://shopify/Collection/646087344511" },
      { modelTags: ["VERSA2"], collectionGid: "gid://shopify/Collection/646087377279" },
      { modelTags: ["VERSA"], collectionGid: "gid://shopify/Collection/646087410047" },
      { modelTags: ["FENIX7X"], collectionGid: "gid://shopify/Collection/646087442815" },
      { modelTags: ["INSPIRE3"], collectionGid: "gid://shopify/Collection/646087475583" },
      { modelTags: ["INSPIRE2"], collectionGid: "gid://shopify/Collection/646087508351" },
      { modelTags: ["INSPIRE"], collectionGid: "gid://shopify/Collection/646087541119" },
      { modelTags: ["SENSE2"], collectionGid: "gid://shopify/Collection/646087573887" },
      { modelTags: ["SENSE"], collectionGid: "gid://shopify/Collection/646087606655" },
      { modelTags: ["FENIX7"], collectionGid: "gid://shopify/Collection/646087639423" },
      { modelTags: ["LUXE"], collectionGid: "gid://shopify/Collection/646087672191" },
      { modelTags: ["FENIX7S"], collectionGid: "gid://shopify/Collection/646087704959" },
      { modelTags: ["ALTA"], collectionGid: "gid://shopify/Collection/646087737727" },
      { modelTags: ["IONIC"], collectionGid: "gid://shopify/Collection/646087770495" },
      { modelTags: ["ACE3"], collectionGid: "gid://shopify/Collection/646087803263" },
      { modelTags: ["ACE2"], collectionGid: "gid://shopify/Collection/646087836031" },
      { modelTags: ["FENIX6X"], collectionGid: "gid://shopify/Collection/646087868799" },
      { modelTags: ["FENIX5X"], collectionGid: "gid://shopify/Collection/646087901567" },
      { modelTags: ["FENIX6"], collectionGid: "gid://shopify/Collection/646087934335" },
      { modelTags: ["FENIX5"], collectionGid: "gid://shopify/Collection/646087967103" },
      { modelTags: ["FENIX6S"], collectionGid: "gid://shopify/Collection/646087999871" },
      { modelTags: ["FENIX5S"], collectionGid: "gid://shopify/Collection/646088032639" },
      { modelTags: ["FENIX3"], collectionGid: "gid://shopify/Collection/646088098175" },
      { modelTags: ["FENIXE"], collectionGid: "gid://shopify/Collection/646088163711" },
      { modelTags: ["VENU3"], collectionGid: "gid://shopify/Collection/646088196479" },
      { modelTags: ["VENU2"], collectionGid: "gid://shopify/Collection/646088229247" },
      { modelTags: ["TOOLKIT"], collectionGid: "gid://shopify/Collection/646088294783" },
      { modelTags: ["VENU2S"], collectionGid: "gid://shopify/Collection/646088327551" },
      { modelTags: ["WATCHGT6-41MM"], collectionGid: "gid://shopify/Collection/678444269951" },
      { modelTags: ["WATCHGT6-46MM"], collectionGid: "gid://shopify/Collection/678464029055" },
      { modelTags: ["FORERUNNER265S"], collectionGid: "gid://shopify/Collection/678459736447" },
      { modelTags: ["NOMAD"], collectionGid: "gid://shopify/Collection/678456885631" },
      { modelTags: ["CMFWATCHPRO3"], collectionGid: "gid://shopify/Collection/678455411071" },
      { modelTags: ["TICWATCHPRO5ENDURO"], collectionGid: "gid://shopify/Collection/678444368255" },
      { modelTags: ["SCANWATCH2-38MM"], collectionGid: "gid://shopify/Collection/678444138879" },
      { modelTags: ["SCANWATCHLIGHT"], collectionGid: "gid://shopify/Collection/678444040575" },
      { modelTags: ["WITHINGSSTEELHRSPORT"], collectionGid: "gid://shopify/Collection/678442434943" },
      { modelTags: ["SCANWATCHNOVA"], collectionGid: "gid://shopify/Collection/678443254143" },
      { modelTags: ["SCANWATCH2-42MM"], collectionGid: "gid://shopify/Collection/678443057535" },
      { modelTags: ["SPARK"], collectionGid: "gid://shopify/Collection/678327157119" },
      { modelTags: ["RUNNER3"], collectionGid: "gid://shopify/Collection/678327124351" },
      { modelTags: ["ADVENTURER"], collectionGid: "gid://shopify/Collection/678327091583" },
      { modelTags: ["GOLFER2"], collectionGid: "gid://shopify/Collection/678327058815" },
      { modelTags: ["RUNNER2"], collectionGid: "gid://shopify/Collection/678326993279" },
      { modelTags: ["GRITXPRO"], collectionGid: "gid://shopify/Collection/678326698367" },
      { modelTags: ["AMAZFITACTIVE"], collectionGid: "gid://shopify/Collection/646094651775" },
      { modelTags: ["AMAZFITACTIVE2"], collectionGid: "gid://shopify/Collection/671420973439" },
      { modelTags: ["AMAZFITBAND7"], collectionGid: "gid://shopify/Collection/646094291327" },
      { modelTags: ["APEX-42MM"], collectionGid: "gid://shopify/Collection/678117015935" },
      { modelTags: ["APEX-46MM"], collectionGid: "gid://shopify/Collection/678117900671" },
      { modelTags: ["APEX2"], collectionGid: "gid://shopify/Collection/678113182079" },
      { modelTags: ["APEX2PRO"], collectionGid: "gid://shopify/Collection/678113968511" },
      { modelTags: ["BALANCE"], collectionGid: "gid://shopify/Collection/646094717311" },
      { modelTags: ["BALANCE2"], collectionGid: "gid://shopify/Collection/677871321471" },
      { modelTags: ["BIP"], collectionGid: "gid://shopify/Collection/646093996415" },
      { modelTags: ["BIP3"], collectionGid: "gid://shopify/Collection/646093963647" },
      { modelTags: ["BIP5"], collectionGid: "gid://shopify/Collection/646093930879" },
      { modelTags: ["BIP6"], collectionGid: "gid://shopify/Collection/671421301119" },
      { modelTags: ["BIPU"], collectionGid: "gid://shopify/Collection/646094061951" },
      { modelTags: ["CMFWATCHPRO2"], collectionGid: "gid://shopify/Collection/677831770495" },
      { modelTags: ["COROSPACE2"], collectionGid: "gid://shopify/Collection/664844140927" },
      { modelTags: ["COROSPACE3"], collectionGid: "gid://shopify/Collection/664844370303" },
      { modelTags: ["COROSPACEPRO"], collectionGid: "gid://shopify/Collection/664844337535" },
      { modelTags: ["COROSVERTIX2"], collectionGid: "gid://shopify/Collection/664844632447" },
      { modelTags: ["COROSVERTIX2S"], collectionGid: "gid://shopify/Collection/664844534143" },
      { modelTags: ["DOCKING-USBA"], collectionGid: "gid://shopify/Collection/677327798655" },
      { modelTags: ["ENDURO1"], collectionGid: "gid://shopify/Collection/646090686847" },
      { modelTags: ["ENDURO2"], collectionGid: "gid://shopify/Collection/646090654079" },
      { modelTags: ["ENDURO3"], collectionGid: "gid://shopify/Collection/646090588543" },
      { modelTags: ["EPIXGEN2"], collectionGid: "gid://shopify/Collection/646090031487" },
      { modelTags: ["EPIXPROGEN2-42MM"], collectionGid: "gid://shopify/Collection/646089834879" },
      { modelTags: ["EPIXPROGEN2-47MM"], collectionGid: "gid://shopify/Collection/646089965951" },
      { modelTags: ["EPIXPROGEN2-51MM"], collectionGid: "gid://shopify/Collection/646089998719" },
      { modelTags: ["FORERUNNER165"], collectionGid: "gid://shopify/Collection/646089638271" },
      { modelTags: ["FORERUNNER235"], collectionGid: "gid://shopify/Collection/646089605503" },
      { modelTags: ["FORERUNNER245"], collectionGid: "gid://shopify/Collection/646089343359" },
      { modelTags: ["FORERUNNER255"], collectionGid: "gid://shopify/Collection/646154060159" },
      { modelTags: ["FORERUNNER255S"], collectionGid: "gid://shopify/Collection/646089310591" },
      { modelTags: ["FORERUNNER265"], collectionGid: "gid://shopify/Collection/646089277823" },
      { modelTags: ["FORERUNNER55"], collectionGid: "gid://shopify/Collection/646089671039" },
      { modelTags: ["FORERUNNER570-42MM"], collectionGid: "gid://shopify/Collection/671519310207" },
      { modelTags: ["FORERUNNER570-47MM"], collectionGid: "gid://shopify/Collection/677826396543" },
      { modelTags: ["FORERUNNER645"], collectionGid: "gid://shopify/Collection/678277742975" },
      { modelTags: ["FORERUNNER735XT"], collectionGid: "gid://shopify/Collection/646089179519" },
      { modelTags: ["FORERUNNER745"], collectionGid: "gid://shopify/Collection/646089146751" },
      { modelTags: ["FORERUNNER935"], collectionGid: "gid://shopify/Collection/646089081215" },
      { modelTags: ["FORERUNNER945"], collectionGid: "gid://shopify/Collection/646089015679" },
      { modelTags: ["FORERUNNER955"], collectionGid: "gid://shopify/Collection/646088884607" },
      { modelTags: ["FORERUNNER965"], collectionGid: "gid://shopify/Collection/646088851839" },
      { modelTags: ["FORERUNNER970"], collectionGid: "gid://shopify/Collection/671519277439" },
      { modelTags: ["FOSSILGEN5"], collectionGid: "gid://shopify/Collection/664934777215" },
      { modelTags: ["FOSSILGEN5E-42MM"], collectionGid: "gid://shopify/Collection/678019957119" },
      { modelTags: ["FOSSILGEN5E-44MM"], collectionGid: "gid://shopify/Collection/678022087039" },
      { modelTags: ["FOSSILGEN6-42MM"], collectionGid: "gid://shopify/Collection/677884428671" },
      { modelTags: ["FOSSILGEN6-44MM"], collectionGid: "gid://shopify/Collection/664934711679" },
      { modelTags: ["GALAXYWATCH-ACTIVE2-40MM"], collectionGid: "gid://shopify/Collection/646197838207" },
      { modelTags: ["GALAXYWATCH5PRO"], collectionGid: "gid://shopify/Collection/672586596735" },
      { modelTags: ["GALAXYWATCH8-40MM"], collectionGid: "gid://shopify/Collection/675690447231" },
      { modelTags: ["GALAXYWATCH8-44MM"], collectionGid: "gid://shopify/Collection/675691594111" },
      { modelTags: ["GALAXYWATCH8-CLASSIC"], collectionGid: "gid://shopify/Collection/675691921791" },
      { modelTags: ["GARMIN"], collectionGid: "gid://shopify/Collection/677759517055" },
      { modelTags: ["GRITX"], collectionGid: "gid://shopify/Collection/664934580607" },
      { modelTags: ["GTR"], collectionGid: "gid://shopify/Collection/646093701503" },
      { modelTags: ["GTR2"], collectionGid: "gid://shopify/Collection/646093767039" },
      { modelTags: ["GTR3"], collectionGid: "gid://shopify/Collection/646093799807" },
      { modelTags: ["GTR4"], collectionGid: "gid://shopify/Collection/646093832575" },
      { modelTags: ["GTRMINI"], collectionGid: "gid://shopify/Collection/646093734271" },
      { modelTags: ["GTS"], collectionGid: "gid://shopify/Collection/646093504895" },
      { modelTags: ["GTS2"], collectionGid: "gid://shopify/Collection/646093537663" },
      { modelTags: ["GTS3"], collectionGid: "gid://shopify/Collection/646093570431" },
      { modelTags: ["GTS4"], collectionGid: "gid://shopify/Collection/646093635967" },
      { modelTags: ["HONORBAND6"], collectionGid: "gid://shopify/Collection/664936153471" },
      { modelTags: ["HONORBAND9"], collectionGid: "gid://shopify/Collection/664843190655" },
      { modelTags: ["HONORWATCH5"], collectionGid: "gid://shopify/Collection/664842961279" },
      { modelTags: ["HONORWATCHGS3"], collectionGid: "gid://shopify/Collection/678127141247" },
      { modelTags: ["HONORWATCHGSPRO"], collectionGid: "gid://shopify/Collection/664844665215" },
      { modelTags: ["HUAWEIBAND3PRO"], collectionGid: "gid://shopify/Collection/646091833727" },
      { modelTags: ["HUAWEIBAND4PRO"], collectionGid: "gid://shopify/Collection/646091800959" },
      { modelTags: ["HUAWEIBAND6"], collectionGid: "gid://shopify/Collection/646091768191" },
      { modelTags: ["HUAWEIBAND7"], collectionGid: "gid://shopify/Collection/646091702655" },
      { modelTags: ["HUAWEIBAND8"], collectionGid: "gid://shopify/Collection/646091669887" },
      { modelTags: ["HUAWEIBAND9"], collectionGid: "gid://shopify/Collection/678311199103" },
      { modelTags: ["HUAWEIBAND10"], collectionGid: "gid://shopify/Collection/678062621055" },
      { modelTags: ["HUAWEIWATCH3"], collectionGid: "gid://shopify/Collection/646091997567" },
      { modelTags: ["HUAWEIWATCH3PRO"], collectionGid: "gid://shopify/Collection/646120800639" },
      { modelTags: ["HUAWEIWATCH4"], collectionGid: "gid://shopify/Collection/646091964799" },
      { modelTags: ["HUAWEIWATCH4PRO"], collectionGid: "gid://shopify/Collection/646120833407" },
      { modelTags: ["HUAWEIWATCH5-42MM"], collectionGid: "gid://shopify/Collection/678035030399" },
      { modelTags: ["HUAWEIWATCH5-46MM"], collectionGid: "gid://shopify/Collection/678026117503" },
      { modelTags: ["HUAWEIWATCHD2"], collectionGid: "gid://shopify/Collection/678061113727" },
      { modelTags: ["HUAWEIWATCHGT5-41MM"], collectionGid: "gid://shopify/Collection/664855347583" },
      { modelTags: ["HUAWEIWATCHGT5-46MM"], collectionGid: "gid://shopify/Collection/664855314815" },
      { modelTags: ["HUAWEIWATCHGT5PRO-42MM"], collectionGid: "gid://shopify/Collection/664855282047" },
      { modelTags: ["HUAWEIWATCHGT5PRO-46MM"], collectionGid: "gid://shopify/Collection/664855183743" },
      { modelTags: ["HUAWEIWATCHULTIMATE"], collectionGid: "gid://shopify/Collection/646091932031" },
      { modelTags: ["ID205L"], collectionGid: "gid://shopify/Collection/677873320319" },
      { modelTags: ["IGNITE"], collectionGid: "gid://shopify/Collection/664934285695" },
      { modelTags: ["IGNITE2"], collectionGid: "gid://shopify/Collection/664934351231" },
      { modelTags: ["IGNITE3"], collectionGid: "gid://shopify/Collection/667520303487" },
      { modelTags: ["INSTINCT"], collectionGid: "gid://shopify/Collection/646090162559" },
      { modelTags: ["INSTINCT2"], collectionGid: "gid://shopify/Collection/646149538175" },
      { modelTags: ["INSTINCT2S"], collectionGid: "gid://shopify/Collection/646090097023" },
      { modelTags: ["INSTINCT2X"], collectionGid: "gid://shopify/Collection/646090129791" },
      { modelTags: ["INSTINCT3-45MM"], collectionGid: "gid://shopify/Collection/677877645695" },
      { modelTags: ["INSTINCT3-50MM"], collectionGid: "gid://shopify/Collection/677877350783" },
      { modelTags: ["INSTINCTE-40MM"], collectionGid: "gid://shopify/Collection/677883412863" },
      { modelTags: ["INSTINCTE-45MM"], collectionGid: "gid://shopify/Collection/677883216255" },
      { modelTags: ["LILY"], collectionGid: "gid://shopify/Collection/646090817919" },
      { modelTags: ["LILY2"], collectionGid: "gid://shopify/Collection/646090785151" },
      { modelTags: ["MIBAND3"], collectionGid: "gid://shopify/Collection/646092292479" },
      { modelTags: ["MIBAND4"], collectionGid: "gid://shopify/Collection/646092259711" },
      { modelTags: ["MIBAND5"], collectionGid: "gid://shopify/Collection/646092194175" },
      { modelTags: ["MIBAND6"], collectionGid: "gid://shopify/Collection/646092161407" },
      { modelTags: ["MIBAND7"], collectionGid: "gid://shopify/Collection/646092128639" },
      { modelTags: ["MIWATCH"], collectionGid: "gid://shopify/Collection/646094487935" },
      { modelTags: ["MIWATCHLITE"], collectionGid: "gid://shopify/Collection/646094422399" },
      { modelTags: ["ONEPLUSWATCH3"], collectionGid: "gid://shopify/Collection/668863594879" },
      { modelTags: ["ONEPLUSWATCH3-43MM"], collectionGid: "gid://shopify/Collection/678059114879" },
      { modelTags: ["OPPOWATCHFREE"], collectionGid: "gid://shopify/Collection/664935924095" },
      { modelTags: ["OPPOWATCHX"], collectionGid: "gid://shopify/Collection/678109446527" },
      { modelTags: ["OPPOWATCHX2"], collectionGid: "gid://shopify/Collection/678109512063" },
      { modelTags: ["PACER"], collectionGid: "gid://shopify/Collection/667518992767" },
      { modelTags: ["PACERPRO"], collectionGid: "gid://shopify/Collection/667519746431" },
      { modelTags: ["PIXELWATCH1"], collectionGid: "gid://shopify/Collection/646094881151" },
      { modelTags: ["PIXELWATCH2"], collectionGid: "gid://shopify/Collection/646094848383" },
      { modelTags: ["PIXELWATCH3-41MM"], collectionGid: "gid://shopify/Collection/646094815615" },
      { modelTags: ["PIXELWATCH3-45MM"], collectionGid: "gid://shopify/Collection/646094782847" },
      { modelTags: ["QUATIX3"], collectionGid: "gid://shopify/Collection/646090555775" },
      { modelTags: ["QUATIX5"], collectionGid: "gid://shopify/Collection/646090523007" },
      { modelTags: ["QUATIX6"], collectionGid: "gid://shopify/Collection/646090490239" },
      { modelTags: ["QUATIX6X"], collectionGid: "gid://shopify/Collection/646090424703" },
      { modelTags: ["QUATIX7"], collectionGid: "gid://shopify/Collection/646090293631" },
      { modelTags: ["QUATIX7X"], collectionGid: "gid://shopify/Collection/646090195327" },
      { modelTags: ["REDMIWATCH2"], collectionGid: "gid://shopify/Collection/646092816767" },
      { modelTags: ["REDMIWATCH3"], collectionGid: "gid://shopify/Collection/646092849535" },
      { modelTags: ["REDMIWATCH3ACTIVE"], collectionGid: "gid://shopify/Collection/646092882303" },
      { modelTags: ["REDMIWATCH4"], collectionGid: "gid://shopify/Collection/646092783999" },
      { modelTags: ["REDMIWATCH5"], collectionGid: "gid://shopify/Collection/669366649215" },
      { modelTags: ["REDMIWATCH5ACTIVE"], collectionGid: "gid://shopify/Collection/664815698303" },
      { modelTags: ["REDMIWATCH5LITE"], collectionGid: "gid://shopify/Collection/664967381375" },
      { modelTags: ["REDMISMARTBAND2"], collectionGid: "gid://shopify/Collection/646092718463" },
      { modelTags: ["REDMISMARTBANDPRO"], collectionGid: "gid://shopify/Collection/646092685695" },
      { modelTags: ["SMARTBAND7"], collectionGid: "gid://shopify/Collection/646092554623" },
      { modelTags: ["SMARTBAND7PRO"], collectionGid: "gid://shopify/Collection/646092456319" },
      { modelTags: ["SMARTBAND8"], collectionGid: "gid://shopify/Collection/646092063103" },
      { modelTags: ["SMARTBAND8ACTIVE"], collectionGid: "gid://shopify/Collection/646092423551" },
      { modelTags: ["SMARTBAND8PRO"], collectionGid: "gid://shopify/Collection/646092390783" },
      { modelTags: ["SMARTBAND9"], collectionGid: "gid://shopify/Collection/646092325247" },
      { modelTags: ["SMARTBAND9ACTIVE"], collectionGid: "gid://shopify/Collection/665126371711" },
      { modelTags: ["SMARTBAND10"], collectionGid: "gid://shopify/Collection/677827117439" },
      { modelTags: ["STRATOS"], collectionGid: "gid://shopify/Collection/646094324095" },
      { modelTags: ["SUUNTO5"], collectionGid: "gid://shopify/Collection/677613240703" },
      { modelTags: ["SUUNTO7"], collectionGid: "gid://shopify/Collection/664935399807" },
      { modelTags: ["SUUNTO9-BARO"], collectionGid: "gid://shopify/Collection/664935563647" },
      { modelTags: ["SUUNTO9-PEAK"], collectionGid: "gid://shopify/Collection/664935629183" },
      { modelTags: ["SUUNTO9BARO"], collectionGid: "gid://shopify/Collection/678112395647" },
      { modelTags: ["SUUNTO9PEAK"], collectionGid: "gid://shopify/Collection/678110003583" },
      { modelTags: ["SUUNTO9PEAKPRO"], collectionGid: "gid://shopify/Collection/665166512511" },
      { modelTags: ["SUUNTORACE"], collectionGid: "gid://shopify/Collection/664843944319" },
      { modelTags: ["SUUNTORACES"], collectionGid: "gid://shopify/Collection/664844009855" },
      { modelTags: ["SUUNTORUN"], collectionGid: "gid://shopify/Collection/677832163711" },
      { modelTags: ["SUUNTOVERTICAL"], collectionGid: "gid://shopify/Collection/665165431167" },
      { modelTags: ["T-REX"], collectionGid: "gid://shopify/Collection/646094193023" },
      { modelTags: ["T-REX2"], collectionGid: "gid://shopify/Collection/646094160255" },
      { modelTags: ["T-REX3"], collectionGid: "gid://shopify/Collection/678069141887" },
      { modelTags: ["UNITE"], collectionGid: "gid://shopify/Collection/664934678911" },
      { modelTags: ["UNIVERSAL"], collectionGid: "gid://shopify/Collection/677601149311" },
      { modelTags: ["USBA-UPSELL"], collectionGid: "gid://shopify/Collection/677355618687" },
      { modelTags: ["USBC-UPSELL"], collectionGid: "gid://shopify/Collection/675106521471" },
      { modelTags: ["VANTAGEM"], collectionGid: "gid://shopify/Collection/664933794175" },
      { modelTags: ["VANTAGEM2"], collectionGid: "gid://shopify/Collection/664933826943" },
      { modelTags: ["VANTAGEM3"], collectionGid: "gid://shopify/Collection/668858843519" },
      { modelTags: ["VANTAGEV"], collectionGid: "gid://shopify/Collection/677327176063" },
      { modelTags: ["VANTAGEV2"], collectionGid: "gid://shopify/Collection/664934187391" },
      { modelTags: ["VANTAGEV3"], collectionGid: "gid://shopify/Collection/667511062911" },
      { modelTags: ["VENU"], collectionGid: "gid://shopify/Collection/646088393087" },
      { modelTags: ["VENU2PLUS"], collectionGid: "gid://shopify/Collection/646088360319" },
      { modelTags: ["VENU3S"], collectionGid: "gid://shopify/Collection/646190268799" },
      { modelTags: ["VENU4"], collectionGid: "gid://shopify/Collection/678267945343" },
      { modelTags: ["VENUSQ"], collectionGid: "gid://shopify/Collection/646088491391" },
      { modelTags: ["VENUSQ2"], collectionGid: "gid://shopify/Collection/646088425855" },
      { modelTags: ["VENUX1"], collectionGid: "gid://shopify/Collection/677870928255" },
      { modelTags: ["VIVOACTIVE6"], collectionGid: "gid://shopify/Collection/671421497727" },
      { modelTags: ["VIVOFIT4"], collectionGid: "gid://shopify/Collection/646088524159" },
      { modelTags: ["VIVOFITJR2"], collectionGid: "gid://shopify/Collection/646088556927" },
      { modelTags: ["VIVOMOVE3S"], collectionGid: "gid://shopify/Collection/646088622463" },
      { modelTags: ["VIVOMOVEHR"], collectionGid: "gid://shopify/Collection/646088753535" },
      { modelTags: ["VIVOMOVESTYLE"], collectionGid: "gid://shopify/Collection/646088786303" },
      { modelTags: ["VIVOSMART5"], collectionGid: "gid://shopify/Collection/646090850687" },
      { modelTags: ["WATCHFIT"], collectionGid: "gid://shopify/Collection/646091506047" },
      { modelTags: ["WATCHFIT2"], collectionGid: "gid://shopify/Collection/646091440511" },
      { modelTags: ["WATCHFIT3"], collectionGid: "gid://shopify/Collection/646091407743" },
      { modelTags: ["WATCHFIT4"], collectionGid: "gid://shopify/Collection/673431683455" },
      { modelTags: ["WATCHFIT4PRO"], collectionGid: "gid://shopify/Collection/673431617919" },
      { modelTags: ["WATCHFIT4PRO-FIT4"], collectionGid: "gid://shopify/Collection/672327041407" },
      { modelTags: ["WATCHFITMINI"], collectionGid: "gid://shopify/Collection/646091604351" },
      { modelTags: ["WATCHFITNEW"], collectionGid: "gid://shopify/Collection/646091473279" },
      { modelTags: ["WATCHGT"], collectionGid: "gid://shopify/Collection/646091342207" },
      { modelTags: ["WATCHGT2-42MM"], collectionGid: "gid://shopify/Collection/646091309439" },
      { modelTags: ["WATCHGT2-46MM"], collectionGid: "gid://shopify/Collection/646091276671" },
      { modelTags: ["WATCHGT2E"], collectionGid: "gid://shopify/Collection/646090981759" },
      { modelTags: ["WATCHGT2PRO"], collectionGid: "gid://shopify/Collection/646091243903" },
      { modelTags: ["WATCHGT3-42MM"], collectionGid: "gid://shopify/Collection/646091211135" },
      { modelTags: ["WATCHGT3-46MM"], collectionGid: "gid://shopify/Collection/646091014527" },
      { modelTags: ["WATCHGT3PRO-43MM"], collectionGid: "gid://shopify/Collection/646091145599" },
      { modelTags: ["WATCHGT3PRO-46MM"], collectionGid: "gid://shopify/Collection/664965546367" },
      { modelTags: ["WATCHGT4-41MM"], collectionGid: "gid://shopify/Collection/646090948991" },
      { modelTags: ["WATCHGT4-46MM"], collectionGid: "gid://shopify/Collection/646090916223" },
      { modelTags: ["WATCHGTRUNNER"], collectionGid: "gid://shopify/Collection/646091374975" },
      { modelTags: ["WHOOP"], collectionGid: "gid://shopify/Collection/677867880831" },
      { modelTags: ["WITHINGSSTEELHR36MM"], collectionGid: "gid://shopify/Collection/668269150591" },
      { modelTags: ["WITHINGSSTEELHR40MM"], collectionGid: "gid://shopify/Collection/668269183359" },
      { modelTags: ["XIAOMIWATCH2"], collectionGid: "gid://shopify/Collection/664843714943" },
      { modelTags: ["XIAOMIWATCH2PRO"], collectionGid: "gid://shopify/Collection/64694356863" },
      { modelTags: ["XIAOMIWATCHS1"], collectionGid: "gid://shopify/Collection/646094586239" },
      { modelTags: ["XIAOMIWATCHS1ACTIVE"], collectionGid: "gid://shopify/Collection/646105497983" },
      { modelTags: ["XIAOMIWATCHS3"], collectionGid: "gid://shopify/Collection/646094553471" },
      { modelTags: ["XIAOMIWATCHS4"], collectionGid: "gid://shopify/Collection/677829247359" },
      { modelTags: ["XIAOMIWATCHS4SPORT"], collectionGid: "gid://shopify/Collection/664843911551" },
      { modelTags: ["XIAOMISMARTBAND9PRO"], collectionGid: "gid://shopify/Collection/66492031615" }
    ];

    defaultMappings.forEach(mapping => {
      const tagMapping: TagMapping = {
        id: randomUUID(),
        modelTags: mapping.modelTags,
        collectionGid: mapping.collectionGid,
        createdAt: new Date(),
      };
      this.tagMappings.set(tagMapping.id, tagMapping);
    });
  }

  async getShopifyConfig(): Promise<ShopifyConfig | undefined> {
    return this.shopifyConfig;
  }

  async createOrUpdateShopifyConfig(config: InsertShopifyConfig): Promise<ShopifyConfig> {
    const newConfig: ShopifyConfig = {
      id: this.shopifyConfig?.id || randomUUID(),
      ...config,
      createdAt: this.shopifyConfig?.createdAt || new Date(),
      updatedAt: new Date(),
    };
    this.shopifyConfig = newConfig;
    return newConfig;
  }

  async getAllTagMappings(): Promise<TagMapping[]> {
    return Array.from(this.tagMappings.values());
  }

  async getTagMapping(id: string): Promise<TagMapping | undefined> {
    return this.tagMappings.get(id);
  }

  async createTagMapping(mapping: InsertTagMapping): Promise<TagMapping> {
    const newMapping: TagMapping = {
      id: randomUUID(),
      ...mapping,
      createdAt: new Date(),
    };
    this.tagMappings.set(newMapping.id, newMapping);
    return newMapping;
  }

  async updateTagMapping(id: string, updates: Partial<InsertTagMapping>): Promise<TagMapping> {
    const existing = this.tagMappings.get(id);
    if (!existing) {
      throw new Error(`Tag mapping not found: ${id}`);
    }
    const updated: TagMapping = {
      ...existing,
      ...updates,
    };
    this.tagMappings.set(id, updated);
    return updated;
  }

  async deleteTagMapping(id: string): Promise<void> {
    this.tagMappings.delete(id);
  }

  async getAllColorMappings(): Promise<ColorMapping[]> {
    return Array.from(this.colorMappings.values());
  }

  async getColorMapping(id: string): Promise<ColorMapping | undefined> {
    return this.colorMappings.get(id);
  }

  async createColorMapping(mapping: InsertColorMapping): Promise<ColorMapping> {
    const newMapping: ColorMapping = {
      id: randomUUID(),
      ...mapping,
      createdAt: new Date(),
    };
    this.colorMappings.set(newMapping.id, newMapping);
    return newMapping;
  }

  async updateColorMapping(id: string, updates: Partial<InsertColorMapping>): Promise<ColorMapping> {
    const existing = this.colorMappings.get(id);
    if (!existing) {
      throw new Error(`Color mapping with id ${id} not found`);
    }
    const updated = { ...existing, ...updates };
    this.colorMappings.set(id, updated);
    return updated;
  }

  async deleteColorMapping(id: string): Promise<void> {
    this.colorMappings.delete(id);
  }

  async bulkImportColorMappings(mappings: InsertColorMapping[]): Promise<{ imported: number }> {
    for (const mapping of mappings) {
      await this.createColorMapping(mapping);
    }
    return { imported: mappings.length };
  }

  async getCurrentScanResult(): Promise<ScanResult | undefined> {
    const results = Array.from(this.scanResults.values());
    if (results.length === 0) return undefined;
    return results.sort((a, b) => {
      const aTime = a.startedAt?.getTime() ?? 0;
      const bTime = b.startedAt?.getTime() ?? 0;
      return bTime - aTime;
    })[0];
  }

  async createScanResult(result: InsertScanResult): Promise<ScanResult> {
    const newResult: ScanResult = {
      id: randomUUID(),
      status: result.status,
      scanType: result.scanType ?? null,
      totalProducts: result.totalProducts ?? null,
      processedProducts: result.processedProducts ?? null,
      createdMetafields: result.createdMetafields ?? null,
      skippedProducts: result.skippedProducts ?? null,
      missingMappings: result.missingMappings ?? null,
      isDryRun: result.isDryRun ?? null,
      activityLog: (result.activityLog as any) ?? null,
      startedAt: new Date(),
      completedAt: null,
    };
    this.scanResults.set(newResult.id, newResult);
    return newResult;
  }

  async updateScanResult(id: string, updates: Partial<ScanResult>): Promise<ScanResult> {
    const existing = this.scanResults.get(id);
    if (!existing) {
      throw new Error(`Scan result not found: ${id}`);
    }
    const updated: ScanResult = {
      ...existing,
      ...updates,
    };
    this.scanResults.set(id, updated);
    return updated;
  }

  async getProductStats(): Promise<ProductStats | undefined> {
    return this.productStats;
  }

  async updateProductStats(stats: InsertProductStats): Promise<ProductStats> {
    const newStats: ProductStats = {
      id: this.productStats?.id || randomUUID(),
      totalProducts: stats.totalProducts ?? null,
      strapProducts: stats.strapProducts ?? null,
      withMetafields: stats.withMetafields ?? null,
      missingMetafields: stats.missingMetafields ?? null,
      lastUpdated: new Date(),
    };
    this.productStats = newStats;
    return newStats;
  }

  async getMissingMappings(): Promise<MissingMapping[]> {
    return this.missingMappings;
  }

  async updateMissingMappings(mappings: MissingMapping[]): Promise<void> {
    this.missingMappings = mappings;
  }

  async getAllScanResults(): Promise<ScanResult[]> {
    return Array.from(this.scanResults.values()).sort((a, b) => {
      const aTime = a.startedAt?.getTime() ?? 0;
      const bTime = b.startedAt?.getTime() ?? 0;
      return bTime - aTime;
    });
  }

  async getScanResult(id: string): Promise<ScanResult | undefined> {
    return this.scanResults.get(id);
  }

  async recordProductChange(change: InsertProductChange): Promise<ProductChange> {
    const newChange: ProductChange = {
      id: randomUUID(),
      scanId: change.scanId,
      productId: change.productId,
      productTitle: change.productTitle ?? null,
      originalValue: change.originalValue ?? null,
      newValue: change.newValue ?? null,
      changedAt: new Date(),
    };
    this.productChanges.set(newChange.id, newChange);
    return newChange;
  }

  async getProductChangesForScan(scanId: string): Promise<ProductChange[]> {
    return Array.from(this.productChanges.values()).filter(
      change => change.scanId === scanId
    );
  }

  async getChangedProductCount(scanId: string): Promise<number> {
    return Array.from(this.productChanges.values()).filter(
      change => change.scanId === scanId
    ).length;
  }

  private revertOperations: Map<string, RevertOperation> = new Map();

  async createRevertOperation(operation: InsertRevertOperation): Promise<RevertOperation> {
    const newOp: RevertOperation = {
      id: randomUUID(),
      scanId: operation.scanId,
      status: operation.status,
      totalChanges: operation.totalChanges ?? 0,
      processedChanges: operation.processedChanges ?? 0,
      revertedChanges: operation.revertedChanges ?? 0,
      failedChanges: operation.failedChanges ?? 0,
      startedAt: new Date(),
      completedAt: null,
    };
    this.revertOperations.set(newOp.id, newOp);
    return newOp;
  }

  async updateRevertOperation(id: string, updates: Partial<RevertOperation>): Promise<RevertOperation> {
    const existing = this.revertOperations.get(id);
    if (!existing) {
      throw new Error(`Revert operation ${id} not found`);
    }
    const updated = { ...existing, ...updates };
    this.revertOperations.set(id, updated);
    return updated;
  }

  async getRevertOperation(scanId: string): Promise<RevertOperation | undefined> {
    return Array.from(this.revertOperations.values()).find(
      op => op.scanId === scanId
    );
  }

  async bulkReplaceMappings(newMappings: Array<{ tag: string; gid: string }>): Promise<{ added: number; deleted: number; preserved: number }> {
    const newTagsSet = new Set(newMappings.map(m => m.tag));
    const existingMappings = Array.from(this.tagMappings.values());
    
    let deleted = 0;
    let preserved = 0;
    
    for (const [id, mapping] of Array.from(this.tagMappings.entries())) {
      const hasTagInNewList = mapping.modelTags.some((tag: string) => newTagsSet.has(tag));
      if (hasTagInNewList) {
        this.tagMappings.delete(id);
        deleted++;
      } else {
        preserved++;
      }
    }
    
    let added = 0;
    for (const { tag, gid } of newMappings) {
      const newMapping: TagMapping = {
        id: randomUUID(),
        modelTags: [tag],
        collectionGid: gid,
        createdAt: new Date(),
      };
      this.tagMappings.set(newMapping.id, newMapping);
      added++;
    }
    
    return { added, deleted, preserved };
  }
}

// Database Storage Implementation
export class DbStorage implements IStorage {
  private db: ReturnType<typeof drizzle>;
  private missingMappings: MissingMapping[] = [];
  public readonly initialized: Promise<void>;

  constructor() {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    
    // Add error handlers to prevent uncaught errors from crashing the app
    pool.on('error', (err) => {
      console.error('Unexpected database pool error:', err.message);
      // Don't crash the app, just log the error
    });
    
    pool.on('connect', () => {
      console.log('Database pool connection established');
    });
    
    this.db = drizzle(pool);
    this.initialized = this.initialize();
  }

  private async initialize(): Promise<void> {
    await this.initializeDefaultMappings();
    await this.initializeShopifyConfig();
  }

  private async initializeShopifyConfig(): Promise<void> {
    try {
      const domain = process.env.SHOPIFY_DOMAIN;
      const accessToken = process.env.SHOPIFY_ACCESS_TOKEN;

      if (domain && accessToken) {
        const existingConfig = await this.getShopifyConfig();
        
        if (!existingConfig || existingConfig.domain !== domain || existingConfig.accessToken !== accessToken) {
          await this.createOrUpdateShopifyConfig({ domain, accessToken });
          console.log(`✓ Shopify configuration initialized from environment variables: ${domain}`);
        } else {
          console.log(`✓ Shopify configuration already up to date: ${domain}`);
        }
      } else {
        console.log("ℹ Shopify credentials not provided in environment variables; skipping auto-initialization");
      }
    } catch (error) {
      console.error("Error initializing Shopify configuration:", error);
    }
  }

  private async initializeDefaultMappings(): Promise<void> {
    try {
      // Check if mappings already exist (preserve existing data)
      const existingMappings = await this.db.select().from(tagMappings);
      
      if (existingMappings.length > 0) {
        console.log(`✓ Tag mappings already initialized: ${existingMappings.length} total mappings`);
        return;
      }

      // Only seed if database is empty - Load all 87 default mappings
      const defaultMappings = [
        { modelTags: ["APPLEWATCH"], collectionGid: "gid://shopify/Collection/646072631679" },
        { modelTags: ["GALAXYWATCHULTRA"], collectionGid: "gid://shopify/Collection/646077940095" },
        { modelTags: ["GALAXYWATCH7-44MM"], collectionGid: "gid://shopify/Collection/646077972863" },
        { modelTags: ["GALAXYWATCH7-40MM"], collectionGid: "gid://shopify/Collection/646078005631" },
        { modelTags: ["GALAXYWATCH6-40MM"], collectionGid: "gid://shopify/Collection/646078628223" },
        { modelTags: ["GALAXYWATCH6-44MM"], collectionGid: "gid://shopify/Collection/646078660991" },
        { modelTags: ["GALAXYWATCH6-CLASSIC47MM"], collectionGid: "gid://shopify/Collection/646078824831" },
        { modelTags: ["GALAXYWATCH6-CLASSIC43MM"], collectionGid: "gid://shopify/Collection/646078955903" },
        { modelTags: ["GALAXYWATCH5-44MM"], collectionGid: "gid://shopify/Collection/646079283583" },
        { modelTags: ["GALAXYWATCH5-40MM"], collectionGid: "gid://shopify/Collection/646079611263" },
        { modelTags: ["GALAXYWATCH5-PRO"], collectionGid: "gid://shopify/Collection/646079676799" },
        { modelTags: ["GALAXYWATCH4-40MM"], collectionGid: "gid://shopify/Collection/646079807871" },
        { modelTags: ["GALAXYWATCH4-44MM"], collectionGid: "gid://shopify/Collection/646079840639" },
        { modelTags: ["GALAXYWATCH4-CLASSIC46MM"], collectionGid: "gid://shopify/Collection/646080004479" },
        { modelTags: ["GALAXYWATCH4-CLASSIC42MM"], collectionGid: "gid://shopify/Collection/646080037247" },
        { modelTags: ["GALAXYWATCH3-45MM"], collectionGid: "gid://shopify/Collection/646080102783" },
        { modelTags: ["GALAXYWATCH3-41MM"], collectionGid: "gid://shopify/Collection/646080168319" },
        { modelTags: ["GALAXYWATCH-42MM"], collectionGid: "gid://shopify/Collection/646080430463" },
        { modelTags: ["GALAXYWATCH-46MM"], collectionGid: "gid://shopify/Collection/646080463231" },
        { modelTags: ["GALAXYWATCH-FE"], collectionGid: "gid://shopify/Collection/646080528767" },
        { modelTags: ["GALAXYWATCH-ACTIVE"], collectionGid: "gid://shopify/Collection/646086558079" },
        { modelTags: ["GALAXYWATCH-ACTIVE2-44MM"], collectionGid: "gid://shopify/Collection/646086590847" },
        { modelTags: ["GEARS3"], collectionGid: "gid://shopify/Collection/646086656383" },
        { modelTags: ["GEARSPORT"], collectionGid: "gid://shopify/Collection/646086689151" },
        { modelTags: ["VIVOACTIVE5"], collectionGid: "gid://shopify/Collection/646086754687" },
        { modelTags: ["VIVOACTIVE4"], collectionGid: "gid://shopify/Collection/646086787455" },
        { modelTags: ["VIVOACTIVE4S"], collectionGid: "gid://shopify/Collection/646086820223" },
        { modelTags: ["GEARFIT2"], collectionGid: "gid://shopify/Collection/646086852991" },
        { modelTags: ["VIVOACTIVE3"], collectionGid: "gid://shopify/Collection/646086885759" },
        { modelTags: ["GALAXYFIT3"], collectionGid: "gid://shopify/Collection/646086918527" },
        { modelTags: ["GALAXYFIT2"], collectionGid: "gid://shopify/Collection/646086951295" },
        { modelTags: ["FENIX8-51MM"], collectionGid: "gid://shopify/Collection/646086984063" },
        { modelTags: ["GALAXYFIT"], collectionGid: "gid://shopify/Collection/646087016831" },
        { modelTags: ["FENIX8-47MM"], collectionGid: "gid://shopify/Collection/646087049599" },
        { modelTags: ["GALAXYFITE"], collectionGid: "gid://shopify/Collection/646087082367" },
        { modelTags: ["FENIX8-43MM"], collectionGid: "gid://shopify/Collection/646087115135" },
        { modelTags: ["CHARGE6"], collectionGid: "gid://shopify/Collection/646087147903" },
        { modelTags: ["CHARGE5"], collectionGid: "gid://shopify/Collection/646087180671" },
        { modelTags: ["CHARGE4"], collectionGid: "gid://shopify/Collection/646087213439" },
        { modelTags: ["CHARGE3"], collectionGid: "gid://shopify/Collection/646087246207" },
        { modelTags: ["CHARGE2"], collectionGid: "gid://shopify/Collection/646087278975" },
        { modelTags: ["VERSA4"], collectionGid: "gid://shopify/Collection/646087311743" },
        { modelTags: ["VERSA3"], collectionGid: "gid://shopify/Collection/646087344511" },
        { modelTags: ["VERSA2"], collectionGid: "gid://shopify/Collection/646087377279" },
        { modelTags: ["VERSA"], collectionGid: "gid://shopify/Collection/646087410047" },
        { modelTags: ["FENIX7X"], collectionGid: "gid://shopify/Collection/646087442815" },
        { modelTags: ["INSPIRE3"], collectionGid: "gid://shopify/Collection/646087475583" },
        { modelTags: ["INSPIRE2"], collectionGid: "gid://shopify/Collection/646087508351" },
        { modelTags: ["INSPIRE"], collectionGid: "gid://shopify/Collection/646087541119" },
        { modelTags: ["SENSE2"], collectionGid: "gid://shopify/Collection/646087573887" },
        { modelTags: ["SENSE"], collectionGid: "gid://shopify/Collection/646087606655" },
        { modelTags: ["FENIX7"], collectionGid: "gid://shopify/Collection/646087639423" },
        { modelTags: ["LUXE"], collectionGid: "gid://shopify/Collection/646087672191" },
        { modelTags: ["FENIX7S"], collectionGid: "gid://shopify/Collection/646087704959" },
        { modelTags: ["ALTA"], collectionGid: "gid://shopify/Collection/646087737727" },
        { modelTags: ["IONIC"], collectionGid: "gid://shopify/Collection/646087770495" },
        { modelTags: ["ACE3"], collectionGid: "gid://shopify/Collection/646087803263" },
        { modelTags: ["ACE2"], collectionGid: "gid://shopify/Collection/646087836031" },
        { modelTags: ["FENIX6X"], collectionGid: "gid://shopify/Collection/646087868799" },
        { modelTags: ["FENIX5X"], collectionGid: "gid://shopify/Collection/646087901567" },
        { modelTags: ["FENIX6"], collectionGid: "gid://shopify/Collection/646087934335" },
        { modelTags: ["FENIX5"], collectionGid: "gid://shopify/Collection/646087967103" },
        { modelTags: ["FENIX6S"], collectionGid: "gid://shopify/Collection/646087999871" },
        { modelTags: ["FENIX5S"], collectionGid: "gid://shopify/Collection/646088032639" },
        { modelTags: ["FENIX3"], collectionGid: "gid://shopify/Collection/646088098175" },
        { modelTags: ["FENIXE"], collectionGid: "gid://shopify/Collection/646088163711" },
        { modelTags: ["VENU3"], collectionGid: "gid://shopify/Collection/646088196479" },
        { modelTags: ["VENU2"], collectionGid: "gid://shopify/Collection/646088229247" },
        { modelTags: ["TOOLKIT"], collectionGid: "gid://shopify/Collection/646088294783" },
        { modelTags: ["VENU2S"], collectionGid: "gid://shopify/Collection/646088327551" },
        { modelTags: ["WATCHGT6-41MM"], collectionGid: "gid://shopify/Collection/678444269951" },
        { modelTags: ["WATCHGT6-46MM"], collectionGid: "gid://shopify/Collection/678464029055" },
        { modelTags: ["FORERUNNER265S"], collectionGid: "gid://shopify/Collection/678459736447" },
        { modelTags: ["NOMAD"], collectionGid: "gid://shopify/Collection/678456885631" },
        { modelTags: ["CMFWATCHPRO3"], collectionGid: "gid://shopify/Collection/678455411071" },
        { modelTags: ["TICWATCHPRO5ENDURO"], collectionGid: "gid://shopify/Collection/678444368255" },
        { modelTags: ["SCANWATCH2-38MM"], collectionGid: "gid://shopify/Collection/678444138879" },
        { modelTags: ["SCANWATCHLIGHT"], collectionGid: "gid://shopify/Collection/678444040575" },
        { modelTags: ["WITHINGSSTEELHRSPORT"], collectionGid: "gid://shopify/Collection/678442434943" },
        { modelTags: ["SCANWATCHNOVA"], collectionGid: "gid://shopify/Collection/678443254143" },
        { modelTags: ["SCANWATCH2-42MM"], collectionGid: "gid://shopify/Collection/678443057535" },
        { modelTags: ["SPARK"], collectionGid: "gid://shopify/Collection/678327157119" },
        { modelTags: ["RUNNER3"], collectionGid: "gid://shopify/Collection/678327124351" },
        { modelTags: ["ADVENTURER"], collectionGid: "gid://shopify/Collection/678327091583" },
        { modelTags: ["GOLFER2"], collectionGid: "gid://shopify/Collection/678327058815" },
        { modelTags: ["RUNNER2"], collectionGid: "gid://shopify/Collection/678326993279" },
        { modelTags: ["GRITXPRO"], collectionGid: "gid://shopify/Collection/678326698367" }
      ];

      await this.db.insert(tagMappings).values(defaultMappings);
      console.log(`✓ Tag mappings initialized: ${defaultMappings.length} default mappings created`);
    } catch (error) {
      console.error("Fatal error initializing default mappings:", error);
      throw error;
    }
  }

  async getShopifyConfig(): Promise<ShopifyConfig | undefined> {
    const results = await this.db.select().from(shopifyConfig).limit(1);
    return results[0];
  }

  async createOrUpdateShopifyConfig(config: InsertShopifyConfig): Promise<ShopifyConfig> {
    const existing = await this.getShopifyConfig();
    
    if (existing) {
      const updated = await this.db
        .update(shopifyConfig)
        .set({ ...config, updatedAt: new Date() })
        .where(eq(shopifyConfig.id, existing.id))
        .returning();
      return updated[0];
    } else {
      const created = await this.db.insert(shopifyConfig).values(config).returning();
      return created[0];
    }
  }

  async getAllTagMappings(): Promise<TagMapping[]> {
    return await this.db.select().from(tagMappings);
  }

  async getTagMapping(id: string): Promise<TagMapping | undefined> {
    const results = await this.db
      .select()
      .from(tagMappings)
      .where(eq(tagMappings.id, id))
      .limit(1);
    return results[0];
  }

  async createTagMapping(mapping: InsertTagMapping): Promise<TagMapping> {
    const created = await this.db.insert(tagMappings).values(mapping).returning();
    return created[0];
  }

  async updateTagMapping(id: string, updates: Partial<InsertTagMapping>): Promise<TagMapping> {
    const updated = await this.db
      .update(tagMappings)
      .set(updates)
      .where(eq(tagMappings.id, id))
      .returning();
    
    if (updated.length === 0) {
      throw new Error(`Tag mapping not found: ${id}`);
    }
    return updated[0];
  }

  async deleteTagMapping(id: string): Promise<void> {
    await this.db.delete(tagMappings).where(eq(tagMappings.id, id));
  }

  async getAllColorMappings(): Promise<ColorMapping[]> {
    return await this.db.select().from(colorMappings);
  }

  async getColorMapping(id: string): Promise<ColorMapping | undefined> {
    const result = await this.db.select().from(colorMappings).where(eq(colorMappings.id, id));
    return result[0];
  }

  async createColorMapping(mapping: InsertColorMapping): Promise<ColorMapping> {
    const created = await this.db.insert(colorMappings).values(mapping).returning();
    return created[0];
  }

  async updateColorMapping(id: string, updates: Partial<InsertColorMapping>): Promise<ColorMapping> {
    const updated = await this.db.update(colorMappings).set(updates).where(eq(colorMappings.id, id)).returning();
    if (!updated[0]) {
      throw new Error(`Color mapping with id ${id} not found`);
    }
    return updated[0];
  }

  async deleteColorMapping(id: string): Promise<void> {
    await this.db.delete(colorMappings).where(eq(colorMappings.id, id));
  }

  async bulkImportColorMappings(mappings: InsertColorMapping[]): Promise<{ imported: number }> {
    if (mappings.length === 0) {
      return { imported: 0 };
    }
    await this.db.insert(colorMappings).values(mappings);
    return { imported: mappings.length };
  }

  async getCurrentScanResult(): Promise<ScanResult | undefined> {
    const results = await this.db
      .select()
      .from(scanResults)
      .orderBy(desc(scanResults.startedAt))
      .limit(1);
    return results[0];
  }

  async createScanResult(result: InsertScanResult): Promise<ScanResult> {
    const created = await this.db
      .insert(scanResults)
      .values(result as any)
      .returning();
    return created[0];
  }

  async updateScanResult(id: string, updates: Partial<ScanResult>): Promise<ScanResult> {
    const updated = await this.db
      .update(scanResults)
      .set(updates)
      .where(eq(scanResults.id, id))
      .returning();
    
    if (updated.length === 0) {
      throw new Error(`Scan result not found: ${id}`);
    }
    return updated[0];
  }

  async getProductStats(): Promise<ProductStats | undefined> {
    const results = await this.db
      .select()
      .from(productStats)
      .orderBy(desc(productStats.lastUpdated))
      .limit(1);
    return results[0];
  }

  async updateProductStats(stats: InsertProductStats): Promise<ProductStats> {
    const existing = await this.getProductStats();
    
    if (existing) {
      const updated = await this.db
        .update(productStats)
        .set({ ...stats, lastUpdated: new Date() })
        .where(eq(productStats.id, existing.id))
        .returning();
      return updated[0];
    } else {
      const created = await this.db.insert(productStats).values(stats).returning();
      return created[0];
    }
  }

  async getMissingMappings(): Promise<MissingMapping[]> {
    return this.missingMappings;
  }

  async updateMissingMappings(mappings: MissingMapping[]): Promise<void> {
    this.missingMappings = mappings;
  }

  async getAllScanResults(): Promise<ScanResult[]> {
    // Only return 50 most recent scans for performance
    return await this.db
      .select()
      .from(scanResults)
      .orderBy(desc(scanResults.startedAt))
      .limit(50);
  }

  async getScanResult(id: string): Promise<ScanResult | undefined> {
    const results = await this.db
      .select()
      .from(scanResults)
      .where(eq(scanResults.id, id))
      .limit(1);
    return results[0];
  }

  async recordProductChange(change: InsertProductChange): Promise<ProductChange> {
    const created = await this.db
      .insert(productChanges)
      .values(change)
      .returning();
    return created[0];
  }

  async getProductChangesForScan(scanId: string): Promise<ProductChange[]> {
    return await this.db
      .select()
      .from(productChanges)
      .where(eq(productChanges.scanId, scanId));
  }

  async getChangedProductCount(scanId: string): Promise<number> {
    const changes = await this.getProductChangesForScan(scanId);
    return changes.length;
  }

  async createRevertOperation(operation: InsertRevertOperation): Promise<RevertOperation> {
    const created = await this.db
      .insert(revertOperations)
      .values(operation)
      .returning();
    return created[0];
  }

  async updateRevertOperation(id: string, updates: Partial<RevertOperation>): Promise<RevertOperation> {
    const updated = await this.db
      .update(revertOperations)
      .set(updates)
      .where(eq(revertOperations.id, id))
      .returning();
    
    if (updated.length === 0) {
      throw new Error(`Revert operation not found: ${id}`);
    }
    return updated[0];
  }

  async getRevertOperation(scanId: string): Promise<RevertOperation | undefined> {
    const results = await this.db
      .select()
      .from(revertOperations)
      .where(eq(revertOperations.scanId, scanId))
      .orderBy(desc(revertOperations.startedAt))
      .limit(1);
    return results[0];
  }

  async bulkReplaceMappings(newMappings: Array<{ tag: string; gid: string }>): Promise<{ added: number; deleted: number; preserved: number }> {
    const newTagsSet = new Set(newMappings.map(m => m.tag));
    const existingMappings = await this.db.select().from(tagMappings);
    
    let deleted = 0;
    let preserved = 0;
    
    for (const mapping of existingMappings) {
      const hasTagInNewList = mapping.modelTags.some(tag => newTagsSet.has(tag));
      if (hasTagInNewList) {
        await this.db.delete(tagMappings).where(eq(tagMappings.id, mapping.id));
        deleted++;
      } else {
        preserved++;
      }
    }
    
    let added = 0;
    for (const { tag, gid } of newMappings) {
      await this.db.insert(tagMappings).values({
        modelTags: [tag],
        collectionGid: gid,
      });
      added++;
    }
    
    console.log(`✓ Bulk replace complete: ${added} added, ${deleted} deleted, ${preserved} preserved`);
    return { added, deleted, preserved };
  }
}

export const storage = new DbStorage();
