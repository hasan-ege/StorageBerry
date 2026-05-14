// ─── FreshRSS Google Reader Compatible Sync API (Strict Spec) ──────────────────
// Redesigned to follow the provided Technical Analysis document exactly.
// Base URL: /freshrss/api/greader.php
const { v4: uuidv4 } = require('uuid');
const express = require('express');
const crypto = require('crypto');

module.exports = function(app, dbData, saveDB, getUserData, getUserDir, fs, path, getRssData, fetchUrl, parseFeed, forceRefreshUser, concurrentRefresh) {

  const syncTokens = {}; // SID/Auth tokens

  // ─── Auth: Resolve user from request (Strict Spec + Verifiable Tokens) ─────
  function getAuth(req, res) {
    const auth = req.headers.authorization || req.headers['redirect-http-authorization'] || '';
    let token = '';

    // Method 1: GoogleLogin auth=username/token (Verifiable Static-Dynamic)
    if (auth.startsWith('GoogleLogin auth=')) {
      token = auth.substring('GoogleLogin auth='.length).trim();
      const parts = token.split('/');
      
      if (parts.length === 2) {
        const login = parts[0];
        const rawToken = parts[1];
        
        let user = dbData.users.find(u => u.username === login);
        if (user) {
          const rss = getRssData(user.username);
          if (rss.settings && rss.settings.greaderApiKey) {
            const expectedCustom = crypto.createHash('sha1').update(user.username + rss.settings.greaderApiKey + 'BerrySalt').digest('hex');
            if (expectedCustom === rawToken) return { id: user.id, username: user.username, role: user.role };
          }
        }
      }
    } 
    // Method 2: Bearer fallback (some clients send the token as Bearer username/token)
    else if (auth.startsWith('Bearer ')) {
      token = auth.substring(7).trim();
      const parts = token.split('/');
      if (parts.length === 2) {
        const login = parts[0];
        const rawToken = parts[1];
        let user = dbData.users.find(u => u.username === login);
        if (user) {
          const rss = getRssData(user.username);
          if (rss.settings && rss.settings.greaderApiKey) {
            const expectedCustom = crypto.createHash('sha1').update(user.username + rss.settings.greaderApiKey + 'BerrySalt').digest('hex');
            if (expectedCustom === rawToken) return { id: user.id, username: user.username, role: user.role };
          }
        }
      }
    }

    // Method 3: Basic Auth
    if (auth.startsWith('Basic ')) {
      const b64 = auth.substring(6).trim();
      try {
        const [login, pw] = Buffer.from(b64, 'base64').toString().split(':');
        let user = null;
        const candidate = dbData.users.find(u => u.username === login);
        if (candidate) {
          const rss = getRssData(candidate.username);
          // API key ile eşleştir
          if (rss.settings && rss.settings.greaderApiKey && rss.settings.greaderApiKey === pw) {
            user = candidate;
          }
          // Fallback: normal şifre ile eşleştir
          else if (candidate.password === pw) {
            user = candidate;
            // API key yoksa oluştur
            if (!rss.settings) rss.settings = {};
            if (!rss.settings.greaderApiKey) {
              rss.settings.greaderApiKey = pw;
              saveDB();
            }
          }
        }
        if (user) return { id: user.id, username: user.username, role: user.role };
      } catch(e) {}
    }

    if (res) { 
      if (!req.headers['x-no-browser-auth']) {
        res.set('WWW-Authenticate', 'Basic realm="StorageBerry RSS"');
      }
      res.status(401).send('Auth required'); 
    }
    return null;
  }

  // ─── ClientLogin (Standard Spec) ───────────────────────────────────────────────
  // POST /accounts/ClientLogin
  app.post('/freshrss/api/greader.php/accounts/ClientLogin', express.urlencoded({ extended: true }), (req, res) => {
    // Some old clients send credentials in the query string instead of POST body
    const email = req.body.Email || req.body.email || req.query.Email || req.query.email || '';
    const pw = req.body.Passwd || req.body.passwd || req.body.password || req.query.Passwd || req.query.passwd || req.query.password || '';

    let user = null;
    let effectiveApiKey = pw;

    const candidate = dbData.users.find(u => u.username === email);
    if (candidate) {
      const rss = getRssData(candidate.username);

      // 1. Mevcut API key ile eşleştir
      if (rss.settings && rss.settings.greaderApiKey && rss.settings.greaderApiKey === pw) {
        user = candidate;
        effectiveApiKey = pw;
      }
      // 2. API key yoksa veya normal şifre ile giriş yapılıyorsa → API key olarak ata
      else if (candidate.password === pw) {
        user = candidate;
        effectiveApiKey = pw;
        // İlk kez: API key'i normal şifre olarak kaydet
        if (!rss.settings) rss.settings = {};
        if (!rss.settings.greaderApiKey) {
          rss.settings.greaderApiKey = pw;
          saveDB();
          console.log(`[GReader] ${email} için API key oluşturuldu (normal şifre kullanıldı)`);
        }
      }
    }

    if (!user) {
      console.log(`[GReader] Login başarısız: ${email}`);
      return res.status(401).send('Error=BadAuthentication');
    }

    // FreshRSS Spec: SHA1(salt + username + API key)
    const rawToken = crypto.createHash('sha1').update(user.username + effectiveApiKey + 'BerrySalt').digest('hex');
    const token = `${user.username}/${rawToken}`;

    syncTokens[token] = { id: user.id, username: user.username, role: user.role };

    console.log(`[GReader] Login başarılı: ${email}`);
    // Response format: SID=username/token LSID=username/token Auth=username/token
    res.type('text/plain').send(`SID=${token}\nLSID=${token}\nAuth=${token}\n`);
  });

  // ─── Helper: Convert internal ID to 16-char Hex for GReader ────────────────
  function toGReaderId(internalId) {
    // 64-bit hex from UUID, then clear high bit for 63-bit positive decimal
    const hex = internalId.replace(/-/g, '').substring(0, 16);
    const big = BigInt('0x' + hex) & 0x7FFFFFFFFFFFFFFFn;
    return {
      hex: big.toString(16).padStart(16, '0'),
      dec: big.toString(10)
    };
  }

  // ─── Article Conversion (Strict Spec: String timestamps) ───────────────────
  function articleToGReader(art, rss) {
    const feed = rss.feeds.find(f => f.id === art.feedId);
    const msec = new Date(art.pubDate).getTime() || art.fetchedAt || Date.now();
    const tsMsec = isNaN(msec) ? (art.fetchedAt || Date.now()) : msec;
    const tsSeconds = Math.floor(tsMsec / 1000);
    const tsUsec = String(BigInt(tsMsec) * 1000n);
    
    const categories = ['user/-/state/com.google/reading-list'];
    if (!art.read) categories.push('user/-/state/com.google/fresh');
    if (art.read) categories.push('user/-/state/com.google/read');
    if (art.starred) categories.push('user/-/state/com.google/starred');
    if (feed && feed.category) categories.push('user/-/label/' + feed.category);

    const gIds = toGReaderId(art.id);
    
    // Inject image for clients that extract thumbnails from HTML
    let finalContent = art.content || art.summary || '';
    let finalSummary = art.summary || art.content || '';
    
    if (art.image) {
      if (!finalContent.includes(art.image)) finalContent = `<img src="${art.image}" style="max-width:100%;" /><br/>` + finalContent;
      if (!finalSummary.includes(art.image)) finalSummary = `<img src="${art.image}" style="max-width:100%;" /><br/>` + finalSummary;
    }

    return {
      id: `tag:google.com,2005:reader/item/${gIds.hex}`,
      crawlTimeMsec: String(tsMsec),
      timestampUsec: tsUsec,
      published: tsSeconds,
      updated: tsSeconds,
      title: art.title || '',
      canonical: [{ href: art.link || '' }],
      alternate: [{ href: art.link || '', type: 'text/html' }],
      summary: { direction: 'ltr', content: finalSummary },
      content: { direction: 'ltr', content: finalContent },
      author: art.author || '',
      origin: { 
        streamId: feed ? `feed/${feed.url}` : 'feed/unknown', 
        title: feed ? feed.title : '', 
        htmlUrl: art.link || '' 
      },
      categories
    };
  }

  // ─── Endpoints ─────────────────────────────────────────────────────────────
  
  app.get('/freshrss/api/greader.php/reader/api/0/user-info', (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    res.json({ userId: user.id, userName: user.username, userProfileId: user.id, userEmail: user.username });
  });

  app.get('/freshrss/api/greader.php/reader/api/0/token', (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    // FreshRSS Spec: SHA1 padded with 'Z' to 57 chars
    const baseHash = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex');
    const token = baseHash.padEnd(57, 'Z');
    res.type('text/plain').send(token);
  });

  app.get('/freshrss/api/greader.php/reader/api/0/subscription/list', (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    const rss = getRssData(user.username);
    const subscriptions = rss.feeds.map(f => ({
      id: `feed/${f.url}`,
      title: f.title,
      categories: f.category ? [{ id: `user/-/label/${f.category}`, label: f.category }] : [],
      sortid: '0',
      htmlUrl: f.url
    }));
    res.json({ subscriptions });
  });

  app.get('/freshrss/api/greader.php/reader/api/0/tag/list', (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    res.json({ tags: [
      { id: 'user/-/state/com.google/read', sortid: '0' },
      { id: 'user/-/state/com.google/starred', sortid: '1' },
      { id: 'user/-/state/com.google/reading-list', sortid: '2' }
    ]});
  });

  app.get('/freshrss/api/greader.php/reader/api/0/unread-count', (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    forceRefreshUser(user.username);
    const rss = getRssData(user.username);
    const unreadcounts = [];
    
    // 1. Total Unread (Reading List)
    const totalUnread = rss.articles.filter(a => !a.read).length;
    unreadcounts.push({ id: 'user/-/state/com.google/reading-list', count: totalUnread, newestItemTimestampUsec: String(Date.now() * 1000) });
    
    // 2. Unread per feed
    rss.feeds.forEach(f => {
      const count = rss.articles.filter(a => a.feedId === f.id && !a.read).length;
      if (count > 0) {
        unreadcounts.push({ id: `feed/${f.url}`, count, newestItemTimestampUsec: String(Date.now() * 1000) });
      }
    });

    res.json({ max: 1000, unreadcounts });
  });

  function findArticleByGReaderId(articles, idOrReq) {
    let search = (typeof idOrReq === 'object') ? idOrReq.query?.i : idOrReq;
    if (!search) return null;
    
    // Strip tag prefix if present
    if (search.startsWith('tag:')) {
      search = search.split('/').pop();
    }
    
    // Check if it matches hex or dec
    return articles.find(a => {
      const ids = toGReaderId(a.id);
      return ids.hex === search || ids.dec === search;
    });
  }

  // ─── Filter articles by streamId ───────────────────────────────────────────
  function filterByStream(articles, feeds, streamId) {
    if (!streamId || streamId === 'user/-/state/com.google/reading-list') {
      return articles; // All articles
    }
    if (streamId === 'user/-/state/com.google/starred') {
      return articles.filter(a => a.starred);
    }
    if (streamId === 'user/-/state/com.google/read') {
      return articles.filter(a => a.read);
    }
    if (streamId.startsWith('feed/')) {
      const feedUrl = streamId.substring(5);
      const feed = feeds.find(f => f.url === feedUrl);
      if (feed) return articles.filter(a => a.feedId === feed.id);
      return [];
    }
    if (streamId.startsWith('user/-/label/')) {
      const label = streamId.substring(13);
      const feedIds = feeds.filter(f => f.category === label).map(f => f.id);
      return articles.filter(a => feedIds.includes(a.feedId));
    }
    return articles;
  }

  // ─── Awaitable feed sync (used when DB has no articles yet) ───────────────
  async function syncAllFeeds(username) {
    const rss = getRssData(username);
    if (!rss.feeds || rss.feeds.length === 0) return;
    await concurrentRefresh(rss.feeds, username);
  }

  // Makaleler eskiyse (5+ dk) veya hic yoksa yenileme gerekir
  function needsFreshContent(rss) {
    if (!rss.feeds || rss.feeds.length === 0) return false;
    if (rss.articles.length === 0) return true;
    const oldestFetch = Math.min(...rss.feeds.map(f => f.lastFetched || 0));
    const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
    return (Date.now() - oldestFetch) > REFRESH_INTERVAL_MS;
  }

  // Son ARKA PLAN yenileme zaman damgasi (spam onleme - sadece otomatik cagrilar icin)
  const lastSyncTime = {};
  function canBackgroundSync(username) {
    const now = Date.now();
    const last = lastSyncTime[username] || 0;
    if (now - last < 30 * 1000) return false; // 30 sn icinde tekrar arka plan sync yapma
    lastSyncTime[username] = now;
    return true;
  }
  // ─── Stream Items IDs ─────────────────────────────────────────────────────
  app.use('/freshrss/api/greader.php', (req, res, next) => { console.log('[GREADER_REQ_LOG]', req.method, req.url, req.body || ''); next(); });
  app.get('/freshrss/api/greader.php/reader/api/0/stream/items/ids', async (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    const rss = getRssData(user.username);

    // Read You / FeedFlow refresh tespiti:
    // xt=user/-/state/com.google/read = kullanici 'refresh' yapti
    const isRefreshRequest = req.query.xt === 'user/-/state/com.google/read';

    if (isRefreshRequest || needsFreshContent(rss)) {
      if (canBackgroundSync(user.username)) {
        console.log(`[GReader] ${isRefreshRequest?'Manual':'Auto'} refresh triggered for ${user.username}, syncing in background...`);
        // Non-blocking background sync
        concurrentRefresh(rss.feeds, user.username).catch(()=>{});
      }
    } else {
      forceRefreshUser(user.username);
    }

    let articles = [...rss.articles];
    
    // Filter by stream (s parameter = specific feed or label)
    const streamId = req.query.s;
    if (streamId) {
      articles = filterByStream(articles, rss.feeds, streamId);
    }
    
    // Exclude tag
    const xt = req.query.xt; 
    if (xt === 'user/-/state/com.google/read') articles = articles.filter(a => !a.read);
    
    // Include tag
    const it = req.query.it;
    if (it === 'user/-/state/com.google/starred') articles = articles.filter(a => a.starred);
    
    // Sort oldest first (r=o) or newest first
    if (req.query.r === 'o') {
      articles.sort((a,b) => new Date(a.pubDate || 0).getTime() - new Date(b.pubDate || 0).getTime());
    } else {
      articles.sort((a,b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime());
    }

    const n = parseInt(req.query.n) || 1000;
    articles = articles.slice(0, n);

    const itemRefs = articles.map(art => {
      const gIds = toGReaderId(art.id);
      const msec = new Date(art.pubDate).getTime() || art.fetchedAt || Date.now();
      const tsMsec = isNaN(msec) ? (art.fetchedAt || Date.now()) : msec;
      
      return {
        id: gIds.dec,
        directStreamIds: [],
        timestampUsec: String(BigInt(tsMsec) * 1000n)
      };
    });

    res.json({ itemRefs });
  });

  // ─── Stream Contents (GET - by stream/feed) ───────────────────────────────
  app.get('/freshrss/api/greader.php/reader/api/0/stream/contents/*', async (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    const rss = getRssData(user.username);

    const streamId = req.params[0] || 'user/-/state/com.google/reading-list';

    // Okunmamış makale yoksa veya makale hiç yoksa → arka planda yenile
    if (needsFreshContent(rss)) {
      if (canBackgroundSync(user.username)) {
        console.log('[GReader] stream/contents: taze içerik gerekli, arka planda yenileniyor...');
        concurrentRefresh(rss.feeds, user.username).catch(()=>{});
      }
    } else if (streamId.startsWith('feed/')) {
      // Belirli bir besleme isteniyorsa ve makalesi yoksa → sadece onu yenile
      const feedUrl = streamId.substring(5);
      const feed = rss.feeds.find(f => f.url === feedUrl);
      if (feed && rss.articles.filter(a => a.feedId === feed.id).length === 0) {
        concurrentRefresh([feed], user.username).catch(()=>{});
      }
    } else {
      forceRefreshUser(user.username);
    }

    let articles = [...rss.articles];
    
    // Filter by the requested stream
    articles = filterByStream(articles, rss.feeds, streamId);
    
    // Exclude tag
    const xt = req.query.xt;
    if (xt === 'user/-/state/com.google/read') articles = articles.filter(a => !a.read);
    
    const n = parseInt(req.query.n) || 20;

    // Continuation support
    const c = req.query.c;
    let startIdx = 0;
    if (c) {
      const cIdx = parseInt(c);
      if (!isNaN(cIdx)) startIdx = cIdx;
    }

    // Sort: newest first
    articles.sort((a,b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime());
    
    const page = articles.slice(startIdx, startIdx + n);
    const hasMore = (startIdx + n) < articles.length;

    const result = {
      direction: 'ltr',
      id: streamId,
      updated: Math.floor(Date.now() / 1000),
      items: page.map(a => articleToGReader(a, rss))
    };
    
    if (hasMore) {
      result.continuation = String(startIdx + n);
    }

    res.json(result);
  });

  // ─── Stream Items Contents (POST & GET - fetch specific articles by ID) ────
  // THIS IS THE CRITICAL ENDPOINT: Read You sends article IDs and expects full content back
  function handleStreamItemsContents(req, res) {
    const user = getAuth(req, res); if (!user) return;
    const rss = getRssData(user.username);

    // 'i' parametresi: tek değer veya dizi, body veya query string'den
    let ids = req.body?.i || req.query.i || [];
    if (typeof ids === 'string') ids = [ids];
    if (!Array.isArray(ids)) ids = Object.values(ids);

    console.log(`[GReader] stream/items/contents: ${ids.length} ID istendi`);

    const items = [];
    ids.forEach(id => {
      if (!id) return;
      const art = findArticleByGReaderId(rss.articles, id);
      if (art) {
        items.push(articleToGReader(art, rss));
      } else {
        console.log(`[GReader] Makale bulunamadı: ${id}`);
      }
    });

    console.log(`[GReader] stream/items/contents: ${items.length}/${ids.length} makale döndürüldü`);

    res.json({
      direction: 'ltr',
      id: 'user/-/state/com.google/reading-list',
      updated: Math.floor(Date.now() / 1000),
      items
    });
  }

  app.post('/freshrss/api/greader.php/reader/api/0/stream/items/contents',
    express.urlencoded({ extended: true }),
    handleStreamItemsContents
  );
  // Bazı client'lar GET ile de çağırıyor
  app.get('/freshrss/api/greader.php/reader/api/0/stream/items/contents',
    handleStreamItemsContents
  );

  // ─── Subscription Edit (Subscribe / Unsubscribe / Edit Folders) ────────────
  app.post('/freshrss/api/greader.php/reader/api/0/subscription/edit', express.urlencoded({ extended: true }), async (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    
    // Check T token
    const expectedToken = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex').padEnd(57, 'Z');
    const receivedToken = req.body.T || req.query.T;

    if (!receivedToken || (receivedToken !== expectedToken && receivedToken !== 'x' && receivedToken !== 'X')) {
      res.set('Google-Bad-Token', 'true');
      return res.status(401).send('Error=SecurityTokenMismatch');
    }

    const rss = getRssData(user.username);
    const action = req.body.ac; // 'subscribe', 'unsubscribe', 'edit'
    const stream = req.body.s; // e.g., 'feed/http://example.com/rss'
    
    if (!stream || !stream.startsWith('feed/')) {
      return res.status(400).send('Error=InvalidStream');
    }

    const feedUrl = stream.substring(5);
    let modified = false;

    if (action === 'unsubscribe') {
      const idx = rss.feeds.findIndex(f => f.url === feedUrl);
      if (idx !== -1) {
        const feedId = rss.feeds[idx].id;
        rss.feeds.splice(idx, 1);
        // Remove all associated articles to save space
        rss.articles = rss.articles.filter(a => a.feedId !== feedId);
        modified = true;
      }
    } 
    else if (action === 'subscribe') {
      let feed = rss.feeds.find(f => f.url === feedUrl);
      if (!feed) {
        // Attempt to add new feed
        feed = { id: uuidv4(), url: feedUrl, title: req.body.t || feedUrl, category: '', addedAt: Date.now(), lastFetched: 0, errorCount: 0 };
        rss.feeds.push(feed);
        modified = true;
        
        // Optionally assign folder if 'a' parameter is provided (e.g., user/-/label/Tech)
        const addLabel = Array.isArray(req.body.a) ? req.body.a[0] : req.body.a;
        if (addLabel && addLabel.startsWith('user/-/label/')) {
          feed.category = addLabel.substring(13);
        }

        // Immediately fetch articles for this feed
        try {
          const xml = await fetchUrl(feedUrl);
          const parsed = await parseFeed(xml, feed.id, feedUrl);
          if (parsed.title) feed.title = parsed.title;
          if (parsed.image) feed.image = parsed.image;
          const maxArt = rss.settings?.maxArticlesPerFeed || 100;
          rss.articles.push(...parsed.articles.slice(0, maxArt));
          feed.lastFetched = Date.now();
        } catch(e) {
          feed.errorCount = 1;
          feed.lastError = e.message;
          console.log(`[GReader] Failed to fetch articles for new sub ${feedUrl}: ${e.message}`);
        }
      }
    }
    else if (action === 'edit') {
      const feed = rss.feeds.find(f => f.url === feedUrl);
      if (feed) {
        if (req.body.t) { feed.title = req.body.t; modified = true; }
        
        const addLabel = Array.isArray(req.body.a) ? req.body.a[0] : req.body.a;
        const remLabel = Array.isArray(req.body.r) ? req.body.r[0] : req.body.r;
        
        if (addLabel && addLabel.startsWith('user/-/label/')) {
          feed.category = addLabel.substring(13);
          modified = true;
        } else if (remLabel && remLabel.startsWith('user/-/label/') && feed.category === remLabel.substring(13)) {
          feed.category = '';
          modified = true;
        }
      }
    }

    if (modified) saveDB();
    res.type('text/plain').send('OK');
  });

  app.post('/freshrss/api/greader.php/reader/api/0/edit-tag', express.urlencoded({ extended: true }), (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    
    // FreshRSS Spec: Check T token (must match generated or be fallback 'x' / 'X')
    const expectedToken = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex').padEnd(57, 'Z');
    const receivedToken = req.body.T || req.query.T;

    if (!receivedToken || (receivedToken !== expectedToken && receivedToken !== 'x' && receivedToken !== 'X')) {
      res.set('Google-Bad-Token', 'true');
      return res.status(401).send('Error=SecurityTokenMismatch');
    }

    const rss = getRssData(user.username);
    const itemIds = Array.isArray(req.body.i) ? req.body.i : [req.body.i];
    const addTags = Array.isArray(req.body.a) ? req.body.a : [req.body.a];
    const remTags = Array.isArray(req.body.r) ? req.body.r : [req.body.r];

    let mod = false;
    itemIds.forEach(fullId => {
      if (!fullId) return;
      const art = findArticleByGReaderId(rss.articles, fullId);
      if (art) {
        if (addTags.includes('user/-/state/com.google/read')) art.read = true;
        if (remTags.includes('user/-/state/com.google/read')) art.read = false;
        if (addTags.includes('user/-/state/com.google/starred')) art.starred = true;
        if (remTags.includes('user/-/state/com.google/starred')) art.starred = false;
        mod = true;
      }
    });

    if (mod) saveDB();
    res.type('text/plain').send('OK'); // CRITICAL: Exact spec response
  });

  // ─── Subscription QuickAdd (Used to add new feeds) ─────────────────────────
  app.post('/freshrss/api/greader.php/reader/api/0/subscription/quickadd', express.urlencoded({ extended: true }), (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    
    // Check T token
    const expectedToken = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex').padEnd(57, 'Z');
    const receivedToken = req.body.T || req.query.T;
    if (!receivedToken || (receivedToken !== expectedToken && receivedToken !== 'x' && receivedToken !== 'X')) {
      res.set('Google-Bad-Token', 'true');
      return res.status(401).send('Error=SecurityTokenMismatch');
    }

    const rss = getRssData(user.username);
    const feedUrl = req.body.quickadd || req.query.quickadd;
    
    if (feedUrl) {
      if (!rss.feeds.find(f => f.url === feedUrl)) {
        const feed = { id: uuidv4(), url: feedUrl, title: feedUrl, category: '', addedAt: Date.now(), lastFetched: 0 };
        rss.feeds.push(feed);
        saveDB();
        
        // Asynchronously fetch it
        if (typeof fetchUrl === 'function' && typeof parseFeed === 'function') {
          fetchUrl(feedUrl).then(xml => parseFeed(xml, feed.id, feed.url)).then(parsed => {
            if (parsed.title) feed.title = parsed.title;
            if (parsed.image) feed.image = parsed.image;
            rss.articles.push(...parsed.articles.slice(0, rss.settings?.maxArticlesPerFeed || 100));
            feed.lastFetched = Date.now();
            saveDB();
          }).catch(e => { feed.errorCount = 1; saveDB(); });
        }
      }
      res.json({ query: feedUrl, numResults: 1, streamId: `feed/${feedUrl}` });
    } else {
      res.status(400).send('Error=InvalidStream');
    }
  });

  // ─── Disable Tag (Used by some clients to Unsubscribe) ─────────────────────
  app.post('/freshrss/api/greader.php/reader/api/0/disable-tag', express.urlencoded({ extended: true }), (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    
    // Check T token
    const expectedToken = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex').padEnd(57, 'Z');
    const receivedToken = req.body.T || req.query.T;
    if (!receivedToken || (receivedToken !== expectedToken && receivedToken !== 'x' && receivedToken !== 'X')) {
      res.set('Google-Bad-Token', 'true');
      return res.status(401).send('Error=SecurityTokenMismatch');
    }

    const rss = getRssData(user.username);
    const stream = req.body.s; // e.g., 'feed/http://...'
    const tag = req.body.t; // e.g., 'user/-/state/com.google/reading-list'

    if (tag === 'user/-/state/com.google/reading-list' && stream && stream.startsWith('feed/')) {
      const feedUrl = stream.substring(5);
      const idx = rss.feeds.findIndex(f => f.url === feedUrl);
      if (idx !== -1) {
        const feedId = rss.feeds[idx].id;
        rss.feeds.splice(idx, 1);
        rss.articles = rss.articles.filter(a => a.feedId !== feedId);
        saveDB();
      }
    }
    res.type('text/plain').send('OK');
  });

  // ─── Mark All As Read ──────────────────────────────────────────────────────
  app.post('/freshrss/api/greader.php/reader/api/0/mark-all-as-read', express.urlencoded({ extended: true }), (req, res) => {
    const user = getAuth(req, res); if (!user) return;
    
    // Check T token
    const expectedToken = crypto.createHash('sha1').update(user.username + 'BerryTTokenSalt').digest('hex').padEnd(57, 'Z');
    const receivedToken = req.body.T || req.query.T;
    if (!receivedToken || (receivedToken !== expectedToken && receivedToken !== 'x' && receivedToken !== 'X')) {
      res.set('Google-Bad-Token', 'true');
      return res.status(401).send('Error=SecurityTokenMismatch');
    }

    const rss = getRssData(user.username);
    const stream = req.body.s;
    
    if (stream) {
      if (stream.startsWith('feed/')) {
        const url = stream.substring(5);
        const feed = rss.feeds.find(f => f.url === url);
        if (feed) {
          rss.articles.filter(a => a.feedId === feed.id).forEach(a => a.read = true);
        }
      } else {
        const category = stream.includes('/label/') ? stream.split('/').pop() : null;
        rss.articles.forEach(a => {
          if (!category) a.read = true;
          else {
            const feed = rss.feeds.find(f => f.id === a.feedId);
            if (feed && feed.category === category) a.read = true;
          }
        });
      }
      saveDB();
    }
    res.type('text/plain').send('OK');
  });

  console.log('[GReader API] Sync module registered at /freshrss/api/greader.php');
};
