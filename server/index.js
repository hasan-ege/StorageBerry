const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');
const archiver = require('archiver');

const app = express();
app.set('trust proxy', 1); // Cloudflare Tunnel için gerekli
app.use(cors());
app.use(express.json());

const DATA_DIR = path.join(__dirname, 'data');
const USERS_DIR = path.join(DATA_DIR, 'users');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.ensureDirSync(USERS_DIR);

let dbData = { calendarSettings:{country:'TR'}, appSettings:{language:'tr'}, userData:{} };

function getUserDir(username) {
  const d = path.join(USERS_DIR, username);
  fs.ensureDirSync(path.join(d,'files'));
  fs.ensureDirSync(path.join(d,'.trash'));
  fs.ensureDirSync(path.join(d,'.contacts'));
  fs.ensureDirSync(path.join(d,'.calendars'));
  fs.ensureDirSync(path.join(d,'.notes'));
  return d;
}
function getUserData(username) {
  if (!dbData.userData) dbData.userData = {};
  if (!dbData.userData[username]) dbData.userData[username] = { todos:[], schedule:{}, notes:[] };
  if (!dbData.userData[username].notes) dbData.userData[username].notes = [];
  return dbData.userData[username];
}
function getUserDirSize(dir) {
  let size = 0;
  try {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const fp = path.join(dir, item);
      const st = fs.statSync(fp);
      if (st.isDirectory()) size += getUserDirSize(fp);
      else size += st.size;
    }
  } catch(e) {}
  return size;
}
function saveDB() { fs.writeJsonSync(DB_FILE, dbData, {spaces:2}); }

function loadDB() {
  if (fs.existsSync(DB_FILE)) {
    try { dbData = Object.assign(dbData, fs.readJsonSync(DB_FILE)); } catch(e) {}
  }
  if (!dbData.userData) dbData.userData = {};
  if (!Array.isArray(dbData.users) || !dbData.users.length) {
    if (dbData.davCredentials && dbData.davCredentials.username) {
      dbData.users = [{ id:uuidv4(), username:dbData.davCredentials.username, password:dbData.davCredentials.password, role:'admin' }];
      delete dbData.davCredentials;
    } else {
      dbData.users = [{ id:uuidv4(), username:'admin', password:'pi', role:'admin' }];
    }
    saveDB();
  }
  if (!dbData.users.some(u=>u.role==='admin')) {
    dbData.users.push({ id:uuidv4(), username:'admin', password:'pi', role:'admin' });
    saveDB();
  }
  // Migrate old shared storage to admin
  const oldStorage = path.join(DATA_DIR, 'storage');
  const admin = dbData.users.find(u=>u.role==='admin');
  if (fs.existsSync(oldStorage) && admin) {
    const ad = getUserDir(admin.username);
    try {
      fs.readdirSync(oldStorage).forEach(item => {
        const src = path.join(oldStorage, item);
        if (item.startsWith('.') && item !== '.trash') {
          const dest = path.join(ad, item);
          fs.copySync(src, dest, {overwrite:false});
        } else if (item !== '.trash') {
          fs.copySync(src, path.join(ad,'files',item), {overwrite:false});
        }
      });
      fs.renameSync(oldStorage, oldStorage+'.migrated');
      console.log('Eski veri admin kullanıcısına taşındı.');
    } catch(e) { console.error('Migration:', e.message); }
  }
  // Migrate old global todos
  if (dbData.todos && admin) {
    getUserData(admin.username).todos = dbData.todos;
    getUserData(admin.username).schedule = dbData.schedule || {};
    delete dbData.todos; delete dbData.schedule;
    saveDB();
  }
  dbData.users.forEach(u => getUserDir(u.username));
  const a = dbData.users.find(u=>u.role==='admin');
  console.log(`\n  Kullanıcı Adı: ${a.username}`);
  console.log(`  Şifre: ${a.password}`);
  console.log(`  (DAVx5 ve WebDAV için de bu bilgileri kullanabilirsiniz)\n`);
}
loadDB();

// ─── Brute Force Protection ──────────────────────────────────────────────────
const failedLogins = {};
const MAX_FAIL = 5;
const BLOCK_MINS = 15;
app.use((req, res, next) => {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket?.remoteAddress;
  req.clientIp = ip;
  req.isBlocked = () => {
    if (!ip) return false;
    const attempt = failedLogins[ip];
    if (attempt && attempt.blockUntil > Date.now()) return true;
    if (attempt && attempt.blockUntil <= Date.now()) delete failedLogins[ip];
    return false;
  };
  req.recordFailedLogin = () => {
    if (!ip) return;
    if (!failedLogins[ip]) failedLogins[ip] = { count: 0, blockUntil: 0 };
    failedLogins[ip].count++;
    if (failedLogins[ip].count >= MAX_FAIL) failedLogins[ip].blockUntil = Date.now() + BLOCK_MINS * 60 * 1000;
  };
  req.recordSuccessfulLogin = () => {
    if (ip) delete failedLogins[ip];
  };
  next();
});

// ─── CDAV (CalDAV & CardDAV) ─────────────────────────────────────────────────
// MUST be registered before API auth middleware so .well-known URLs work without token
require('./cdav')(app, dbData, saveDB, getUserData, getUserDir, fs, path);

// ─── FreshRSS Sync API (Google Reader + Fever) ──────────────────────────────
// Uses its own auth (Basic Auth / GReader tokens / Fever API key) — before /api auth middleware
// We need getRssData from freshrss module, but freshrss needs /api auth middleware.
// Solution: create getRssData inline here for sync, and also in freshrss module.
const freshrssSync = require('./freshrss-sync');

// Shared helpers object — starts with minimal getRssData, gets upgraded after freshrss.js loads
const sharedRssHelpers = {
  getRssData: function(username) {
    if (!dbData.userData) dbData.userData = {};
    if (!dbData.userData[username]) dbData.userData[username] = {};
    if (!dbData.userData[username].rss) {
      dbData.userData[username].rss = { feeds: [], articles: [], settings: { refreshInterval: 5, maxArticlesPerFeed: 100, theme: 'default', customCss: '', layout: 'list' } };
    }
    const rss = dbData.userData[username].rss;
    if (!rss.feeds) rss.feeds = [];
    if (!rss.articles) rss.articles = [];
    return rss;
  },
  fetchUrl: null,
  parseFeed: null,
  concurrentRefresh: null,
  forceRefreshUser: function() {} // no-op until freshrss.js loads
};

