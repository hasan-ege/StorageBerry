// StorageBerry Backend v2.1 - Filesystem-Synced + Calendar
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');
const mime = require('mime-types');
const { v2: webdav } = require('webdav-server');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const DAV_PORT = 1900;
const DATA_DIR = path.join(__dirname, 'data');
const STORAGE_PATH = path.join(DATA_DIR, 'storage');
const TRASH_PATH = path.join(STORAGE_PATH, '.trash');
const TRASH_META_PATH = path.join(DATA_DIR, 'trash_meta.json');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const TEMP_PATH = path.join(DATA_DIR, 'temp');
const FRONTEND_PATH = path.join(__dirname, '..', 'client', 'dist');

fs.ensureDirSync(STORAGE_PATH);
fs.ensureDirSync(TRASH_PATH);
fs.ensureDirSync(TEMP_PATH);

// ─── Database ───────────────────────────────────────────────────────────────
const db = {
  data: { shares: [], contacts: [], events: [], dav_credentials: { username: 'berry', password: 'berry' } },
  load() {
    try {
      if (fs.existsSync(DB_PATH)) this.data = fs.readJsonSync(DB_PATH);
    } catch (e) {
      this.data = { shares: [], contacts: [], events: [], dav_credentials: { username: 'berry', password: 'berry' } };
    }
    if (!Array.isArray(this.data.shares)) this.data.shares = [];
    if (!Array.isArray(this.data.contacts)) this.data.contacts = [];
    if (!Array.isArray(this.data.events)) this.data.events = [];
    if (!this.data.dav_credentials) this.data.dav_credentials = { username: 'berry', password: 'berry' };
  },
  save() { fs.writeJsonSync(DB_PATH, this.data, { spaces: 2 }); }
};
db.load();

// ─── Trash Metadata ─────────────────────────────────────────────────────────
const trashMeta = {
  data: {},
  load() {
    try { if (fs.existsSync(TRASH_META_PATH)) this.data = fs.readJsonSync(TRASH_META_PATH); } catch (e) { this.data = {}; }
  },
  save() { fs.writeJsonSync(TRASH_META_PATH, this.data, { spaces: 2 }); },
  set(fp, date) { this.data[fp] = date; this.save(); },
  remove(fp) { delete this.data[fp]; this.save(); },
  getDate(fp) { return this.data[fp] || null; }
};
trashMeta.load();

// ─── Auto-cleanup trash (15 days) ───────────────────────────────────────────
(function cleanupTrash() {
  const limit = 15 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  let cleaned = 0;
  Object.entries(trashMeta.data).forEach(([fp, dateStr]) => {
    if (now - new Date(dateStr).getTime() > limit) {
      try { fs.removeSync(path.join(TRASH_PATH, fp)); } catch (e) {}
      delete trashMeta.data[fp];
      cleaned++;
    }
  });
  if (cleaned > 0) { trashMeta.save(); console.log(`Trash cleanup: ${cleaned} items`); }
})();

