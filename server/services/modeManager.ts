import type { AppMode, AppModeStatus } from "@shared/schema";

class ModeManager {
  private currentMode: AppMode = 'upsell';
  private activeScanId: string | null = null;
  
  setMode(mode: AppMode): void {
    // Allow mode switching even during scans - users can view other editors
    // but can't start a new scan (protected in startScan method)
    this.currentMode = mode;
  }
  
  getMode(): AppMode {
    return this.currentMode;
  }
  
  startScan(scanId: string, mode: AppMode): void {
    if (this.activeScanId) {
      throw new Error(`A scan is already running. Please wait for it to complete.`);
    }
    if (this.currentMode !== mode) {
      throw new Error(`Cannot start ${mode} scan while in ${this.currentMode} mode`);
    }
    this.activeScanId = scanId;
  }
  
  endScan(): void {
    this.activeScanId = null;
  }
  
  getStatus(): AppModeStatus {
    return {
      mode: this.currentMode,
      scanRunning: this.activeScanId !== null,
      scanId: this.activeScanId || undefined
    };
  }
  
  isScanning(): boolean {
    return this.activeScanId !== null;
  }
}

export const modeManager = new ModeManager();