freshrssSync(app, dbData, saveDB, getUserData, getUserDir, fs, path, 
  (...args) => sharedRssHelpers.getRssData(...args),
  (...args) => sharedRssHelpers.fetchUrl ? sharedRssHelpers.fetchUrl(...args) : Promise.reject(new Error('Not ready')),
  (...args) => sharedRssHelpers.parseFeed ? sharedRssHelpers.parseFeed(...args) : Promise.reject(new Error('Not ready')),
  (...args) => sharedRssHelpers.forceRefreshUser(...args),
  (...args) => sharedRssHelpers.concurrentRefresh ? sharedRssHelpers.concurrentRefresh(...args) : Promise.reject(new Error('Not ready'))
);

// ─── Auth ────────────────────────────────────────────────────────────────────
const sessions = {};
app.post('/api/auth/login', (req,res) => {
  if (req.isBlocked()) return res.status(429).json({error: `Çok fazla hatalı deneme. Lütfen ${BLOCK_MINS} dakika bekleyin.`});
  const u = dbData.users.find(x=>x.username===req.body.username&&x.password===req.body.password);
  if (!u) {
    req.recordFailedLogin();
    return res.status(401).json({error:'Geçersiz kullanıcı adı veya şifre'});
  }
  req.recordSuccessfulLogin();
  const token = uuidv4();
  sessions[token] = {id:u.id, username:u.username, role:u.role};
  res.json({token, user:sessions[token]});
});
app.post('/api/auth/logout', (req,res) => {
  const t = req.headers.authorization?.split(' ')[1];
  if (t) delete sessions[t];
  res.json({success:true});
});
app.use('/api', (req,res,next) => {
  if (req.path.startsWith('/auth/')) return next();
  const t = req.headers.authorization?.split(' ')[1] || req.query.token;
  const u = sessions[t];
  if (!u) return res.status(401).json({error:'Yetkisiz'});
  req.user = u;
  next();
});

// ─── FreshRSS (RSS Reader, must be after auth middleware) ────────────────────
const freshrssHelpers = require('./freshrss')(app, dbData, saveDB, getUserData, getUserDir, fs, path);
// Now upgrade the shared helpers with the real implementations
if (freshrssHelpers) {
  if (freshrssHelpers.getRssData) sharedRssHelpers.getRssData = freshrssHelpers.getRssData;
  if (freshrssHelpers.fetchUrl) sharedRssHelpers.fetchUrl = freshrssHelpers.fetchUrl;
  if (freshrssHelpers.parseFeed) sharedRssHelpers.parseFeed = freshrssHelpers.parseFeed;
  if (freshrssHelpers.forceRefreshUser) sharedRssHelpers.forceRefreshUser = freshrssHelpers.forceRefreshUser;
  if (freshrssHelpers.concurrentRefresh) sharedRssHelpers.concurrentRefresh = freshrssHelpers.concurrentRefresh;
}