// ─── Filesystem Scanner ─────────────────────────────────────────────────────
function scanDirectory(dirPath, basePath) {
  basePath = basePath || '';
  const items = [];
  let entries;
  try { entries = fs.readdirSync(dirPath, { withFileTypes: true }); } catch (e) { return items; }

  for (const entry of entries) {
    if (entry.name === '.trash' || entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    const relativePath = basePath ? basePath + '/' + entry.name : entry.name;

    if (entry.isDirectory()) {
      items.push.apply(items, scanDirectory(fullPath, relativePath));
    } else {
      try {
        const stats = fs.statSync(fullPath);
        items.push({
          path: relativePath,
          name: entry.name,
          size: stats.size,
          mimetype: mime.lookup(entry.name) || 'application/octet-stream',
          modified: stats.mtime.toISOString()
        });
      } catch (e) {}
    }
  }
  return items;
}

function cleanEmptyDirs(dirPath) {
  try {
    while (dirPath !== STORAGE_PATH && dirPath !== TRASH_PATH && dirPath.startsWith(DATA_DIR)) {
      if (fs.readdirSync(dirPath).length === 0) { fs.rmdirSync(dirPath); dirPath = path.dirname(dirPath); }
      else break;
    }
  } catch (e) {}
}

function sanitizePath(p) {
  return (p || '').split('..').join('');
}

// ─── Multer ─────────────────────────────────────────────────────────────────
const tempStorage = multer.diskStorage({
  destination: function(req, file, cb) { cb(null, TEMP_PATH); },
  filename: function(req, file, cb) {
    var safeName = file.originalname.replace(/[<>:"|?*]/g, '_');
    cb(null, uuidv4() + '_' + safeName);
  }
});
const upload = multer({ storage: tempStorage, limits: { fileSize: 500 * 1024 * 1024 } });

// ─── Middleware ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/previews', express.static(STORAGE_PATH, { maxAge: '1d' }));

// ─── Files API ──────────────────────────────────────────────────────────────
app.get('/api/files', function(req, res) {
  try {
    var showTrash = req.query.trash === 'true';
    var scanPath = showTrash ? TRASH_PATH : STORAGE_PATH;
    var files = scanDirectory(scanPath);
    if (showTrash) {
      files.forEach(function(f) { f.trashed_at = trashMeta.getDate(f.path) || f.modified; });
    }
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: 'Failed to scan files' });
  }
});

app.post('/api/upload', upload.single('file'), function(req, res) {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file' });
    var relPath = sanitizePath(req.body.relativePath || req.file.originalname);
    var finalDest = path.join(STORAGE_PATH, relPath);
    fs.ensureDirSync(path.dirname(finalDest));
    fs.moveSync(req.file.path, finalDest, { overwrite: true });
    res.json({ success: true, path: relPath });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.removeSync(req.file.path);
    res.status(500).json({ error: 'Upload failed' });
  }
});

// ─── File Content (text preview) ────────────────────────────────────────────
app.get('/api/file-content', function(req, res) {
  var fp = sanitizePath(req.query.path);
  if (!fp) return res.status(400).send('path required');
  var fullPath = path.join(STORAGE_PATH, fp);
  if (!fs.existsSync(fullPath)) return res.status(404).send('Not found');
  try {
    var content = fs.readFileSync(fullPath, 'utf-8');
    res.type('text/plain').send(content.substring(0, 100000));
  } catch (e) {
    res.status(500).send('Cannot read file');
  }
});

// ─── Trash API ──────────────────────────────────────────────────────────────
app.post('/api/files/trash', function(req, res) {
  var filePath = req.body.filePath;
  if (!filePath) return res.status(400).json({ error: 'filePath required' });
  var src = path.join(STORAGE_PATH, filePath);
  var dest = path.join(TRASH_PATH, filePath);
  try {
    if (!fs.existsSync(src)) return res.status(404).json({ error: 'Not found' });
    fs.ensureDirSync(path.dirname(dest));
    fs.moveSync(src, dest, { overwrite: true });
    trashMeta.set(filePath, new Date().toISOString());
    cleanEmptyDirs(path.dirname(src));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to trash' });
  }
});

