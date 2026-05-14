// ─── FreshRSS Module (StorageBerry RSS Reader) ──────────────────────────────
// Per-user RSS feed reader with custom CSS theme support
const https = require('https');
const http = require('http');
const { v4: uuidv4 } = require('uuid');
const { parseString } = require('xml2js');

module.exports = function(app, dbData, saveDB, getUserData, getUserDir, fs, path) {

  // ─── Helpers ────────────────────────────────────────────────────────────────
  function getRssData(username) {
    if (!dbData.userData) dbData.userData = {};
    if (!dbData.userData[username]) dbData.userData[username] = {};
    if (!dbData.userData[username].rss) {
      dbData.userData[username].rss = {
        feeds: [],
        articles: [],
        settings: {
          refreshInterval: 5, // Reduced to 5 minutes for faster sync
          maxArticlesPerFeed: 100,
          theme: 'default',
          customCss: '',
          readOnScroll: false,
          showImages: true,
          fontSize: 'default',
          layout: 'list' // list | card | magazine
        }
      };
    }
    const rss = dbData.userData[username].rss;
    if (!rss.feeds) rss.feeds = [];
    if (!rss.articles) rss.articles = [];
    if (!rss.settings) rss.settings = { refreshInterval: 30, maxArticlesPerFeed: 100, theme: 'default', customCss: '', readOnScroll: false, showImages: true, fontSize: 'default', layout: 'list' };
    return rss;
  }

  // ─── CSS Themes Directory ──────────────────────────────────────────────────
  const THEMES_DIR = path.join(__dirname, 'freshrss-themes');
  fs.ensureDirSync(THEMES_DIR);

  // Get available themes
  function getAvailableThemes() {
    const themes = [];
    try {
      fs.readdirSync(THEMES_DIR).forEach(dir => {
        const metaPath = path.join(THEMES_DIR, dir, 'meta.json');
        const cssPath = path.join(THEMES_DIR, dir, 'theme.css');
        if (fs.existsSync(cssPath)) {
          let meta = { id: dir, name: dir, author: 'Unknown', description: '' };
          if (fs.existsSync(metaPath)) {
            try { meta = Object.assign(meta, fs.readJsonSync(metaPath)); } catch(e) {}
          }
          meta.id = dir;
          themes.push(meta);
        }
      });
    } catch(e) {}
    return themes;
  }

  // ─── Anti-Bot Fetching Engine (User-Agent Rotation & Proxies) ───────────────
  
  const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
  ];

  function getRandomUserAgent() {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function rawFetch(targetUrl, timeout = 15000, redirectCount = 0) {
    if (redirectCount > 5) return Promise.reject(new Error('Too many redirects'));

    return new Promise((resolve, reject) => {
      const proto = targetUrl.startsWith('https') ? https : http;
      let parsedUrl;
      try { parsedUrl = new URL(targetUrl); } catch(e) { return reject(e); }
      
      const req = proto.get(targetUrl, { 
        headers: { 
          'User-Agent': getRandomUserAgent(),
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,tr;q=0.8,de;q=0.7',
          'Accept-Encoding': 'identity',
          'Cache-Control': 'max-age=0',
          'Upgrade-Insecure-Requests': '1',
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'cross-site',
          'Referer': parsedUrl.origin + '/',
          'DNT': '1'
        },
        timeout 
      }, (res) => {
        // Follow redirects
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          let redirectUrl = res.headers.location;
          if (redirectUrl.startsWith('/')) redirectUrl = parsedUrl.origin + redirectUrl;
          return rawFetch(redirectUrl, timeout, redirectCount + 1).then(resolve).catch(reject);
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let data = '';
        res.setEncoding('utf8');
        res.on('data', c => data += c);
        res.on('end', () => resolve(data));
        res.on('error', reject);
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    });
  }

  async function fetchUrl(url, timeout = 15000) {
    // 1. Behavioral Jitter: Delay slightly to avoid exact timing signatures (100-500ms)
    await sleep(Math.floor(Math.random() * 400) + 100);

    // Strategy 1: Direct fetch with rotated UA and realistic headers
    try {
      const data = await rawFetch(url, timeout);
      if (data.includes('<rss') || data.includes('<feed') || data.includes('<channel') || data.includes('<?xml')) {
        return data;
      }
      if (data.includes('Just a moment') || data.includes('cf-mitigated') || data.includes('challenge-platform')) {
        throw new Error('Cloudflare challenge detected');
      }
      return data;
    } catch(directErr) {
      console.log(`[FreshRSS] Direct fetch failed for ${url}: ${directErr.message}, trying proxies...`);
    }

    // Strategy 2: Proxy Rotation (simulate Residential IP routing)
    const proxyUrls = [
      `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
      `https://corsproxy.io/?${encodeURIComponent(url)}`,
      `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`
    ];

    // Shuffle proxies for random rotation
    proxyUrls.sort(() => Math.random() - 0.5);

    for (const proxyUrl of proxyUrls) {
      try {
        const data = await rawFetch(proxyUrl, timeout);
        if (data && (data.includes('<rss') || data.includes('<feed') || data.includes('<channel') || data.includes('<?xml'))) {
          console.log(`[FreshRSS] Proxy fetch succeeded for ${url}`);
          return data;
        }
      } catch(e) {
        // Continue to next proxy
      }
    }

    throw new Error('Bu site Cloudflare gibi gelişmiş bir anti-bot duvarı kullanıyor ve RSS beslemesine şu an ulaşılamıyor.');
  }

  // ─── Parse RSS/Atom feed ──────────────────────────────────────────────────
  function parseFeed(xml, feedId, feedUrl) {
    return new Promise((resolve, reject) => {
      parseString(xml, { explicitArray: false, trim: true, normalizeTags: true }, (err, result) => {
        if (err) return reject(err);
        const articles = [];
        try {
          // RSS 2.0
          if (result.rss && result.rss.channel) {
            const ch = result.rss.channel;
            const feedTitle = ch.title || '';
            const feedDescription = ch.description || '';
            const feedImage = ch.image ? (ch.image.url || '') : '';
            const items = Array.isArray(ch.item) ? ch.item : (ch.item ? [ch.item] : []);
            items.forEach(item => {
              const rawContent = item['content:encoded'] || item.content || item.description || '';
              const getText = (val) => {
                if (!val) return '';
                if (typeof val === 'string') return val;
                if (Array.isArray(val)) return getText(val[0]);
                if (typeof val === 'object') {
                  let str = val._ || '';
                  for (const key of Object.keys(val)) {
                    if (key !== '_' && key !== '$') {
                      const child = val[key];
                      if (Array.isArray(child)) {
                        child.forEach(c => {
                          const attrs = c && c.$ ? Object.entries(c.$).map(([a,v])=>` ${a}="${v}"`).join('') : '';
                          str += `<${key}${attrs}>${getText(c)}</${key}>`;
                        });
                      } else {
                        const attrs = child && child.$ ? Object.entries(child.$).map(([a,v])=>` ${a}="${v}"`).join('') : '';
                        str += `<${key}${attrs}>${getText(child)}</${key}>`;
                      }
                    }
                  }
                  return str;
                }
                return String(val);
              };
              const strContent = getText(rawContent);
              
              let image = '';
              if (item['media:content']) {
                const mc = Array.isArray(item['media:content']) ? item['media:content'][0] : item['media:content'];
                image = mc.$?.url || mc.url || '';
              }
              if (!image && item['media:thumbnail']) {
                const mt = Array.isArray(item['media:thumbnail']) ? item['media:thumbnail'][0] : item['media:thumbnail'];
                image = mt.$?.url || mt.url || '';
              }
              if (!image && item.enclosure) {
                const enc = Array.isArray(item.enclosure) ? item.enclosure[0] : item.enclosure;
                if (enc.$?.type?.startsWith('image/')) image = enc.$.url || enc.$.href;
              }
              
              if (!image && strContent) {
                const m = strContent.match(/<img[^>]+src="([^">]+)"/i);
                if (m) image = m[1];
              }

              let guid = item.guid ? (typeof item.guid === 'object' ? item.guid._ : item.guid) : item.link || uuidv4();
              if (typeof guid === 'string') guid = guid.trim();

              articles.push({
                id: uuidv4(),
                feedId,
                title: typeof item.title === 'object' ? (item.title._ || 'Untitled') : (item.title || 'Untitled'),
                link: item.link || '',
                content: strContent,
                summary: (item.description && getText(item.description) !== strContent) ? getText(item.description) : '',
                image: image || '',
                author: typeof item.author === 'object' ? item.author._ : (item.author || item['dc:creator'] || ''),
                pubDate: item.pubdate || item.pubDate || '',
                guid,
                read: false,
                starred: false,
                fetchedAt: Date.now()
              });
            });
            resolve({ title: feedTitle, description: feedDescription, image: feedImage, articles });
          }
          // Atom
          else if (result.feed) {
            const f = result.feed;
            const feedTitle = typeof f.title === 'object' ? (f.title._ || f.title['$']?.term || '') : (f.title || '');
            const feedDescription = typeof f.subtitle === 'object' ? (f.subtitle._ || '') : (f.subtitle || '');
            const feedImage = f.icon || f.logo || '';
            const entries = Array.isArray(f.entry) ? f.entry : (f.entry ? [f.entry] : []);
            entries.forEach(entry => {
              let link = '';
              if (entry.link) {
                if (Array.isArray(entry.link)) {
                  const alt = entry.link.find(l => l.$ && l.$.rel === 'alternate');
                  link = alt ? alt.$.href : (entry.link[0].$ ? entry.link[0].$.href : '');
                } else if (entry.link.$) {
                  link = entry.link.$.href;
                } else {
                  link = typeof entry.link === 'string' ? entry.link : '';
                }
              }
              let content = getText(entry.content || entry.summary);
              
              let image = '';
              if (entry['media:content']) {
                const mc = Array.isArray(entry['media:content']) ? entry['media:content'][0] : entry['media:content'];
                image = mc.$?.url || mc.url || '';
              }
              if (!image && entry['media:thumbnail']) {
                const mt = Array.isArray(entry['media:thumbnail']) ? entry['media:thumbnail'][0] : entry['media:thumbnail'];
                image = mt.$?.url || mt.url || '';
              }
              if (!image && entry.link) {
                const links = Array.isArray(entry.link) ? entry.link : [entry.link];
                const enc = links.find(l => l.$ && l.$.rel === 'enclosure' && l.$.type?.startsWith('image/'));
                if (enc) image = enc.$.href || enc.$.url;
              }
              if (!image && content) {
                const m = content.match(/<img[^>]+src="([^">]+)"/i);
                if (m) image = m[1];
              }
              if (!image && content) {
                const m = content.match(/<img[^>]+src="([^">]+)"/i);
                if (m) image = m[1];
              }

              articles.push({
                id: uuidv4(),
                feedId,
                title: typeof entry.title === 'object' ? (entry.title._ || '') : (entry.title || 'Untitled'),
                link,
                content,
                summary: (entry.summary && getText(entry.summary) !== content) ? getText(entry.summary) : '',
                image: image || '',
                author: entry.author ? (typeof entry.author === 'object' ? (entry.author.name || '') : entry.author) : '',
                pubDate: entry.published || entry.updated || '',
                guid: entry.id || link || uuidv4(),
                read: false,
                starred: false,
                fetchedAt: Date.now()
              });
            });
            resolve({ title: feedTitle, description: feedDescription, image: feedImage, articles });
          }
          else {
            reject(new Error('Unknown feed format'));
          }
        } catch(e) {
          reject(e);
        }
      });
    });
  }

  // ─── API Routes ───────────────────────────────────────────────────────────

  // Get all feeds
  app.get('/api/freshrss/feeds', (req, res) => {
    const rss = getRssData(req.user.username);
    res.json(rss.feeds);
  });

  // Add a new feed
  app.post('/api/freshrss/feeds', async (req, res) => {
    const { url, category } = req.body;
    if (!url) return res.status(400).json({ error: 'URL gerekli' });
    const rss = getRssData(req.user.username);
    // Check duplicate
    if (rss.feeds.find(f => f.url === url)) {
      return res.status(400).json({ error: 'Bu besleme zaten ekli' });
    }
    try {
      const xml = await fetchUrl(url);
      const feedId = uuidv4();
      const parsed = await parseFeed(xml, feedId, url);
      const feed = {
        id: feedId,
        url,
        title: parsed.title || url,
        description: parsed.description || '',
        image: parsed.image || '',
        category: category || 'Genel',
        addedAt: Date.now(),
        lastFetched: Date.now(),
        errorCount: 0,
        lastError: null
      };
      rss.feeds.push(feed);
      // Add articles (limit)
      const maxArt = rss.settings.maxArticlesPerFeed || 100;
      const newArticles = parsed.articles.slice(0, maxArt);
      rss.articles.push(...newArticles);
      saveDB();
      res.json({ feed, articleCount: newArticles.length });
    } catch(e) {
      res.status(500).json({ error: 'Besleme alınamadı: ' + e.message });
    }
  });

  // Update feed
  app.put('/api/freshrss/feeds/:id', (req, res) => {
    const rss = getRssData(req.user.username);
    const feed = rss.feeds.find(f => f.id === req.params.id);
    if (!feed) return res.status(404).json({ error: 'Bulunamadı' });
    if (req.body.title !== undefined) feed.title = req.body.title;
    if (req.body.category !== undefined) feed.category = req.body.category;
    if (req.body.url !== undefined) feed.url = req.body.url;
    saveDB();
    res.json(feed);
  });

  // Delete feed
  app.delete('/api/freshrss/feeds/:id', (req, res) => {
    const rss = getRssData(req.user.username);
    rss.feeds = rss.feeds.filter(f => f.id !== req.params.id);
    rss.articles = rss.articles.filter(a => a.feedId !== req.params.id);
    saveDB();
    res.json({ success: true });
  });

  // Refresh a single feed
  app.post('/api/freshrss/feeds/:id/refresh', async (req, res) => {
    const rss = getRssData(req.user.username);
    const feed = rss.feeds.find(f => f.id === req.params.id);
    if (!feed) return res.status(404).json({ error: 'Bulunamadı' });
    try {
      const xml = await fetchUrl(feed.url);
      const parsed = await parseFeed(xml, feed.id, feed.url);
      
      // Update feed info if available
      if (parsed.title && !feed.titleManual) feed.title = parsed.title;
      if (parsed.image) feed.image = parsed.image;
      
      const existingGuids = new Set(rss.articles.filter(a => a.feedId === feed.id).map(a => a.guid));
      const newArticles = parsed.articles.filter(a => !existingGuids.has(a.guid));
      
      if (newArticles.length > 0) {
        rss.articles.push(...newArticles);
        // Sort and limit
        rss.articles.sort((a,b) => (b.pubDate||b.fetchedAt) - (a.pubDate||a.fetchedAt));
        
        // Pruning: Keep only maxArticlesPerFeed, prioritizing unread/starred
        const maxArt = rss.settings.maxArticlesPerFeed || 100;
        const feedArticles = rss.articles.filter(a => a.feedId === feed.id);
        if (feedArticles.length > maxArt) {
          const keep = feedArticles.filter(a => !a.read || a.starred).slice(0, maxArt);
          const readCount = maxArt - keep.length;
          if (readCount > 0) {
            const readToKeep = feedArticles.filter(a => a.read && !a.starred).slice(0, readCount);
            keep.push(...readToKeep);
          }
          const keepIds = new Set(keep.map(a => a.id));
          rss.articles = rss.articles.filter(a => a.feedId !== feed.id || keepIds.has(a.id));
        }
      }
      
      feed.lastFetched = Date.now();
      feed.errorCount = 0;
      feed.lastError = null;
      saveDB();
      res.json({ newCount: newArticles.length, totalArticles: rss.articles.filter(a => a.feedId === feed.id).length });
    } catch(e) {
      feed.errorCount = (feed.errorCount || 0) + 1;
      feed.lastError = e.message;
      saveDB();
      res.status(500).json({ error: e.message });
    }
  });

  // Concurrent Refresh Helper
  async function concurrentRefresh(feeds, username, concurrency = 3) {
    const rss = getRssData(username);
    const results = { newArticles: 0, errors: [] };
    const queue = [...feeds];
    
    async function worker() {
      while (queue.length > 0) {
        const feed = queue.shift();
        try {
          const xml = await fetchUrl(feed.url);
          const parsed = await parseFeed(xml, feed.id, feed.url);
          
          const existingGuids = new Set(rss.articles.filter(a => a.feedId === feed.id).map(a => a.guid));
          const newArticles = parsed.articles.filter(a => !existingGuids.has(a.guid));
          
          if (newArticles.length > 0) {
            rss.articles.push(...newArticles);
            results.newArticles += newArticles.length;
          }
          
          // Apply pruning per feed
          const maxArt = rss.settings.maxArticlesPerFeed || 100;
          const feedArticles = rss.articles.filter(a => a.feedId === feed.id);
          if (feedArticles.length > maxArt) {
            const keep = feedArticles.filter(a => !a.read || a.starred).slice(0, maxArt);
            const readToKeep = feedArticles.filter(a => a.read && !a.starred).slice(0, Math.max(0, maxArt - keep.length));
            const keepIds = new Set([...keep, ...readToKeep].map(a => a.id));
            rss.articles = rss.articles.filter(a => a.feedId !== feed.id || keepIds.has(a.id));
          }
          
          feed.lastFetched = Date.now();
          feed.errorCount = 0;
          feed.lastError = null;
          if (parsed.title && !feed.titleManual) feed.title = parsed.title;
          if (parsed.image) feed.image = parsed.image;
        } catch(e) {
          feed.errorCount = (feed.errorCount || 0) + 1;
          feed.lastError = e.message;
          results.errors.push({ feed: feed.title || feed.url, error: e.message });
        }
      }
    }
    
    const workers = Array(Math.min(concurrency, feeds.length)).fill(0).map(() => worker());
    await Promise.all(workers);

    // Final deduplication for this user
    const seen = new Set();
    rss.articles = rss.articles.filter(a => {
      const key = `${a.feedId}:${a.guid}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    saveDB();
    return results;
  }

  // Refresh all feeds
  app.post('/api/freshrss/refresh-all', async (req, res) => {
    const rss = getRssData(req.user.username);
    if (!rss.feeds.length) return res.json({ newArticles: 0, errors: [] });
    const results = await concurrentRefresh(rss.feeds, req.user.username);
    res.json(results);
  });

  // Get articles (with filtering)
  app.get('/api/freshrss/articles', (req, res) => {
    const rss = getRssData(req.user.username);
    
    // 1. Master Deduplication & Sorting (Clean up the DB state)
    const seenMaster = new Set();
    rss.articles = rss.articles.filter(a => {
      const key = `${a.feedId}:${a.guid}`;
      if (seenMaster.has(key)) return false;
      seenMaster.add(key);
      return true;
    });

    rss.articles.sort((a, b) => {
      const da = new Date(a.pubDate || a.fetchedAt).getTime();
      const db = new Date(b.pubDate || b.fetchedAt).getTime();
      return db - da;
    });

    // 2. Start with all articles
    let articles = [...rss.articles];

    // 3. Apply Filters
    if (req.query.feedId) articles = articles.filter(a => a.feedId === req.query.feedId);
    if (req.query.starred === 'true') articles = articles.filter(a => a.starred);
    if (req.query.unread === 'true') articles = articles.filter(a => !a.read);
    if (req.query.search) {
      const q = req.query.search.toLowerCase();
      articles = articles.filter(a => (a.title || '').toLowerCase().includes(q) || (a.summary || '').toLowerCase().includes(q));
    }

    // 4. Pagination
    const page = parseInt(req.query.page) || 0;
    const limit = parseInt(req.query.limit) || 50;
    const total = articles.length;
    articles = articles.slice(page * limit, (page + 1) * limit);

    // 5. Enrich with feed info
    const feedMap = {};
    rss.feeds.forEach(f => { feedMap[f.id] = { title: f.title, image: f.image, category: f.category }; });
    articles = articles.map(a => ({ ...a, feed: feedMap[a.feedId] || { title: 'Unknown', image: '', category: '' } }));

    res.json({ articles, total, page, limit, hasMore: (page + 1) * limit < total });
  });

  // Mark article as read/unread
  app.put('/api/freshrss/articles/:id/read', (req, res) => {
    const rss = getRssData(req.user.username);
    const art = rss.articles.find(a => a.id === req.params.id);
    if (!art) return res.status(404).json({ error: 'Bulunamadı' });
    art.read = req.body.read !== undefined ? req.body.read : true;
    saveDB();
    res.json({ success: true });
  });

  // Star/unstar article
  app.put('/api/freshrss/articles/:id/star', (req, res) => {
    const rss = getRssData(req.user.username);
    const art = rss.articles.find(a => a.id === req.params.id);
    if (!art) return res.status(404).json({ error: 'Bulunamadı' });
    art.starred = req.body.starred !== undefined ? req.body.starred : !art.starred;
    saveDB();
    res.json({ success: true, starred: art.starred });
  });

  // Mark all as read (for a feed or all)
  app.post('/api/freshrss/mark-all-read', (req, res) => {
    const rss = getRssData(req.user.username);
    const feedId = req.body.feedId;
    rss.articles.forEach(a => {
      if (!feedId || a.feedId === feedId) a.read = true;
    });
    saveDB();
    res.json({ success: true });
  });

  // Get stats
  app.get('/api/freshrss/stats', (req, res) => {
    const rss = getRssData(req.user.username);
    const totalFeeds = rss.feeds.length;
    const totalArticles = rss.articles.length;
    const unreadCount = rss.articles.filter(a => !a.read).length;
    const starredCount = rss.articles.filter(a => a.starred).length;
    const categories = [...new Set(rss.feeds.map(f => f.category || 'Genel'))];
    const feedStats = rss.feeds.map(f => ({
      id: f.id,
      title: f.title,
      category: f.category,
      total: rss.articles.filter(a => a.feedId === f.id).length,
      unread: rss.articles.filter(a => a.feedId === f.id && !a.read).length
    }));
    res.json({ totalFeeds, totalArticles, unreadCount, starredCount, categories, feedStats });
  });

  // ─── Settings ─────────────────────────────────────────────────────────────
  app.get('/api/freshrss/settings', (req, res) => {
    const rss = getRssData(req.user.username);
    res.json(rss.settings);
  });

  app.put('/api/freshrss/settings', (req, res) => {
    const rss = getRssData(req.user.username);
    Object.assign(rss.settings, req.body);
    saveDB();
    res.json({ success: true });
  });

  // ─── Themes API ───────────────────────────────────────────────────────────
  app.get('/api/freshrss/themes', (req, res) => {
    res.json(getAvailableThemes());
  });

  app.get('/api/freshrss/themes/:id/css', (req, res) => {
    const cssPath = path.join(THEMES_DIR, req.params.id, 'theme.css');
    if (!fs.existsSync(cssPath)) return res.status(404).send('Theme not found');
    res.type('text/css').send(fs.readFileSync(cssPath, 'utf-8'));
  });

  // ─── OPML Import/Export ───────────────────────────────────────────────────
  app.get('/api/freshrss/export-opml', (req, res) => {
    const rss = getRssData(req.user.username);
    let opml = '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n<head><title>StorageBerry RSS Feeds</title></head>\n<body>\n';
    const cats = {};
    rss.feeds.forEach(f => {
      const cat = f.category || 'Genel';
      if (!cats[cat]) cats[cat] = [];
      cats[cat].push(f);
    });
    Object.entries(cats).forEach(([cat, feeds]) => {
      opml += `  <outline text="${cat}" title="${cat}">\n`;
      feeds.forEach(f => {
        opml += `    <outline type="rss" text="${(f.title||'').replace(/"/g,'&quot;')}" title="${(f.title||'').replace(/"/g,'&quot;')}" xmlUrl="${f.url}" htmlUrl="${f.url}"/>\n`;
      });
      opml += '  </outline>\n';
    });
    opml += '</body>\n</opml>';
    res.set('Content-Type', 'application/xml');
    res.set('Content-Disposition', 'attachment; filename="storageberry-feeds.opml"');
    res.send(opml);
  });

  app.post('/api/freshrss/import-opml', async (req, res) => {
    const { opml } = req.body;
    if (!opml) return res.status(400).json({ error: 'OPML data required' });
    const rss = getRssData(req.user.username);
    let imported = 0;
    try {
      await new Promise((resolve, reject) => {
        parseString(opml, { explicitArray: false, trim: true }, (err, result) => {
          if (err) return reject(err);
          const processOutline = (outline, category) => {
            if (!outline) return;
            const items = Array.isArray(outline) ? outline : [outline];
            items.forEach(item => {
              if (item.$ && item.$.xmlUrl) {
                const url = item.$.xmlUrl;
                if (!rss.feeds.find(f => f.url === url)) {
                  rss.feeds.push({
                    id: uuidv4(),
                    url,
                    title: item.$.title || item.$.text || url,
                    description: '',
                    image: '',
                    category: category || item.$.title || 'Imported',
                    addedAt: Date.now(),
                    lastFetched: 0,
                    errorCount: 0,
                    lastError: null
                  });
                  imported++;
                }
              } else if (item.outline) {
                processOutline(item.outline, item.$.text || item.$.title || category);
              }
            });
          };
          try {
            const body = result.opml.body;
            processOutline(body.outline, 'Imported');
            resolve();
          } catch(e) { reject(e); }
        });
      });
      saveDB();
      res.json({ imported });
    } catch(e) {
      res.status(500).json({ error: 'OPML parse error: ' + e.message });
    }
  });

  // ─── User custom CSS per theme ────────────────────────────────────────────
  app.get('/api/freshrss/custom-css', (req, res) => {
    const rss = getRssData(req.user.username);
    res.json({ css: rss.settings.customCss || '', theme: rss.settings.theme || 'default' });
  });

  app.put('/api/freshrss/custom-css', (req, res) => {
    const rss = getRssData(req.user.username);
    if (req.body.css !== undefined) rss.settings.customCss = req.body.css;
    if (req.body.theme !== undefined) rss.settings.theme = req.body.theme;
    saveDB();
    res.json({ success: true });
  });

  // ─── GReader API Key Management ────────────────────────────────────────────
  // Each user gets a persistent API key for GReader sync.
  // The user can also set a custom password/key.
  function ensureApiKey(username) {
    const rss = getRssData(username);
    if (!rss.settings.greaderApiKey) {
      // Default: use the user's actual password as the API key
      const user = dbData.users.find(u => u.username === username);
      rss.settings.greaderApiKey = user ? user.password : uuidv4().replace(/-/g, '');
      saveDB();
    }
    return rss.settings.greaderApiKey;
  }

  // GET current API key
  app.get('/api/freshrss/greader-key', (req, res) => {
    const key = ensureApiKey(req.user.username);
    res.json({ apiKey: key, username: req.user.username });
  });

  // SET a custom API key (user-defined)
  app.put('/api/freshrss/greader-key', (req, res) => {
    const { apiKey } = req.body;
    if (!apiKey || apiKey.trim().length < 4) {
      return res.status(400).json({ error: 'API anahtarı en az 4 karakter olmalı' });
    }
    const rss = getRssData(req.user.username);
    rss.settings.greaderApiKey = apiKey.trim();
    saveDB();
    res.json({ apiKey: rss.settings.greaderApiKey, success: true });
  });

  // Regenerate (random) API key
  app.post('/api/freshrss/greader-key/regenerate', (req, res) => {
    const rss = getRssData(req.user.username);
    rss.settings.greaderApiKey = uuidv4().replace(/-/g, '');
    saveDB();
    res.json({ apiKey: rss.settings.greaderApiKey });
  });

  // ─── Background Refresh Worker ───────────────────────────────────────────
  async function refreshUserFeeds(username) {
    const rss = getRssData(username);
    if (!rss.feeds || rss.feeds.length === 0) return;
    let changed = false;
    for (const feed of rss.feeds) {
      try {
        const xml = await fetchUrl(feed.url);
        const parsed = await parseFeed(xml, feed.id, feed.url);
        const existingGuids = new Set(rss.articles.filter(a => a.feedId === feed.id).map(a => a.guid));
        const newArticles = parsed.articles.filter(a => !existingGuids.has(a.guid));
        if (newArticles.length > 0) {
          rss.articles.push(...newArticles);
          changed = true;
          const maxArt = rss.settings.maxArticlesPerFeed || 100;
          const feedArticles = rss.articles.filter(a => a.feedId === feed.id);
          if (feedArticles.length > maxArt) {
            const toRemove = feedArticles.sort((a, b) => a.fetchedAt - b.fetchedAt).slice(0, feedArticles.length - maxArt);
            const removeIds = new Set(toRemove.filter(a => a.read && !a.starred).map(a => a.id));
            rss.articles = rss.articles.filter(a => !removeIds.has(a.id));
          }
        }
        feed.lastFetched = Date.now();
        feed.errorCount = 0;
        changed = true;
      } catch(e) {
        feed.errorCount = (feed.errorCount || 0) + 1;
      }
    }
    if (changed) saveDB();
  }

  const lastRefreshTime = {};
  function forceRefreshUser(username) {
    const now = Date.now();
    const last = lastRefreshTime[username] || 0;
    lastRefreshTime[username] = now; // Mark user as active
    
    // Only force immediate refresh if it's been at least 15 seconds
    if (now - last > 15000) {
      refreshUserFeeds(username).catch(()=>{});
    }
  }

  setInterval(() => {
    if (!dbData.users) return;
    const now = Date.now();
    dbData.users.forEach(u => {
      const rss = getRssData(u.username);
      const feeds = rss.feeds || [];
      if (feeds.length === 0) return;

      const lastActive = lastRefreshTime[u.username] || 0;
      const isActive = (now - lastActive < 600000); 
      const interval = isActive ? 30000 : (rss.settings.refreshInterval || 15) * 60000;

      const oldestLastFetched = Math.min(...feeds.map(f => f.lastFetched || 0));
      if (now - oldestLastFetched > interval) {
        concurrentRefresh(feeds, u.username).catch(()=>{});
      }
    });
  }, 30000); // Check every 30 seconds

  console.log('[FreshRSS] RSS Reader module registered at /api/freshrss/');

  // Expose helpers for sync module
  return { getRssData, fetchUrl, parseFeed, forceRefreshUser, concurrentRefresh };
};
