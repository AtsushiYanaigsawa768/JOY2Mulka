/**
 * TypeScript declarations for Electron API exposed via preload.js
 */

export type RaceType = 'forest' | 'sprint';

export interface RankingData {
  name: string;
  rank: number;
}

export interface FetchMultipleRankingsResult {
  rankings: Record<string, RankingData[]>;
  error?: string;
}

export interface ElectronAPI {
  /**
   * Fetch rankings for multiple classes in parallel
   * @param baseClasses - Array of base class names
   * @param maxRank - Maximum rank to fetch (default 1000)
   * @param raceType - Race type: "forest" or "sprint" (default "forest")
   */
  fetchMultipleRankings: (
    baseClasses: string[],
    maxRank?: number,
    raceType?: RaceType
  ) => Promise<FetchMultipleRankingsResult>;

  /**
   * Check if running in Electron environment
   */
  isElectron: () => boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