// ─── WebDAV (per-user file access) ───────────────────────────────────────────
app.use('/dav', async (req, res, next) => {
  const method = req.method.toUpperCase();
  if (!['PROPFIND','GET','PUT','DELETE','MKCOL','MOVE','COPY','OPTIONS','HEAD','PROPPATCH','LOCK','UNLOCK'].includes(method)) return next();

  res.set('DAV', '1, 2');
  res.set('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, MOVE, COPY');
  if (method === 'OPTIONS') return res.status(200).end();

  // Basic Auth
  if (req.isBlocked && req.isBlocked()) return res.status(429).send('Too many failed attempts. Try again later.');
  const b64 = (req.headers.authorization || '').split(' ')[1] || '';
  if (!b64) {
    if (!req.headers['x-no-browser-auth']) res.set('WWW-Authenticate','Basic realm="StorageBerry Files"');
    return res.status(401).send('Auth required');
  }
  const [login,pw] = Buffer.from(b64,'base64').toString().split(':');
  const user = dbData.users.find(u => u.username===login && u.password===pw);
  if (!user) {
    if(req.recordFailedLogin) req.recordFailedLogin();
    if (!req.headers['x-no-browser-auth']) {
      res.set('WWW-Authenticate','Basic realm="StorageBerry Files"');
    }
    return res.status(401).send('Bad credentials');
  }
  if(req.recordSuccessfulLogin) req.recordSuccessfulLogin();

  const userDir = getUserDir(user.username);
  const filesDir = path.join(userDir, 'files');
  fs.ensureDirSync(filesDir);
  
  // Special dot-directories that live in userDir root
  const SYSTEM_DIRS = ['.trash', '.calendars', '.contacts'];
  
  // Decode and sanitize path
  let relPath = decodeURIComponent(req.path).replace(/^\/+/,'').replace(/\/+$/,'');
  relPath = relPath.replace(/\.\./g, '');
  
  // Resolve actual path: dot-dirs → userDir, everything else → filesDir
  const topSegment = relPath.split('/')[0];
  const absPath = SYSTEM_DIRS.includes(topSegment)
    ? path.join(userDir, relPath)
    : path.join(filesDir, relPath);

  // Cloudflare destination header fix
  if (req.headers.destination) {
    try { const d = new URL(req.headers.destination); req.headers.destination = d.pathname; } catch(e) {}
  }

  console.log(`[DAV] ${method} /${relPath||'(root)'} user=${user.username}`);

  // Get disk usage for quota
  const getQuota = () => {
    try {
      const { execSync } = require('child_process');
      const df = execSync('df -B1 ' + filesRoot, {encoding:'utf8'});
      const parts = df.split('\n')[1].split(/\s+/);
      return { used: parseInt(parts[2])||0, available: parseInt(parts[3])||0 };
    } catch(e) { return { used: 0, available: 0 }; }
  };

  if (method === 'PROPFIND') {
    const depth = req.headers.depth || '0';
    
    // For root, absPath = filesDir. Check existence
    if (relPath && !fs.existsSync(absPath)) return res.status(404).send('Not Found');
    const isRoot = !relPath;
    const targetPath = isRoot ? filesDir : absPath;
    const st = fs.statSync(targetPath);
    const href = '/dav/' + relPath + (st.isDirectory() && relPath ? '/' : '');
    
    let responses = '';
    if (st.isDirectory()) {
      const quota = isRoot ? getQuota() : null;
      const quotaXml = quota ? `\n  <d:quota-available-bytes>${quota.available}</d:quota-available-bytes>\n  <d:quota-used-bytes>${quota.used}</d:quota-used-bytes>` : '';
      
      responses += `<d:response><d:href>${encodeURI(href || '/dav/')}</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/></d:resourcetype>
  <d:displayname>${relPath ? relPath.split('/').pop() : 'StorageBerry'}</d:displayname>${quotaXml}
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n`;
      
      if (depth !== '0') {
        const addEntry = (name, cp) => {
          const cs = fs.statSync(cp);
          const ch = '/dav/' + (relPath ? relPath + '/' : '') + encodeURIComponent(name) + (cs.isDirectory() ? '/' : '');
          if (cs.isDirectory()) {
            responses += `<d:response><d:href>${ch}</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/></d:resourcetype>
  <d:displayname>${name}</d:displayname>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n`;
          } else {
            responses += `<d:response><d:href>${ch}</d:href><d:propstat><d:prop>
  <d:resourcetype/>
  <d:displayname>${name}</d:displayname>
  <d:getcontentlength>${cs.size}</d:getcontentlength>
  <d:getcontenttype>${mime.lookup(name)||'application/octet-stream'}</d:getcontenttype>
  <d:getlastmodified>${cs.mtime.toUTCString()}</d:getlastmodified>
  <d:getetag>"${Math.floor(cs.mtimeMs)}-${cs.size}"</d:getetag>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n`;
          }
        };
        
        try {
          if (isRoot) {
            // Merge: system dirs from userDir + contents of filesDir
            SYSTEM_DIRS.forEach(sd => {
              const sp = path.join(userDir, sd);
              if (fs.existsSync(sp)) addEntry(sd, sp);
            });
            fs.readdirSync(filesDir).forEach(name => addEntry(name, path.join(filesDir, name)));
          } else {
            fs.readdirSync(targetPath).forEach(name => addEntry(name, path.join(targetPath, name)));
          }
        } catch(e) {}
      }
    } else {
      responses += `<d:response><d:href>${encodeURI(href)}</d:href><d:propstat><d:prop>
  <d:resourcetype/>
  <d:displayname>${relPath.split('/').pop()}</d:displayname>
  <d:getcontentlength>${st.size}</d:getcontentlength>
  <d:getcontenttype>${mime.lookup(absPath)||'application/octet-stream'}</d:getcontenttype>
  <d:getlastmodified>${st.mtime.toUTCString()}</d:getlastmodified>
  <d:getetag>"${Math.floor(st.mtimeMs)}-${st.size}"</d:getetag>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n`;
    }

    res.set('Content-Type','application/xml; charset=utf-8');
    return res.status(207).send(`<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus xmlns:d="DAV:">\n${responses}</d:multistatus>`);
  }

  if (method === 'GET' || method === 'HEAD') {
    if (!fs.existsSync(absPath)) return res.status(404).send('Not Found');
    if (fs.statSync(absPath).isDirectory()) return res.send('StorageBerry WebDAV - ' + user.username);
    return res.sendFile(absPath);
  }

  if (method === 'PUT') {
    let data = [];
    req.on('data', chunk => data.push(chunk));
    req.on('end', () => {
      fs.ensureDirSync(path.dirname(absPath));
      fs.writeFileSync(absPath, Buffer.concat(data));
      res.status(201).end();
    });
    return;
  }

  if (method === 'DELETE') {
    if (fs.existsSync(absPath)) fs.removeSync(absPath);
    return res.status(204).end();
  }

  if (method === 'MKCOL') {
    fs.ensureDirSync(absPath);
    return res.status(201).end();
  }

  if (method === 'MOVE' || method === 'COPY') {
    const destPath = req.headers.destination;
    if (!destPath) return res.status(400).send('No Destination');
    let destRel = destPath.replace(/^\/dav\/?/, '').replace(/\/+$/, '');
    destRel = decodeURIComponent(destRel).replace(/\.\./g, '');
    const destTop = destRel.split('/')[0];
    const destAbs = SYSTEM_DIRS.includes(destTop) ? path.join(userDir, destRel) : path.join(filesDir, destRel);
    fs.ensureDirSync(path.dirname(destAbs));
    if (method === 'MOVE') fs.moveSync(absPath, destAbs, {overwrite:true});
    else fs.copySync(absPath, destAbs, {overwrite:true});
    return res.status(201).end();
  }

  if (method === 'PROPPATCH') {
    res.set('Content-Type','application/xml; charset=utf-8');
    return res.status(207).send(`<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus xmlns:d="DAV:"><d:response><d:href>${req.originalUrl}</d:href><d:propstat><d:prop/><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
  }

  if (method === 'LOCK') {
    const token = 'opaquelocktoken:' + require('crypto').randomUUID();
    res.set('Content-Type','application/xml; charset=utf-8');
    res.set('Lock-Token', `<${token}>`);
    return res.status(200).send(`<?xml version="1.0" encoding="utf-8"?>
<d:prop xmlns:d="DAV:"><d:lockdiscovery><d:activelock>
<d:locktype><d:write/></d:locktype><d:lockscope><d:exclusive/></d:lockscope>
<d:depth>infinity</d:depth><d:owner><d:href>${user.username}</d:href></d:owner>
<d:timeout>Second-3600</d:timeout>
<d:locktoken><d:href>${token}</d:href></d:locktoken>
</d:activelock></d:lockdiscovery></d:prop>`);
  }
  if (method === 'UNLOCK') return res.status(204).end();

  next();
});

// ─── User Management ─────────────────────────────────────────────────────────
app.get('/api/users', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({error:'Yetkisiz'});
  res.json(dbData.users.map(u=>({id:u.id, username:u.username, role:u.role, quota:u.quota||0})));
});
app.post('/api/users', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({error:'Yetkisiz'});
  const {username,password,role} = req.body;
  if (dbData.users.find(u=>u.username===username)) return res.status(400).json({error:'Kullanıcı zaten var'});
  const nu = {id:uuidv4(), username, password, role:role||'user'};
  dbData.users.push(nu);
  getUserDir(username);
  saveDB();
  res.json({success:true, user:{id:nu.id,username:nu.username,role:nu.role}});
});
app.delete('/api/users/:id', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({error:'Yetkisiz'});
  const u = dbData.users.find(x=>x.id===req.params.id);
  if (!u) return res.status(404).json({error:'Bulunamadı'});
  if (u.id === req.user.id) return res.status(400).json({error:'Kendinizi silemezsiniz'});
  const adminCount = dbData.users.filter(x=>x.role==='admin').length;
  if (u.role==='admin' && adminCount <= 1) return res.status(400).json({error:'Son admin silinemez'});
  // Kullanıcı verisini sil
  const ud = path.join(USERS_DIR, u.username);
  if (fs.existsSync(ud)) fs.removeSync(ud);
  if (dbData.userData[u.username]) delete dbData.userData[u.username];
  dbData.users = dbData.users.filter(x=>x.id!==req.params.id);
  saveDB(); 
  // Not: Kullanıcı silindiğinde UserManager'dan silmek karmaşık olduğu için 
  // basitçe db'den siliyoruz. Yeni loginlerde yetki alamayacak.
  res.json({success:true});
});
app.put('/api/users/:id/password', (req,res) => {
  const u = dbData.users.find(x=>x.id===req.params.id);
  if (!u) return res.status(404).json({error:'Bulunamadı'});
  if (req.user.role!=='admin'&&req.user.id!==u.id) return res.status(403).json({error:'Yetkiniz yok'});
  u.password = req.body.newPassword;
  saveDB();
  res.json({success:true});
});

// ─── Files (per-user) ────────────────────────────────────────────────────────
app.get('/api/files', (req,res) => {
  const ud = getUserDir(req.user.username);
  const isTrash = req.query.trash==='true';
  const root = isTrash ? path.join(ud,'.trash') : path.join(ud,'files');
  const list = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    try { fs.readdirSync(dir).forEach(f => {
      if (f.startsWith('.')) return;
      const fp=path.join(dir,f), st=fs.statSync(fp), rel=path.relative(root,fp).replace(/\\/g,'/');
      if (st.isDirectory()) walk(fp); else list.push({name:f,path:rel,size:st.size,mimetype:mime.lookup(f)||'application/octet-stream',modified:st.mtime});
    }); } catch(e) {}
  }
  walk(root); res.json(list);
});
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const rel = req.body?.relativePath || file.originalname;
    const dest = path.join(getUserDir(req.user.username), 'files', path.dirname(rel));
    fs.ensureDirSync(dest);
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const rel = req.body?.relativePath || file.originalname;
    cb(null, path.basename(rel));
  }
});
app.post('/api/upload', (req, res, next) => {
  // Parse relativePath from multipart before multer processes file
  multer({storage: uploadStorage, limits: {fileSize: 10*1024*1024*1024}}).single('file')(req, res, (err) => {
    if (err) return res.status(500).json({error: err.message});
    if (!req.file) return res.status(400).json({error:'No file'});
    // Quota check after write
    const userObj = dbData.users.find(u=>u.username===req.user.username);
    if (userObj && userObj.quota && userObj.quota > 0) {
      const ud = getUserDir(req.user.username);
      const used = getUserDirSize(path.join(ud,'files'));
      if (used > userObj.quota) {
        fs.removeSync(req.file.path);
        return res.status(413).json({error:'Kota aşıldı. Yeterli alan yok.'});
      }
    }
    res.json({success:true});
  });
});
app.post('/api/files/trash', (req,res) => {
  const ud=getUserDir(req.user.username);
  const fp=path.join(ud,'files',req.body.filePath), dest=path.join(ud,'.trash',req.body.filePath);
  fs.ensureDirSync(path.dirname(dest)); fs.moveSync(fp,dest,{overwrite:true});
  res.json({success:true});
});
app.post('/api/files/restore', (req,res) => {
  const ud=getUserDir(req.user.username);
  const fp=path.join(ud,'.trash',req.body.filePath), dest=path.join(ud,'files',req.body.filePath);
  fs.ensureDirSync(path.dirname(dest)); fs.moveSync(fp,dest,{overwrite:true});
  res.json({success:true});
});
app.post('/api/files/delete', (req,res) => { fs.removeSync(path.join(getUserDir(req.user.username),'.trash',req.body.filePath)); res.json({success:true}); });
app.post('/api/trash/empty', (req,res) => { fs.emptyDirSync(path.join(getUserDir(req.user.username),'.trash')); res.json({success:true}); });
app.post('/api/folders/trash', (req,res) => {
  const ud=getUserDir(req.user.username);
  const fp=path.join(ud,'files',req.body.folderPath), dest=path.join(ud,'.trash',path.basename(req.body.folderPath)+'-'+Date.now());
  fs.ensureDirSync(path.dirname(dest)); fs.moveSync(fp,dest,{overwrite:true});
  res.json({success:true});
});
app.get('/api/file-content', (req,res) => { res.sendFile(path.join(getUserDir(req.user.username),'files',req.query.path)); });

// ─── Rename (file or folder) ────────────────────────────────────────────────
app.post('/api/files/rename', (req,res) => {
  const { oldPath, newName } = req.body;
  if (!oldPath || !newName) return res.status(400).json({error:'Eksik parametre'});
  const ud = getUserDir(req.user.username);
  const oldAbs = path.join(ud, 'files', oldPath);
  if (!fs.existsSync(oldAbs)) return res.status(404).json({error:'Dosya bulunamadı'});
  const dir = path.dirname(oldAbs);
  const newAbs = path.join(dir, newName.replace(/[<>:"/\\|?*]/g,''));
  if (fs.existsSync(newAbs)) return res.status(400).json({error:'Bu isimde dosya zaten var'});
  fs.moveSync(oldAbs, newAbs);
  res.json({success:true});
});

// ─── Create Folder ──────────────────────────────────────────────────────────
app.post('/api/folders/create', (req,res) => {
  const { folderPath } = req.body;
  if (!folderPath) return res.status(400).json({error:'Klasör adı gerekli'});
  const ud = getUserDir(req.user.username);
  const abs = path.join(ud, 'files', folderPath);
  if (fs.existsSync(abs)) return res.status(400).json({error:'Bu klasör zaten var'});
  fs.ensureDirSync(abs);
  res.json({success:true});
});

// ─── Search ─────────────────────────────────────────────────────────────────
app.get('/api/search', (req,res) => {
  const q = (req.query.q||'').toLowerCase().trim();
  if (!q) return res.json([]);
  const ud = getUserDir(req.user.username);
  const root = path.join(ud, 'files');
  const results = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    try { fs.readdirSync(dir).forEach(f => {
      if (f.startsWith('.')) return;
      const fp = path.join(dir, f), st = fs.statSync(fp);
      const rel = path.relative(root, fp).replace(/\\\\/g, '/');
      if (f.toLowerCase().includes(q)) {
        results.push({ name:f, path:rel, size:st.size, isDirectory:st.isDirectory(), mimetype:mime.lookup(f)||'application/octet-stream', modified:st.mtime });
      }
      if (st.isDirectory()) walk(fp);
    }); } catch(e) {}
  }
  walk(root);
  res.json(results.slice(0, 50));
});

// ─── Dashboard ──────────────────────────────────────────────────────────────
app.get('/api/dashboard', (req,res) => {
  const ud = getUserDir(req.user.username);
  const root = path.join(ud, 'files');
  const recentFiles = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    try { fs.readdirSync(dir).forEach(f => {
      if (f.startsWith('.')) return;
      const fp = path.join(dir, f), st = fs.statSync(fp);
      const rel = path.relative(root, fp).replace(/\\\\/g, '/');
      if (st.isDirectory()) walk(fp);
      else recentFiles.push({ name:f, path:rel, size:st.size, mimetype:mime.lookup(f)||'application/octet-stream', modified:st.mtime });
    }); } catch(e) {}
  }
  walk(root);
  recentFiles.sort((a,b) => new Date(b.modified) - new Date(a.modified));
  const userData = getUserData(req.user.username);
  const today = new Date().toISOString().split('T')[0];
  const todayTodos = (userData.todos||[]).filter(t=>!t.done);
  // Events
  const calDir = path.join(ud, '.calendars');
  const upcomingEvents = [];
  if (fs.existsSync(calDir)) fs.readdirSync(calDir).forEach(f => {
    if (!f.endsWith('.ics')) return;
    try {
      const c = fs.readFileSync(path.join(calDir,f),'utf-8');
      const s = c.match(/SUMMARY[^:]*:([^\r\n]+)/);
      const d = c.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/);
      if (s&&d) { const date=d[1]+'-'+d[2]+'-'+d[3]; if(date>=today) upcomingEvents.push({title:s[1].trim(),date}); }
    } catch(e){}
  });
  upcomingEvents.sort((a,b)=>a.date.localeCompare(b.date));
  // Notes count
  const notesCount = (userData.notes||[]).length;
  // Storage
  const used = getUserDirSize(root);
  const userObj = dbData.users.find(u=>u.username===req.user.username);
  const quota = userObj?.quota || 0;
  res.json({
    recentFiles: recentFiles.slice(0,8),
    todayTodos: todayTodos.slice(0,5),
    upcomingEvents: upcomingEvents.slice(0,5),
    notesCount,
    totalFiles: recentFiles.length,
    storageUsed: used,
    quota
  });
});

// ─── Storage Info (per-user) ─────────────────────────────────────────────────
app.get('/api/storage-info', (req,res) => {
  const ud=getUserDir(req.user.username), fd=path.join(ud,'files');
  let used=0,fc=0;
  function walk(dir){try{if(!fs.existsSync(dir))return;fs.readdirSync(dir).forEach(f=>{const fp=path.join(dir,f),s=fs.statSync(fp);if(s.isDirectory())walk(fp);else{used+=s.size;fc++}})}catch(e){}}
  walk(fd);
  let free=0,totalDisk=0;
  try {
    if (process.platform==='win32') {
      free=parseInt(require('child_process').execSync('powershell "(Get-PSDrive C).Free"',{encoding:'utf8'}).trim())||0;
      totalDisk=parseInt(require('child_process').execSync('powershell "(Get-PSDrive C).Size"',{encoding:'utf8'}).trim())||0;
    } else {
      const lines=require('child_process').execSync('df -B1 .',{encoding:'utf-8'}).trim().split('\n');
      if(lines.length>1){const p=lines[1].split(/\s+/);free=parseInt(p[3]);totalDisk=parseInt(p[1])}
    }
  } catch(e){free=require('os').freemem();totalDisk=free*2}
  const userObj = dbData.users.find(u=>u.username===req.user.username);
  const quota = userObj?.quota || 0;
  res.json({used,free,totalDisk,totalFiles:fc,
    totalContacts:fs.existsSync(path.join(ud,'.contacts'))?fs.readdirSync(path.join(ud,'.contacts')).filter(f=>f.endsWith('.vcf')).length:0,
    totalEvents:fs.existsSync(path.join(ud,'.calendars'))?fs.readdirSync(path.join(ud,'.calendars')).filter(f=>f.endsWith('.ics')).length:0,
    quota
  });
});

// ─── Contacts (per-user) ────────────────────────────────────────────────────
const decodeQP = (str) => {
  if (!str) return '';
  return str.replace(/=([0-9A-F]{2})/g, (match, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/=\r?\n/g, '');
};

const parseVCard = (vcf) => {
  const obj = { name: '', phone: '', email: '', birthday: '', organization: '', jobTitle: '', address: '', notes: '', photo: '' };
  
  // Helper to get value and handle Quoted-Printable/Charset
  const getVal = (line) => {
    let [meta, ...valParts] = line.split(':');
    let val = valParts.join(':').trim();
    if (meta.includes('ENCODING=QUOTED-PRINTABLE')) {
      val = decodeQP(val);
      // If it's UTF-8, we might need further decoding if the chars are multi-byte
      // But String.fromCharCode in decodeQP handles single bytes.
      // For real UTF-8 we might need Buffer.from(..., 'hex') or similar if it's encoded as hex.
      // However, decodeQP usually handles the =XX format.
    }
    return val;
  };

  const lines = vcf.split(/\r?\n/);
  let currentLine = '';
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith(' ') || lines[i].startsWith('\t')) {
      currentLine += lines[i].substring(1);
    } else {
      if (currentLine) {
        if (currentLine.startsWith('FN')) obj.name = getVal(currentLine);
        else if (currentLine.startsWith('TEL')) { if(!obj.phone) obj.phone = getVal(currentLine); }
        else if (currentLine.startsWith('EMAIL')) { if(!obj.email) obj.email = getVal(currentLine); }
        else if (currentLine.startsWith('BDAY')) obj.birthday = getVal(currentLine).replace(/-/g, '');
        else if (currentLine.startsWith('ORG')) obj.organization = getVal(currentLine);
        else if (currentLine.startsWith('TITLE')) obj.jobTitle = getVal(currentLine);
        else if (currentLine.startsWith('ADR')) obj.address = getVal(currentLine).replace(/;/g, ' ').trim();
        else if (currentLine.startsWith('NOTE')) obj.notes = getVal(currentLine);
        else if (currentLine.startsWith('PHOTO')) {
          const parts = currentLine.split(':');
          const meta = parts[0];
          const data = parts.slice(1).join(':');
          if (meta.includes('ENCODING=b') || meta.includes('BASE64')) {
            obj.photo = data; // Keep as base64
          }
        }
      }
      currentLine = lines[i];
    }
  }
  return obj;
};

app.get('/api/contacts', (req,res) => {
  const dir=path.join(getUserDir(req.user.username),'.contacts'), list=[];
  if(fs.existsSync(dir)) fs.readdirSync(dir).forEach(f=>{
    if(!f.endsWith('.vcf'))return;
    const fp = path.join(dir,f);
    try {
      if(!fs.statSync(fp).isFile()) return;
      const c = fs.readFileSync(fp,'utf-8');
      const contact = parseVCard(c);
      list.push({ id: f, ...contact });
    } catch(e){}
  });
  res.json(list);
});
const genVCard = (c) => {
  let v = `BEGIN:VCARD\nVERSION:3.0\nFN:${c.name||''}\n`;
  if (c.phone) v += `TEL:${c.phone}\n`;
  if (c.email) v += `EMAIL:${c.email}\n`;
  if (c.birthday) v += `BDAY:${c.birthday.replace(/-/g, '')}\n`;
  if (c.organization) v += `ORG:${c.organization}\n`;
  if (c.jobTitle) v += `TITLE:${c.jobTitle}\n`;
  if (c.address) v += `ADR:;;${c.address.replace(/,/g, ';')};;;\n`;
  if (c.notes) v += `NOTE:${c.notes}\n`;
  if (c.photo) {
    const photoData = c.photo.includes(',') ? c.photo.split(',')[1] : c.photo;
    v += `PHOTO;ENCODING=b;TYPE=JPEG:${photoData}\n`;
  }
  v += `END:VCARD`;
  return v;
};

app.post('/api/contacts', (req,res) => {
  const id=uuidv4()+'.vcf';
  fs.writeFileSync(path.join(getUserDir(req.user.username),'.contacts',id), genVCard(req.body));
  res.json({success:true});
});

app.put('/api/contacts/:id', (req, res) => {
  const fp = path.join(getUserDir(req.user.username), '.contacts', req.params.id);
  if (!fs.existsSync(fp)) return res.status(404).json({error: 'Not found'});
  fs.writeFileSync(fp, genVCard(req.body));
  res.json({success:true});
});

app.post('/api/contacts/bulk', (req,res) => {
  const ud=getUserDir(req.user.username), dir=path.join(ud,'.contacts');
  fs.ensureDirSync(dir);
  if(Array.isArray(req.body)){
    req.body.forEach(c=>{
      const id=uuidv4()+'.vcf';
      fs.writeFileSync(path.join(dir,id), genVCard(c));
    });
  }
  res.json({success:true});
});
app.delete('/api/contacts/:id', (req,res) => {
  const fp=path.join(getUserDir(req.user.username),'.contacts',req.params.id);
  if(fs.existsSync(fp))fs.unlinkSync(fp); res.json({success:true});
});

// ─── Events (per-user) ──────────────────────────────────────────────────────
app.get('/api/events', (req,res) => {
  const dir=path.join(getUserDir(req.user.username),'.calendars'), list=[];
  if(fs.existsSync(dir)) fs.readdirSync(dir).forEach(f=>{
    if(!f.endsWith('.ics'))return;
    const fp = path.join(dir,f);
    try {
      if(!fs.statSync(fp).isFile()) return;
      const c=fs.readFileSync(fp,'utf-8');
      const s=c.match(/SUMMARY[^:]*:([^\r\n]+)/);
      const dStart=c.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/);
      const dEnd=c.match(/DTEND[^:]*:(\d{4})(\d{2})(\d{2})/);
      const colorMatch = c.match(/(?:X-APPLE-CALENDAR-COLOR|X-COLOR|COLOR):([^\r\n]+)/);
      if(s&&dStart) {
        list.push({
          id:f,
          title:s[1].trim(),
          date:`${dStart[1]}-${dStart[2]}-${dStart[3]}`,
          endDate: dEnd ? `${dEnd[1]}-${dEnd[2]}-${dEnd[3]}` : `${dStart[1]}-${dStart[2]}-${dStart[3]}`,
          color: colorMatch ? colorMatch[1].trim() : 'var(--accent)'
        });
      }
    } catch(e){}
  });
  res.json(list);
});
app.post('/api/events', (req,res) => {
  const id=uuidv4()+'.ics', d1=req.body.date.replace(/-/g,'');
  const d2=(req.body.endDate || req.body.date).replace(/-/g,'');
  const color = req.body.color || '#ff3366';
  fs.writeFileSync(path.join(getUserDir(req.user.username),'.calendars',id), `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:${req.body.title}\nDTSTART:${d1}\nDTEND:${d2}\nX-APPLE-CALENDAR-COLOR:${color}\nCOLOR:${color}\nX-COLOR:${color}\nEND:VEVENT\nEND:VCALENDAR`);
  res.json({success:true});
});
app.post('/api/events/bulk', (req,res) => {
  const ud=getUserDir(req.user.username), dir=path.join(ud,'.calendars');
  fs.ensureDirSync(dir);
  if(Array.isArray(req.body)){
    req.body.forEach(e=>{
      const id=uuidv4()+'.ics', d1=(e.date||'').replace(/-/g,'');
      const d2=(e.endDate||e.date||'').replace(/-/g,'');
      const color = e.color || '#ff3366';
      fs.writeFileSync(path.join(dir,id), `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:${e.title}\nDTSTART:${d1}\nDTEND:${d2}\nDESCRIPTION:${e.description||''}\nX-APPLE-CALENDAR-COLOR:${color}\nCOLOR:${color}\nX-COLOR:${color}\nEND:VEVENT\nEND:VCALENDAR`);
    });
  }
  res.json({success:true});
});
app.delete('/api/events/:id', (req,res) => {
  const fp=path.join(getUserDir(req.user.username),'.calendars',req.params.id);
  if(fs.existsSync(fp))fs.unlinkSync(fp); res.json({success:true});
});
const GLOBAL_CACHE_FILE = path.join(DATA_DIR, 'global_cache.json');
async function getGlobalCache() {
  try { if(fs.existsSync(GLOBAL_CACHE_FILE)) return await fs.readJson(GLOBAL_CACHE_FILE); } catch(e){}
  return { holidays: {}, countries: [] };
}
async function saveGlobalCache(cache) {
  try { await fs.writeJson(GLOBAL_CACHE_FILE, cache); } catch(e){}
}

app.get('/api/birthdays', (req,res) => {
  const dir = path.join(getUserDir(req.user.username), '.contacts');
  const list = [];
  if(fs.existsSync(dir)) fs.readdirSync(dir).forEach(f => {
    if(!f.endsWith('.vcf')) return;
    try {
      const c = fs.readFileSync(path.join(dir, f), 'utf-8');
      const bday = c.match(/BDAY:(\d{4})(\d{2})(\d{2})/);
      const name = c.match(/FN:([^\r\n]+)/);
      if(bday && name) {
        list.push({ name: name[1].trim(), monthDay: `${bday[2]}-${bday[3]}` });
      }
    } catch(e){}
  });
  res.json(list);
});

const prefetchHolidays = async (country) => {
  const cache = await getGlobalCache();
  const currentYear = new Date().getFullYear();
  const range = [-4, -3, -2, -1, 0, 1];
  let changed = false;
  
  for (const offset of range) {
    const year = currentYear + offset;
    const key = `${country}_${year}`;
    if (!cache.holidays[key]) {
      try {
        console.log(`[HOLIDAYS] Fetching ${key}...`);
        const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`);
        if (r.ok) {
          const data = await r.json();
          cache.holidays[key] = data.map(h => ({ date: h.date, name: h.localName || h.name }));
          changed = true;
          await new Promise(res => setTimeout(res, 500)); // Respect API limits
        }
      } catch(e) { console.error(`[HOLIDAYS] Failed ${key}`, e.message); }
    }
  }
  if (changed) await saveGlobalCache(cache);
};

