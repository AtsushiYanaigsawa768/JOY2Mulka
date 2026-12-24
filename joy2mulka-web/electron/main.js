const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const https = require('https');
const { pathToFileURL } = require('url');

// =============================================================================
// JOA Ranking URLs (from ranking_fetcher.py)
// =============================================================================
// Forest race rankings (Long/Middle distance)
const RANKING_URLS_FOREST = {
  'M': 'https://japan-o-entry.com/ranking/ranking/ranking_index/5/39',
  'W': 'https://japan-o-entry.com/ranking/ranking/ranking_index/5/46',
};

// Sprint race rankings
const RANKING_URLS_SPRINT = {
  'M': 'https://japan-o-entry.com/ranking/ranking/ranking_index/17/85',
  'W': 'https://japan-o-entry.com/ranking/ranking/ranking_index/17/86',
};

/**
 * Get ranking URL for a class based on race type
 * @param {string} baseClass - Base class name (e.g., "M21", "W21", "ME", "WE")
 * @param {string} raceType - Race type: "forest" or "sprint"
 * @returns {string|null} - Ranking URL or null if not available
 */
function getRankingUrl(baseClass, raceType = 'forest') {
  // Extract gender from class name (first character: M or W)
  const gender = baseClass.charAt(0).toUpperCase();
  if (gender !== 'M' && gender !== 'W') {
    return null;
  }

  const urls = raceType === 'sprint' ? RANKING_URLS_SPRINT : RANKING_URLS_FOREST;
  return urls[gender] || null;
}

const ALLOWED_HOST = 'japan-o-entry.com';
const REQUEST_TIMEOUT_MS = 30000;
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;

/** One HTTPS GET, following redirects only within ALLOWED_HOST */
function requestOnce(url, redirectsLeft = MAX_REDIRECTS) {
  return new Promise((resolve, reject) => {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' || hostname !== ALLOWED_HOST) {
      reject(new Error(`許可されていない接続先です: ${protocol}//${hostname}`));
      return;
    }

    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft === 0) {
          reject(new Error('リダイレクトが多すぎます'));
          return;
        }
        resolve(requestOnce(new URL(res.headers.location, url).href, redirectsLeft - 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }

      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          reject(new Error('応答が大きすぎます'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });

    // Overall deadline: the `timeout` option only reports an idle socket
    const timer = setTimeout(
      () => req.destroy(new Error('接続がタイムアウトしました')),
      REQUEST_TIMEOUT_MS
    );
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
  });
}

/**
 * Fetch HTML content from URL
 */
async function fetchUrl(url, retries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestOnce(url);
    } catch (err) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

/**
 * Parse ranking table from HTML
 * Looks for tables with ranking data (順位 and 氏名 columns)
 */
function parseRankingTable(html) {
  const rankings = [];

  // Find all tables
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tableMatch;

  while ((tableMatch = tableRegex.exec(html)) !== null) {
    const tableContent = tableMatch[1];

    // Check if this table has the ranking headers
    if (!tableContent.includes('順位') || !tableContent.includes('氏名')) {
      continue;
    }

    // Parse rows
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch;
    let headerIndices = null;

    while ((rowMatch = rowRegex.exec(tableContent)) !== null) {
      const rowContent = rowMatch[1];

      // Parse cells
      const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
      const cells = [];
      let cellMatch;

      while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
        // Strip HTML tags and trim
        const cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
        cells.push(cellText);
      }

      if (cells.length === 0) continue;

      // Check if this is a header row
      if (headerIndices === null) {
        const rankIdx = cells.findIndex(c => c === '順位');
        const nameIdx = cells.findIndex(c => c === '氏名');

        if (rankIdx !== -1 && nameIdx !== -1) {
          headerIndices = { rank: rankIdx, name: nameIdx };
          continue;
        }
      }

      // Parse data row
      if (headerIndices && cells.length > Math.max(headerIndices.rank, headerIndices.name)) {
        const rankStr = cells[headerIndices.rank];
        const nameStr = cells[headerIndices.name];

        const rank = parseInt(rankStr, 10);
        if (!isNaN(rank) && nameStr) {
          rankings.push({ name: nameStr, rank });
        }
      }
    }

    // If we found rankings in this table, return them
    if (rankings.length > 0) {
      return rankings;
    }
  }

  return rankings;
}

/**
 * Fetch rankings for a specific class
 * @param {string} baseClass - Base class name (e.g., "M21", "W21")
 * @param {number} maxRank - Maximum rank to fetch (default 1000)
 * @param {string} raceType - Race type: "forest" or "sprint"
 */
