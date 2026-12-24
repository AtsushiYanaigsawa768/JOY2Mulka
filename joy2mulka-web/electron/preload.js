const { contextBridge, ipcRenderer } = require('electron');

/**
 * Expose protected methods that allow the renderer process to
 * communicate with the main process via IPC.
 */
contextBridge.exposeInMainWorld('electronAPI', {
  /**
   * Fetch rankings for multiple classes in parallel
   * @param {string[]} baseClasses - Array of base class names
   * @param {number} maxRank - Maximum rank to fetch
   * @param {string} raceType - Race type: "forest" or "sprint" (default "forest")
   * @returns {Promise<{rankings: {[className: string]: Array<{name: string, rank: number}>}, error?: string}>}
   */
  fetchMultipleRankings: (baseClasses, maxRank = 1000, raceType = 'forest') => {
    return ipcRenderer.invoke('fetch-multiple-rankings', baseClasses, maxRank, raceType);
  },

  /**
   * Check if running in Electron environment
   * @returns {boolean}
   */
  isElectron: () => true,
});