app.get('/api/holidays', async (req,res) => {
  const { country, year } = req.query;
  if(!country || !year) return res.json([]);
  const cache = await getGlobalCache();
  const key = `${country}_${year}`;
  
  // Return from cache if exists
  if(cache.holidays[key]) {
    // Still trigger prefetch in background if other years are missing
    prefetchHolidays(country).catch(()=>{});
    return res.json(cache.holidays[key]);
  }

  try {
    const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`);
    if(!r.ok) throw new Error('API Error');
    const data = await r.json();
    const holidays = data.map(h => ({ date: h.date, name: h.localName || h.name }));
    cache.holidays[key] = holidays;
    await saveGlobalCache(cache);
    res.json(holidays);
    // Prefetch surrounding years in background
    prefetchHolidays(country).catch(()=>{});
  } catch(e){ res.json([]); }
});

app.get('/api/holidays/countries', async (req,res) => {
  const cache = await getGlobalCache();
  if(cache.countries && cache.countries.length) return res.json(cache.countries);

  try {
    const r = await fetch('https://date.nager.at/api/v3/AvailableCountries');
    if(!r.ok) throw new Error('API Error');
    const data = await r.json();
    const countries = data.map(c => ({ countryCode: c.countryCode, name: c.name }));
    cache.countries = countries;
    await saveGlobalCache(cache);
    res.json(countries);
  } catch(e){ res.json([]); }
});
app.get('/api/calendar-settings', (req,res) => res.json(dbData.calendarSettings||{}));
app.put('/api/calendar-settings', (req,res) => { dbData.calendarSettings=req.body; saveDB(); res.json({success:true}); });

// ─── Todos & Schedule (per-user) ────────────────────────────────────────────
app.get('/api/todos', (req,res) => res.json(getUserData(req.user.username).todos||[]));
app.post('/api/todos', (req,res) => {
  const ud=getUserData(req.user.username);
  const t={id:uuidv4(),text:req.body.text,period:req.body.period,done:false};
  ud.todos.push(t); saveDB(); res.json(t);
});
app.put('/api/todos/:id', (req,res) => {
  const ud=getUserData(req.user.username);
  const t=ud.todos.find(x=>x.id===req.params.id);
  if(t){Object.assign(t,req.body);saveDB()} res.json(t||{});
});
app.delete('/api/todos/:id', (req,res) => {
  const ud=getUserData(req.user.username);
  ud.todos=ud.todos.filter(x=>x.id!==req.params.id); saveDB(); res.json({success:true});
});
app.get('/api/schedule', (req,res) => res.json(getUserData(req.user.username).schedule||{}));
app.put('/api/schedule', (req,res) => { getUserData(req.user.username).schedule=req.body; saveDB(); res.json({success:true}); });
app.get('/api/app-settings', (req,res) => res.json(dbData.appSettings||{language:'tr'}));
app.put('/api/app-settings', (req,res) => { dbData.appSettings=Object.assign(dbData.appSettings||{},req.body); saveDB(); res.json({success:true}); });

// ─── Notes (per-user) ───────────────────────────────────────────────────────
app.get('/api/notes', (req,res) => {
  const ud = getUserData(req.user.username);
  res.json(ud.notes||[]);
});
app.post('/api/notes', (req,res) => {
  const ud = getUserData(req.user.username);
  const note = { id:uuidv4(), title:req.body.title||'Untitled', content:req.body.content||'', color:req.body.color||'#ff3366', createdAt:Date.now(), updatedAt:Date.now() };
  ud.notes.push(note); saveDB(); res.json(note);
});
app.put('/api/notes/:id', (req,res) => {
  const ud = getUserData(req.user.username);
  const n = ud.notes.find(x=>x.id===req.params.id);
  if (!n) return res.status(404).json({error:'Not bulunamadı'});
  if (req.body.title!==undefined) n.title = req.body.title;
  if (req.body.content!==undefined) n.content = req.body.content;
  if (req.body.color!==undefined) n.color = req.body.color;
  n.updatedAt = Date.now();
  saveDB(); res.json(n);
});
app.delete('/api/notes/:id', (req,res) => {
  const ud = getUserData(req.user.username);
  ud.notes = ud.notes.filter(x=>x.id!==req.params.id); saveDB(); res.json({success:true});
});

// ─── User Quota ─────────────────────────────────────────────────────────────
app.put('/api/users/:id/quota', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({error:'Yetkisiz'});
  const u = dbData.users.find(x=>x.id===req.params.id);
  if (!u) return res.status(404).json({error:'Bulunamadı'});
  u.quota = parseInt(req.body.quota)||0; // bytes, 0 = unlimited
  saveDB(); res.json({success:true, quota:u.quota});
});
app.get('/api/users/:id/usage', (req,res) => {
  if (req.user.role!=='admin') return res.status(403).json({error:'Yetkisiz'});
  const u = dbData.users.find(x=>x.id===req.params.id);
  if (!u) return res.status(404).json({error:'Bulunamadı'});
  const ud = getUserDir(u.username);
  const used = getUserDirSize(path.join(ud,'files'));
  res.json({ used, quota: u.quota||0 });
});

// ─── Preview (per-user, token in query) ──────────────────────────────────────
app.use('/previews', (req,res) => {
  const t = req.query.token || req.headers.authorization?.split(' ')[1];
  const u = sessions[t];
  if (!u) return res.status(401).send('Unauthorized');
  
  // Decode the path properly (handles %20, encoded chars etc)
  const decodedPath = decodeURIComponent(req.path);
  const fp = path.resolve(getUserDir(u.username), 'files', decodedPath.replace(/^\/+/, ''));
  
  // Security: ensure file is within user directory
  const userFiles = path.resolve(getUserDir(u.username), 'files');
  if (!fp.startsWith(userFiles)) return res.status(403).send('Forbidden');
  
  if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) return res.status(404).send('Not found');
  
  // Set proper content type
  const ct = mime.lookup(fp) || 'application/octet-stream';
  res.set('Content-Type', ct);
  res.set('Content-Disposition', 'inline');
  
  // Stream the file for performance
  const stream = fs.createReadStream(fp);
  stream.pipe(res);
  stream.on('error', () => res.status(500).send('Read error'));
});

// ─── Shares (Link Sharing) ───────────────────────────────────────────────────
app.get('/api/shares', (req, res) => {
  res.json((dbData.shares || []).filter(s => s.username === req.user.username));
});
app.post('/api/shares', (req, res) => {
  if (!dbData.shares) dbData.shares = [];
  const existing = dbData.shares.find(s => s.username === req.user.username && s.path === req.body.path);
  if (existing) return res.json(existing);
  
  const token = uuidv4().substring(0,8);
  const share = { id: uuidv4(), token, username: req.user.username, path: req.body.path, isFolder: req.body.isFolder, name: req.body.name, createdAt: Date.now() };
  dbData.shares.push(share);
  saveDB();
  res.json(share);
});
app.delete('/api/shares/:id', (req, res) => {
  dbData.shares = (dbData.shares || []).filter(s => !(s.id === req.params.id && s.username === req.user.username));
  saveDB();
  res.json({success:true});
});

app.get('/public-api/shares/:token', (req, res) => {
  const share = (dbData.shares || []).find(s => s.token === req.params.token);
  if (!share) return res.status(404).json({error: 'Bulunamadı'});
  res.json({ name: share.name, isFolder: share.isFolder, createdAt: share.createdAt });
});
app.get('/public-api/shares/:token/files', (req, res) => {
  const share = (dbData.shares || []).find(s => s.token === req.params.token);
  if (!share || !share.isFolder) return res.status(404).json({error: 'Bulunamadı'});
  const ud = getUserDir(share.username);
  const root = path.join(ud, 'files', share.path);
  const list = [];
  try {
    fs.readdirSync(root).forEach(f => {
      if (f.startsWith('.')) return;
      const st = fs.statSync(path.join(root, f));
      list.push({ name: f, isDirectory: st.isDirectory(), size: st.size, modified: st.mtime, mimetype: mime.lookup(f) || 'application/octet-stream' });
    });
  } catch(e){}
  res.json(list);
});
app.get('/public-api/shares/:token/download', (req, res) => {
  const share = (dbData.shares || []).find(s => s.token === req.params.token);
  if (!share) return res.status(404).send('Bulunamadı');
  const ud = getUserDir(share.username);
  let target = path.join(ud, 'files', share.path);
  
  // If it's a folder and no specific file requested, send as ZIP
  if (share.isFolder && !req.query.path) {
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) return res.status(404).send('Bulunamadı');
    const zipName = (share.name || 'folder') + '.zip';
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="${zipName}"`);
    const archive = archiver('zip', { zlib: { level: 5 } });
    archive.on('error', err => res.status(500).send('ZIP hatası'));
    archive.pipe(res);
    archive.directory(target, share.name || 'folder');
    archive.finalize();
    return;
  }
  
  if (share.isFolder && req.query.path) {
    const p = path.normalize(req.query.path).replace(/^(\.\.[\/\\])+/, '');
    target = path.join(target, p);
  }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) return res.status(404).send('Bulunamadı');
  res.download(target);
});

// ─── Frontend ────────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../client/dist')));
app.get('*', (req,res) => {
  const idx = path.join(__dirname, '../client/dist/index.html');
  if (fs.existsSync(idx)) res.sendFile(idx);
  else res.send('StorageBerry Server Running');
});
app.listen(5000, () => {
  console.log('\n======================================');
  console.log(' Web UI:    http://localhost:5000');
  console.log(' WebDAV:    http://localhost:5000/dav');
  console.log(' CalDAV:    http://localhost:5000/cdav/');
  console.log(' CardDAV:   http://localhost:5000/cdav/');
  console.log(' FreshRSS:  http://localhost:5000/freshrss');
  console.log(' GReader:   http://localhost:5000/freshrss/api/greader.php');
  console.log(' (DAVx5 Base URL: http://localhost:5000/cdav/');
  console.log('  Giriş bilgileri web arayüzü ile aynıdır)');
  console.log('======================================\n');
});