async function fetchClassRankings(baseClass, maxRank = 1000, raceType = 'forest') {
  const baseUrl = getRankingUrl(baseClass, raceType);
  if (!baseUrl) {
    console.log(`No ranking URL for class ${baseClass} (race type: ${raceType})`);
    return [];
  }

  const allRankings = [];

  // Calculate number of pages (50 entries per page)
  const pagesNeeded = Math.ceil(maxRank / 50);

  console.log(`Fetching rankings for ${baseClass} (${pagesNeeded} pages)...`);

  for (let page = 0; page < pagesNeeded; page++) {
    const url = page === 0 ? baseUrl : `${baseUrl}/${page}`;

    let pageRankings;
    try {
      pageRankings = parseRankingTable(await fetchUrl(url));
    } catch (err) {
      // A partial list would split a class unfairly without anyone noticing
      throw new Error(`ランキングの取得に失敗しました（${page + 1}ページ目）: ${err.message}`);
    }

    if (pageRankings.length === 0) {
      if (page === 0) {
        throw new Error('ランキング表が見つかりません（サイトの構成が変わった可能性があります）');
      }
      break; // past the last page
    }

    for (const entry of pageRankings) {
      if (entry.rank <= maxRank) {
        allRankings.push(entry);
      }
    }

    // Be nice to the server
    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`Retrieved ${allRankings.length} rankings for ${baseClass}`);
  return allRankings;
}

// =============================================================================
// IPC Handlers
// =============================================================================

const INDEX_PATH = path.join(__dirname, '../dist/index.html');

/** Only the bundled page may use the IPC API */
function assertTrustedSender(event) {
  const url = event.senderFrame ? event.senderFrame.url.split(/[?#]/)[0] : '';
  if (url !== pathToFileURL(INDEX_PATH).href) {
    throw new Error('Untrusted IPC sender');
  }
}

function assertRankingArgs(baseClasses, maxRank, raceType) {
  if (
    !Array.isArray(baseClasses) ||
    baseClasses.length > 200 ||
    !baseClasses.every((c) => typeof c === 'string' && c.length <= 100) ||
    !Number.isInteger(maxRank) || maxRank < 1 || maxRank > 5000 ||
    (raceType !== 'forest' && raceType !== 'sprint')
  ) {
    throw new Error('Invalid ranking request');
  }
}

ipcMain.handle('fetch-rankings', async (event, baseClass, maxRank = 1000, raceType = 'forest') => {
  try {
    assertTrustedSender(event);
    assertRankingArgs([baseClass], maxRank, raceType);
    const rankings = await fetchClassRankings(baseClass, maxRank, raceType);
    return { rankings };
  } catch (err) {
    return { rankings: [], error: err.message };
  }
});

ipcMain.handle('fetch-multiple-rankings', async (event, baseClasses, maxRank = 1000, raceType = 'forest') => {
  try {
    assertTrustedSender(event);
    assertRankingArgs(baseClasses, maxRank, raceType);

    // M20 and M21 share one list, so fetch each URL once.
    // Sequential to be nice to the server.
    const byUrl = new Map();
    const rankings = {};
    for (const baseClass of baseClasses) {
      const url = getRankingUrl(baseClass, raceType);
      if (!byUrl.has(url)) {
        byUrl.set(url, await fetchClassRankings(baseClass, maxRank, raceType));
      }
      rankings[baseClass] = byUrl.get(url);
    }
    return { rankings };
  } catch (err) {
    console.error('Error fetching rankings:', err);
    return { rankings: {}, error: err.message };
  }
});

// =============================================================================
// Window Creation
// =============================================================================

function createWindow() {
  console.log('Creating window...');

  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    title: 'JOY2Mulka - スタートリスト生成ツール',
  });

  // The app is a single local page: never navigate away (e.g. a file dropped
  // outside a drop zone), open windows, or grant web permissions.
  const { webContents } = mainWindow;
  webContents.on('will-navigate', (event) => event.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));

  // Load the built app
  console.log('Loading:', INDEX_PATH);

  mainWindow.loadFile(INDEX_PATH)
    .then(() => {
      console.log('File loaded successfully');
    })
    .catch((err) => {
      console.error('Failed to load file:', err);
    });

  // Remove menu bar
  mainWindow.setMenuBarVisibility(false);

  // Open DevTools in development
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