app.post('/api/folders/trash', function(req, res) {
  var folderPath = req.body.folderPath;
  if (!folderPath) return res.status(400).json({ error: 'folderPath required' });
  var src = path.join(STORAGE_PATH, folderPath);
  var dest = path.join(TRASH_PATH, folderPath);
  try {
    if (!fs.existsSync(src)) return res.status(404).json({ error: 'Not found' });
    var files = scanDirectory(src, folderPath);
    fs.ensureDirSync(path.dirname(dest));
    fs.moveSync(src, dest, { overwrite: true });
    var now = new Date().toISOString();
    files.forEach(function(f) { trashMeta.set(f.path, now); });
    res.json({ success: true, count: files.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to trash folder' });
  }
});

app.post('/api/files/restore', function(req, res) {
  var filePath = req.body.filePath;
  if (!filePath) return res.status(400).json({ error: 'filePath required' });
  var src = path.join(TRASH_PATH, filePath);
  var dest = path.join(STORAGE_PATH, filePath);
  try {
    if (!fs.existsSync(src)) return res.status(404).json({ error: 'Not found in trash' });
    fs.ensureDirSync(path.dirname(dest));
    fs.moveSync(src, dest, { overwrite: true });
    trashMeta.remove(filePath);
    cleanEmptyDirs(path.dirname(src));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to restore' });
  }
});

app.post('/api/files/delete', function(req, res) {
  var filePath = req.body.filePath;
  if (!filePath) return res.status(400).json({ error: 'filePath required' });
  try {
    fs.removeSync(path.join(TRASH_PATH, filePath));
    trashMeta.remove(filePath);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete' });
  }
});

app.post('/api/trash/empty', function(req, res) {
  try {
    fs.emptyDirSync(TRASH_PATH);
    trashMeta.data = {};
    trashMeta.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to empty trash' });
  }
});

// ─── Share API ──────────────────────────────────────────────────────────────
app.post('/api/share', function(req, res) {
  var filePath = req.body.filePath;
  if (!filePath) return res.status(400).json({ error: 'filePath required' });
  var fullPath = path.join(STORAGE_PATH, filePath);
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Not found' });
  var token = uuidv4().substring(0, 8);
  db.data.shares.push({ token: token, filePath: filePath, created_at: new Date().toISOString() });
  db.save();
  res.json({ share_link: req.protocol + '://' + req.get('host') + '/s/' + token });
});

app.get('/s/:token', function(req, res) {
  var share = db.data.shares.find(function(s) { return s.token === req.params.token; });
  if (!share) return res.status(404).send('Invalid link');
  var fullPath = path.join(STORAGE_PATH, share.filePath);
  if (!fs.existsSync(fullPath)) return res.status(404).send('File gone');
  res.download(fullPath, path.basename(share.filePath));
});

// ─── Contacts API (detailed vCard, synced with CardDAV) ─────────────────────
function parseVcfFile(filePath) {
  try {
    var content = fs.readFileSync(filePath, 'utf-8');
    var fn = content.match(/FN[;:]([^\r\n]+)/);
    var uid = content.match(/UID[;:]([^\r\n]+)/);
    var id = uid ? uid[1].trim() : path.basename(filePath, '.vcf');
    var tel = content.match(/TEL[^:]*:([^\r\n]+)/);
    var email = content.match(/EMAIL[^:]*:([^\r\n]+)/);
    var bday = content.match(/BDAY[;:]([^\r\n]+)/);
    var org = content.match(/ORG[;:]([^\r\n]+)/);
    var titleM = content.match(/TITLE[;:]([^\r\n]+)/);
    var note = content.match(/NOTE[;:]([^\r\n]+)/);
    var adr = content.match(/ADR[^:]*:([^\r\n]+)/);
    return {
      id: id,
      name: fn ? fn[1].trim() : 'Unknown',
      phone: tel ? tel[1].trim() : '',
      email: email ? email[1].trim() : '',
      birthday: bday ? bday[1].trim() : '',
      organization: org ? org[1].trim().split(';').filter(Boolean).join(' ') : '',
      title: titleM ? titleM[1].trim() : '',
      address: adr ? adr[1].trim().split(';').filter(Boolean).join(', ') : '',
      note: note ? note[1].trim() : ''
    };
  } catch(e) { return null; }
}

function scanContacts() {
  try {
    return fs.readdirSync(CONTACTS_DIR)
      .filter(function(f) { return f.endsWith('.vcf'); })
      .map(function(f) { return parseVcfFile(path.join(CONTACTS_DIR, f)); })
      .filter(function(c) { return c !== null; })
      .sort(function(a, b) { return a.name.localeCompare(b.name); });
  } catch(e) { return []; }
}

function writeVcf(id, d) {
  var lines = ['BEGIN:VCARD', 'VERSION:3.0', 'UID:' + id, 'FN:' + (d.name || '')];
  if (d.phone) lines.push('TEL;TYPE=CELL:' + d.phone);
  if (d.email) lines.push('EMAIL;TYPE=HOME:' + d.email);
  if (d.birthday) lines.push('BDAY:' + d.birthday);
  if (d.organization) lines.push('ORG:' + d.organization);
  if (d.title) lines.push('TITLE:' + d.title);
  if (d.address) lines.push('ADR;TYPE=HOME:;;' + d.address + ';;;;');
  if (d.note) lines.push('NOTE:' + d.note);
  lines.push('END:VCARD');
  fs.writeFileSync(path.join(CONTACTS_DIR, id + '.vcf'), lines.join('\r\n') + '\r\n');
}

app.get('/api/contacts', function(req, res) { res.json(scanContacts()); });

app.post('/api/contacts', function(req, res) {
  if (!req.body.name) return res.status(400).json({ error: 'Name required' });
  var id = uuidv4();
  writeVcf(id, req.body);
  res.json({ id: id, name: req.body.name });
});

app.put('/api/contacts/:id', function(req, res) {
  var fp = path.join(CONTACTS_DIR, req.params.id + '.vcf');
  if (!fs.existsSync(fp)) return res.status(404).json({ error: 'Not found' });
  writeVcf(req.params.id, req.body);
  res.json({ success: true });
});

app.delete('/api/contacts/:id', function(req, res) {
  var fp = path.join(CONTACTS_DIR, req.params.id + '.vcf');
  if (!fs.existsSync(fp)) return res.status(404).json({ error: 'Not found' });
  fs.removeSync(fp);
  res.json({ success: true });
});

app.post('/api/contacts/bulk', function(req, res) {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Array expected' });
  var count = 0;
  req.body.forEach(function(c) {
    if (c.name && c.name.trim()) {
      writeVcf(uuidv4(), { name: c.name.trim(), phone: c.phone || c.info || '', email: c.email || '', birthday: c.birthday || '', organization: c.organization || '', title: c.title || '', address: c.address || '', note: c.note || '' });
      count++;
    }
  });
  res.json({ count: count });
});

// ─── Calendar API (reads from .calendars/*.ics, synced with CalDAV) ─────────
function parseIcsFile(filePath) {
  try {
    var content = fs.readFileSync(filePath, 'utf-8');
    var summary = content.match(/SUMMARY:([^\r\n]+)/);
    var dtstart = content.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
    var desc = content.match(/DESCRIPTION:([^\r\n]+)/);
    var uid = content.match(/UID[;:]([^\r\n]+)/);
    if (!summary || !dtstart) return null;
    var id = uid ? uid[1].trim() : path.basename(filePath, '.ics');
    return {
      id: id,
      title: summary[1].trim(),
      date: dtstart[1] + '-' + dtstart[2] + '-' + dtstart[3],
      time: dtstart[4] && dtstart[5] ? dtstart[4] + ':' + dtstart[5] : '',
      description: desc ? desc[1].trim() : ''
    };
  } catch(e) { return null; }
}

function scanEvents() {
  try {
    return fs.readdirSync(CALENDARS_DIR)
      .filter(function(f) { return f.endsWith('.ics'); })
      .map(function(f) { return parseIcsFile(path.join(CALENDARS_DIR, f)); })
      .filter(function(e) { return e !== null; });
  } catch(e) { return []; }
}

function writeIcs(id, title, date, time, description) {
  var dtstart = date.replace(/-/g, '');
  if (time) dtstart += 'T' + time.replace(/:/g, '') + '00';
  var ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//StorageBerry//EN\r\nBEGIN:VEVENT\r\nUID:' + id + '\r\nDTSTART:' + dtstart + '\r\nSUMMARY:' + title + '\r\n' + (description ? 'DESCRIPTION:' + description + '\r\n' : '') + 'END:VEVENT\r\nEND:VCALENDAR\r\n';
  fs.writeFileSync(path.join(CALENDARS_DIR, id + '.ics'), ics);
}

app.get('/api/events', function(req, res) { res.json(scanEvents()); });

app.post('/api/events', function(req, res) {
  var b = req.body;
  if (!b.title || !b.date) return res.status(400).json({ error: 'title and date required' });
  var id = uuidv4();
  writeIcs(id, b.title.trim(), b.date, b.time || '', (b.description || '').trim());
  res.json({ id: id, title: b.title.trim(), date: b.date, time: b.time || '', description: (b.description || '').trim() });
});

app.delete('/api/events/:id', function(req, res) {
  var fp = path.join(CALENDARS_DIR, req.params.id + '.ics');
  try { fs.removeSync(fp); } catch(e) {}
  res.json({ success: true });
});

app.post('/api/events/bulk', function(req, res) {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Array expected' });
  var count = 0;
  req.body.forEach(function(e) {
    if (e.title && e.date) {
      writeIcs(uuidv4(), e.title.trim(), e.date, e.time || '', (e.description || '').trim());
      count++;
    }
  });
  res.json({ count: count });
});

// ─── Holidays API (proxy to Nager.Date, cached) ────────────────────────────
var holidayCache = {};

app.get('/api/holidays', function(req, res) {
  var country = req.query.country || 'TR';
  var year = req.query.year || new Date().getFullYear();
  var cacheKey = country + '-' + year;
  if (holidayCache[cacheKey]) return res.json(holidayCache[cacheKey]);
  var https = require('https');
  var url = 'https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + country;
  https.get(url, function(apiRes) {
    var data = '';
    apiRes.on('data', function(c) { data += c; });
    apiRes.on('end', function() {
      try {
        var holidays = JSON.parse(data).map(function(h) {
          return { date: h.date, name: h.localName || h.name, type: 'holiday' };
        });
        holidayCache[cacheKey] = holidays;
        res.json(holidays);
      } catch(e) { res.json([]); }
    });
  }).on('error', function() { res.json([]); });
});

app.get('/api/holidays/countries', function(req, res) {
  var https = require('https');
  https.get('https://date.nager.at/api/v3/AvailableCountries', function(apiRes) {
    var data = '';
    apiRes.on('data', function(c) { data += c; });
    apiRes.on('end', function() {
      try { res.json(JSON.parse(data)); } catch(e) { res.json([]); }
    });
  }).on('error', function() { res.json([]); });
});

// ─── Birthdays from contacts ────────────────────────────────────────────────
app.get('/api/birthdays', function(req, res) {
  var all = scanContacts();
  var birthdays = [];
  all.forEach(function(c) {
    if (c.birthday) {
      var bday = c.birthday.replace(/(\d{4})-?(\d{2})-?(\d{2})/, '$2-$3');
      birthdays.push({ name: c.name, monthDay: bday, fullDate: c.birthday });
    }
  });
  res.json(birthdays);
});

// ─── Todo List ───────────────────────────────────────────────────────────────
app.get('/api/todos', function(req, res) {
  res.json(db.data.todos || []);
});

app.post('/api/todos', function(req, res) {
  var todo = { id: require('uuid').v4(), text: req.body.text || '', period: req.body.period || 'morning', done: false, created_at: new Date().toISOString() };
  if (!db.data.todos) db.data.todos = [];
  db.data.todos.push(todo);
  db.save();
  res.json(todo);
});

app.put('/api/todos/:id', function(req, res) {
  if (!db.data.todos) return res.json({});
  var t = db.data.todos.find(function(x) { return x.id === req.params.id; });
  if (t) { Object.assign(t, req.body); db.save(); }
  res.json(t || {});
});

app.delete('/api/todos/:id', function(req, res) {
  if (!db.data.todos) return res.json({success:true});
  db.data.todos = db.data.todos.filter(function(x) { return x.id !== req.params.id; });
  db.save();
  res.json({ success: true });
});

// ─── Class Schedule ──────────────────────────────────────────────────────────
app.get('/api/schedule', function(req, res) {
  res.json(db.data.schedule || {});
});

app.put('/api/schedule', function(req, res) {
  db.data.schedule = req.body;
  db.save();
  res.json({ success: true });
});

// ─── App Settings (language etc.) ────────────────────────────────────────────
app.get('/api/app-settings', function(req, res) {
  res.json(db.data.appSettings || { language: 'tr' });
});

app.put('/api/app-settings', function(req, res) {
  db.data.appSettings = Object.assign(db.data.appSettings || {}, req.body);
  db.save();
  res.json({ success: true });
});

// ─── Storage Info ────────────────────────────────────────────────────────────
app.get('/api/storage-info', function(req, res) {
  var storageDir = path.join(__dirname, 'data', 'storage');
  var totalSize = 0;
  var fileCount = 0;
  function walk(dir) {
    try {
      fs.readdirSync(dir).forEach(function(f) {
        var fp = path.join(dir, f);
        var stat = fs.statSync(fp);
        if (stat.isDirectory()) walk(fp);
        else { totalSize += stat.size; fileCount++; }
      });
    } catch(e) {}
  }
  walk(storageDir);
  var contactsDir = path.join(storageDir, '.contacts');
  var calendarsDir = path.join(storageDir, '.calendars');
  var contactCount = 0, eventCount = 0;
  try { contactCount = fs.readdirSync(contactsDir).filter(function(f){return f.endsWith('.vcf')}).length; } catch(e) {}
  try { eventCount = fs.readdirSync(calendarsDir).filter(function(f){return f.endsWith('.ics')}).length; } catch(e) {}
  // Get disk free space (rough estimate from os)
  var os = require('os');
  var free = os.freemem();
  try { free = require('child_process').execSync('wmic logicaldisk get freespace,size /format:csv', {encoding:'utf-8'}); var lines = free.trim().split('\n').filter(function(l){return l.includes(',')}); if(lines.length>1){var parts=lines[1].split(',');free=parseInt(parts[1])||os.freemem();} else free=os.freemem(); } catch(e) { free = os.freemem(); }
  res.json({ used: totalSize, free: typeof free === 'number' ? free : os.freemem(), totalFiles: fileCount, totalContacts: contactCount, totalEvents: eventCount });
});

// ─── Calendar Settings ──────────────────────────────────────────────────────
app.get('/api/calendar-settings', function(req, res) {
  res.json(db.data.calendarSettings || { country: 'TR' });
});

app.put('/api/calendar-settings', function(req, res) {
  db.data.calendarSettings = Object.assign(db.data.calendarSettings || {}, req.body);
  db.save();
  res.json({ success: true });
});

// ─── DAV Credentials API ────────────────────────────────────────────────────
app.get('/api/dav-credentials', function(req, res) {
  res.json(db.data.dav_credentials);
});

app.put('/api/dav-credentials', function(req, res) {
  var u = req.body.username;
  var p = req.body.password;
  if (!u || !p) return res.status(400).json({ error: 'username and password required' });
  db.data.dav_credentials = { username: u.trim(), password: p.trim() };
  db.save();
  // Update the running WebDAV auth
  davAuth.username = u.trim();
  davAuth.password = p.trim();
  res.json({ success: true });
});

// ─── Static Frontend ────────────────────────────────────────────────────────
if (fs.existsSync(FRONTEND_PATH)) {
  app.use(express.static(FRONTEND_PATH, { maxAge: '1h' }));
  app.get('*', function(req, res) {
    if (req.path.startsWith('/api') || req.path.startsWith('/s/') || req.path.startsWith('/previews')) {
      return res.status(404).send('Not found');
    }
    res.sendFile(path.join(FRONTEND_PATH, 'index.html'));
  });
}

// ─── CalDAV/CardDAV directories ─────────────────────────────────────────────
var CONTACTS_DIR = path.join(STORAGE_PATH, '.contacts');
var CALENDARS_DIR = path.join(STORAGE_PATH, '.calendars');
fs.ensureDirSync(CONTACTS_DIR);
fs.ensureDirSync(CALENDARS_DIR);

// Sync existing contacts from db to .vcf files
db.data.contacts.forEach(function(c) {
  var vcfPath = path.join(CONTACTS_DIR, c.id + '.vcf');
  if (!fs.existsSync(vcfPath)) {
    var isEmail = c.info && c.info.includes('@');
    var vcf = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:' + c.name + '\r\n' + (isEmail ? 'EMAIL:' : 'TEL:') + c.info + '\r\nUID:' + c.id + '\r\nEND:VCARD\r\n';
    fs.writeFileSync(vcfPath, vcf);
  }
});

// Sync existing events from db to .ics files
db.data.events.forEach(function(e) {
  var icsPath = path.join(CALENDARS_DIR, e.id + '.ics');
  if (!fs.existsSync(icsPath)) {
    var dtstart = (e.date || '').replace(/-/g, '');
    if (e.time) dtstart += 'T' + e.time.replace(/:/g, '') + '00';
    var ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//StorageBerry//EN\r\nBEGIN:VEVENT\r\nUID:' + e.id + '\r\nDTSTART:' + dtstart + '\r\nSUMMARY:' + e.title + '\r\n' + (e.description ? 'DESCRIPTION:' + e.description + '\r\n' : '') + 'END:VEVENT\r\nEND:VCALENDAR\r\n';
    fs.writeFileSync(icsPath, ics);
  }
});

// ─── DAV Server (WebDAV + CalDAV + CardDAV) ─────────────────────────────────
var davAuth = { username: db.data.dav_credentials.username, password: db.data.dav_credentials.password };
var davHTTP = require('http');

function checkAuth(req, res) {
  var authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="StorageBerry"');
    res.writeHead(401);
    res.end('Authentication required');
    return false;
  }
  var decoded = Buffer.from(authHeader.split(' ')[1], 'base64').toString();
  var idx = decoded.indexOf(':');
  var u = decoded.substring(0, idx);
  var p = decoded.substring(idx + 1);
  if (u !== davAuth.username || p !== davAuth.password) {
    res.setHeader('WWW-Authenticate', 'Basic realm="StorageBerry"');
    res.writeHead(401);
    res.end('Invalid credentials');
    return false;
  }
  return true;
}

function xmlMultistatus(inner) {
  return '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:CR="urn:ietf:params:xml:ns:carddav" xmlns:CS="http://calendarserver.org/ns/">' + inner + '</D:multistatus>';
}

function xmlResponse(href, statusProps) {
  var r = '<D:response><D:href>' + href + '</D:href>';
  statusProps.forEach(function(sp) {
    r += '<D:propstat><D:prop>' + sp.props + '</D:prop><D:status>HTTP/1.1 ' + sp.status + '</D:status></D:propstat>';
  });
  return r + '</D:response>';
}

var davWebDAV = new webdav.WebDAVServer();
davWebDAV.setFileSystem('/', new webdav.PhysicalFileSystem(STORAGE_PATH), function(success) {
  if (!success) return;

  var httpServer = davHTTP.createServer(function(req, res) {
    if (!checkAuth(req, res)) return;

    var method = req.method.toUpperCase();
    var url = req.url.split('?')[0];

    // .well-known discovery
    if (url === '/.well-known/caldav') { res.writeHead(301, { 'Location': '/caldav/' }); res.end(); return; }
    if (url === '/.well-known/carddav') { res.writeHead(301, { 'Location': '/carddav/' }); res.end(); return; }

    // OPTIONS - advertise DAV capabilities
    if (method === 'OPTIONS') {
      res.setHeader('DAV', '1, 3, access-control, calendar-access, addressbook');
      res.setHeader('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, REPORT, MKCALENDAR');
      res.writeHead(200);
      res.end();
      return;
    }

    // ─── CalDAV ─────────────────────────────────────────────────────
    if (url === '/' && method === 'PROPFIND') {
      var body = xmlMultistatus(
        xmlResponse('/', [{ status: '200 OK', props: '<D:current-user-principal><D:href>/principal/</D:href></D:current-user-principal><D:resourcetype><D:collection/></D:resourcetype>' }])
      );
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(body);
      return;
    }

    if (url === '/principal/' && method === 'PROPFIND') {
      var body = xmlMultistatus(
        xmlResponse('/principal/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/><D:principal/></D:resourcetype><C:calendar-home-set><D:href>/caldav/</D:href></C:calendar-home-set><CR:addressbook-home-set><D:href>/carddav/</D:href></CR:addressbook-home-set>' }])
      );
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(body);
      return;
    }

    if (url === '/caldav/' && method === 'PROPFIND') {
      var body = xmlMultistatus(
        xmlResponse('/caldav/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/></D:resourcetype>' }]) +
        xmlResponse('/caldav/default/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>StorageBerry Calendar</D:displayname><CS:getctag>' + Date.now() + '</CS:getctag>' }])
      );
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(body);
      return;
    }

    if (url === '/caldav/default/' && method === 'PROPFIND') {
      var inner = xmlResponse('/caldav/default/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>StorageBerry Calendar</D:displayname><CS:getctag>' + Date.now() + '</CS:getctag><C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set>' }]);
      try {
        var icsFiles = fs.readdirSync(CALENDARS_DIR).filter(function(f) { return f.endsWith('.ics'); });
        icsFiles.forEach(function(f) {
          inner += xmlResponse('/caldav/default/' + f, [{ status: '200 OK', props: '<D:resourcetype/><D:getcontenttype>text/calendar; charset=utf-8</D:getcontenttype><D:getetag>"' + f + '"</D:getetag>' }]);
        });
      } catch(e) {}
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(xmlMultistatus(inner));
      return;
    }

    // ─── CardDAV ────────────────────────────────────────────────────
    if (url === '/carddav/' && method === 'PROPFIND') {
      var body = xmlMultistatus(
        xmlResponse('/carddav/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/></D:resourcetype>' }]) +
        xmlResponse('/carddav/default/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/><CR:addressbook/></D:resourcetype><D:displayname>StorageBerry Contacts</D:displayname><CS:getctag>' + Date.now() + '</CS:getctag>' }])
      );
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(body);
      return;
    }

    if (url === '/carddav/default/' && method === 'PROPFIND') {
      var inner = xmlResponse('/carddav/default/', [{ status: '200 OK', props: '<D:resourcetype><D:collection/><CR:addressbook/></D:resourcetype><D:displayname>StorageBerry Contacts</D:displayname><CS:getctag>' + Date.now() + '</CS:getctag>' }]);
      try {
        var vcfFiles = fs.readdirSync(CONTACTS_DIR).filter(function(f) { return f.endsWith('.vcf'); });
        vcfFiles.forEach(function(f) {
          inner += xmlResponse('/carddav/default/' + f, [{ status: '200 OK', props: '<D:resourcetype/><D:getcontenttype>text/vcard; charset=utf-8</D:getcontenttype><D:getetag>"' + f + '"</D:getetag>' }]);
        });
      } catch(e) {}
      res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
      res.end(xmlMultistatus(inner));
      return;
    }

    // ─── GET/PUT/DELETE for individual .ics / .vcf files ────────────
    if (url.startsWith('/caldav/default/') && url.endsWith('.ics')) {
      var filename = url.substring('/caldav/default/'.length);
      var filePath = path.join(CALENDARS_DIR, filename);
      if (method === 'GET') {
        if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return; }
        var data = fs.readFileSync(filePath, 'utf-8');
        res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'ETag': '"' + filename + '"' });
        res.end(data);
        return;
      }
      if (method === 'PUT') {
        var body = '';
        req.on('data', function(c) { body += c; });
        req.on('end', function() { fs.writeFileSync(filePath, body); res.writeHead(201, { 'ETag': '"' + filename + '"' }); res.end(); });
        return;
      }
      if (method === 'DELETE') {
        try { fs.removeSync(filePath); } catch(e) {}
        res.writeHead(204); res.end();
        return;
      }
    }

    if (url.startsWith('/carddav/default/') && url.endsWith('.vcf')) {
      var filename = url.substring('/carddav/default/'.length);
      var filePath = path.join(CONTACTS_DIR, filename);
      if (method === 'GET') {
        if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return; }
        var data = fs.readFileSync(filePath, 'utf-8');
        res.writeHead(200, { 'Content-Type': 'text/vcard; charset=utf-8', 'ETag': '"' + filename + '"' });
        res.end(data);
        return;
      }
      if (method === 'PUT') {
        var body = '';
        req.on('data', function(c) { body += c; });
        req.on('end', function() { fs.writeFileSync(filePath, body); res.writeHead(201, { 'ETag': '"' + filename + '"' }); res.end(); });
        return;
      }
      if (method === 'DELETE') {
        try { fs.removeSync(filePath); } catch(e) {}
        res.writeHead(204); res.end();
        return;
      }
    }

    // REPORT (minimal - return all items in collection)
    if (method === 'REPORT') {
      if (url.startsWith('/caldav/')) {
        var inner = '';
        try {
          fs.readdirSync(CALENDARS_DIR).filter(function(f) { return f.endsWith('.ics'); }).forEach(function(f) {
            var data = fs.readFileSync(path.join(CALENDARS_DIR, f), 'utf-8');
            inner += xmlResponse('/caldav/default/' + f, [{ status: '200 OK', props: '<D:getetag>"' + f + '"</D:getetag><C:calendar-data>' + data.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</C:calendar-data>' }]);
          });
        } catch(e) {}
        res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
        res.end(xmlMultistatus(inner));
        return;
      }
      if (url.startsWith('/carddav/')) {
        var inner = '';
        try {
          fs.readdirSync(CONTACTS_DIR).filter(function(f) { return f.endsWith('.vcf'); }).forEach(function(f) {
            var data = fs.readFileSync(path.join(CONTACTS_DIR, f), 'utf-8');
            inner += xmlResponse('/carddav/default/' + f, [{ status: '200 OK', props: '<D:getetag>"' + f + '"</D:getetag><CR:address-data>' + data.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</CR:address-data>' }]);
          });
        } catch(e) {}
        res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
        res.end(xmlMultistatus(inner));
        return;
      }
    }

    // Fallback: pass to standard WebDAV server for file storage
    davWebDAV.executeRequest(req, res);
  });

  httpServer.listen(DAV_PORT, function() {
    console.log('DAV server (WebDAV + CalDAV + CardDAV) on port ' + DAV_PORT);
  });
});

// ─── Shutdown ───────────────────────────────────────────────────────────────
process.on('SIGINT', function() {
  console.log('\nShutting down...');
  db.save();
  trashMeta.save();
  process.exit(0);
});

app.listen(PORT, function() {
  console.log('StorageBerry v3.0');
  console.log('  App:      http://192.168.1.104:' + PORT);
  console.log('  WebDAV:   http://192.168.1.104:' + DAV_PORT);
  console.log('  CalDAV:   http://192.168.1.104:' + DAV_PORT + '/caldav/');
  console.log('  CardDAV:  http://192.168.1.104:' + DAV_PORT + '/carddav/');
});

