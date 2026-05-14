const express = require('express');

module.exports = function(app, dbData, saveDB, getUserData, getUserDir, fs, path) {

  // ─── Well-Known (before everything) ────────────────────────────────────────
  app.use('/.well-known/caldav', (req, res) => { res.redirect(301, '/cdav/'); });
  app.use('/.well-known/carddav', (req, res) => { res.redirect(301, '/cdav/'); });

  // ─── Helpers ───────────────────────────────────────────────────────────────
  const getFiles = (u, type) => {
    const ext = type === 'cal' ? '.ics' : '.vcf';
    const dir = path.join(getUserDir(u), type === 'cal' ? '.calendars' : '.contacts');
    fs.ensureDirSync(dir);
    return fs.readdirSync(dir).filter(f => f.endsWith(ext)).map(f => {
      const fp = path.join(dir, f);
      const st = fs.statSync(fp);
      return { name: f, etag: `"${Math.floor(st.mtimeMs)}-${st.size}"`, size: st.size,
        content: () => fs.readFileSync(fp, 'utf-8') };
    });
  };
  const getCTag = (u, type) => {
    const dir = path.join(getUserDir(u), type === 'cal' ? '.calendars' : '.contacts');
    fs.ensureDirSync(dir);
    try { let m=0; fs.readdirSync(dir).forEach(f=>{try{const s=fs.statSync(path.join(dir,f));if(s.mtimeMs>m)m=s.mtimeMs}catch(e){}}); return `"ct-${Math.floor(m||fs.statSync(dir).mtimeMs)}"`; }
    catch(e) { return `"ct-${Date.now()}"`; }
  };
  const getHolidayEvents = (u) => {
    const user = dbData.users.find(x => x.username === u);
    const country = user?.calendarSettings?.country || 'TR';
    const cachePath = path.join(process.cwd(), 'server', 'data', 'global_cache.json');
    let cache = { holidays: {} };
    try { cache = fs.readJsonSync(cachePath); } catch(e) {}
    const events = [];
    Object.keys(cache.holidays).forEach(key => {
      if (key.startsWith(country + '_')) {
        cache.holidays[key].forEach(h => {
          const d = h.date.replace(/-/g,'');
          const name = (h.name||'Holiday').replace(/[:\n\r]/g, ' ');
          const id = `h-${country}-${h.date}.ics`;
          events.push({
            name: id, etag: `"h-${h.date}"`, size: 200,
            content: () => `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//StorageBerry//EN\nBEGIN:VEVENT\nUID:${id}\nSUMMARY:${name}\nDTSTART;VALUE=DATE:${d}\nDTEND;VALUE=DATE:${d}\nTRANSP:TRANSPARENT\nX-APPLE-CALENDAR-COLOR:#e74c3c\nCOLOR:#e74c3c\nEND:VEVENT\nEND:VCALENDAR`
          });
        });
      }
    });
    return events;
  };

  const xmlHead = '<?xml version="1.0" encoding="utf-8"?>\n';

  // ─── Auth ──────────────────────────────────────────────────────────────────
  const doAuth = (req, res) => {
    if (req.isBlocked && req.isBlocked()) { res.status(429).send('Too many failed attempts'); return null; }
    const b64 = (req.headers.authorization || '').split(' ')[1] || '';
    if (!b64) { 
      if (!req.headers['x-no-browser-auth']) { res.set('WWW-Authenticate','Basic realm="StorageBerry"'); }
      res.status(401).send('Auth required'); return null; 
    }
    const [login,pw] = Buffer.from(b64,'base64').toString().split(':');
    const user = dbData.users.find(u => u.username===login && u.password===pw);
    if (!user) {
      if(req.recordFailedLogin) req.recordFailedLogin();
      if (!req.headers['x-no-browser-auth']) { res.set('WWW-Authenticate','Basic realm="StorageBerry"'); }
      res.status(401).send('Bad credentials');
      return null;
    }
    if(req.recordSuccessfulLogin) req.recordSuccessfulLogin();
    return user;
  };

  // ─── Read body ─────────────────────────────────────────────────────────────
  const readBody = (req) => new Promise(resolve => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) return resolve('');
    if (req.rawBody !== undefined) return resolve(req.rawBody);
    if (!req.headers['content-length'] && !req.headers['transfer-encoding']) return resolve('');
    let d=''; req.setEncoding('utf8');
    const timer = setTimeout(() => { if (req.rawBody === undefined) resolve(''); }, 2000);
    req.on('data', c => d+=c);
    req.on('end', () => { clearTimeout(timer); req.rawBody=d; resolve(d); });
  });

  // ─── Test endpoint (browser-accessible) ────────────────────────────────────
  app.get('/cdav/.test', (req, res) => {
    const user = doAuth(req, res); if (!user) return;
    res.json({ ok:true, user:user.username, calFiles:getFiles(user.username,'cal').length, cardFiles:getFiles(user.username,'card').length });
  });

  // ─── Main handler using app.use to catch ALL methods ──────────────────────
  app.use('/cdav', async (req, res, next) => {
    const method = req.method.toUpperCase();

    // Skip non-DAV methods that aren't ours
    if (!['PROPFIND','REPORT','OPTIONS','GET','PUT','DELETE','PROPPATCH','HEAD'].includes(method)) return next();

    // Set DAV headers on everything
    res.set('DAV', '1, 2, 3, calendar-access, addressbook');
    res.set('Allow', 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT');

    if (method === 'OPTIONS') return res.status(200).end();

    const user = doAuth(req, res);
    if (!user) return;
    const u = user.username;

    // Normalize path: /cdav/foo/bar/ -> foo/bar
    let p = req.path.replace(/^\/+/, '').replace(/\/+$/, '');
    const body = await readBody(req);

    console.log(`[CDAV] ${method} /${p || '(root)'} depth=${req.headers.depth||'-'} user=${u}`);

    // ════════════════════════════════════════════════════════════════════════
    //  PROPFIND
    // ════════════════════════════════════════════════════════════════════════
    if (method === 'PROPFIND') {
      let x = '';

      // ROOT
      if (p === '') {
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:card="urn:ietf:params:xml:ns:carddav">
<d:response><d:href>/cdav/</d:href><d:propstat><d:prop>
  <d:current-user-principal><d:href>/cdav/p/${u}/</d:href></d:current-user-principal>
  <d:resourcetype><d:collection/><d:principal/></d:resourcetype>
  <d:displayname>${u}</d:displayname>
  <cal:calendar-home-set><d:href>/cdav/cal/${u}/</d:href></cal:calendar-home-set>
  <card:addressbook-home-set><d:href>/cdav/card/${u}/</d:href></card:addressbook-home-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`;
      }
      // PRINCIPAL
      else if (p === `p/${u}`) {
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:card="urn:ietf:params:xml:ns:carddav">
<d:response><d:href>/cdav/p/${u}/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><d:principal/></d:resourcetype>
  <d:displayname>${u}</d:displayname>
  <d:current-user-principal><d:href>/cdav/p/${u}/</d:href></d:current-user-principal>
  <cal:calendar-home-set><d:href>/cdav/cal/${u}/</d:href></cal:calendar-home-set>
  <card:addressbook-home-set><d:href>/cdav/card/${u}/</d:href></card:addressbook-home-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`;
      }
      // CALENDAR HOME
      else if (p === `cal/${u}`) {
        const depth = req.headers.depth || '0';
        const ct = getCTag(u,'cal');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">
<d:response><d:href>/cdav/cal/${u}/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/></d:resourcetype>
  <d:current-user-principal><d:href>/cdav/p/${u}/</d:href></d:current-user-principal>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
${depth!=='0'?`
<d:response><d:href>/cdav/cal/${u}/default/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>
  <d:displayname>StorageBerry Calendar</d:displayname>
  <cal:supported-calendar-component-set><cal:comp name="VEVENT"/></cal:supported-calendar-component-set>
  <cs:getctag>${ct}</cs:getctag>
  <d:current-user-privilege-set><d:privilege><d:all/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
<d:response><d:href>/cdav/cal/${u}/holidays/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>
  <d:displayname>Public Holidays</d:displayname>
  <cal:supported-calendar-component-set><cal:comp name="VEVENT"/></cal:supported-calendar-component-set>
  <cs:getctag>"h-ct-1"</cs:getctag>
  <apple:calendar-color xmlns:apple="http://apple.com/ns/ical/">#e74c3c</apple:calendar-color>
  <d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
`:''}
</d:multistatus>`;
      }
      // ADDRESSBOOK HOME
      else if (p === `card/${u}`) {
        const depth = req.headers.depth || '0';
        const ct = getCTag(u,'card');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:cs="http://calendarserver.org/ns/">
<d:response><d:href>/cdav/card/${u}/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/></d:resourcetype>
  <d:current-user-principal><d:href>/cdav/p/${u}/</d:href></d:current-user-principal>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
${depth!=='0'?`<d:response><d:href>/cdav/card/${u}/default/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><card:addressbook/></d:resourcetype>
  <d:displayname>StorageBerry Contacts</d:displayname>
  <cs:getctag>${ct}</cs:getctag>
  <d:current-user-privilege-set><d:privilege><d:all/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`:''}
</d:multistatus>`;
      }
      // CALENDAR COLLECTION
      else if (p === `cal/${u}/default`) {
        const depth = req.headers.depth || '0';
        const files = getFiles(u,'cal');
        const ct = getCTag(u,'cal');
        const color = '#ff3366'; // Default storageberry red
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:apple="http://apple.com/ns/ical/">
<d:response><d:href>/cdav/cal/${u}/default/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>
  <d:displayname>StorageBerry Calendar</d:displayname>
  <cs:getctag>${ct}</cs:getctag>
  <apple:calendar-color>${color}</apple:calendar-color>
  <cal:calendar-color>${color}</cal:calendar-color>
  <d:current-user-privilege-set><d:privilege><d:all/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
${depth!=='0'?files.map(f=>`<d:response><d:href>/cdav/cal/${u}/default/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag><d:getcontenttype>text/calendar; charset=utf-8</d:getcontenttype>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n'):''}
</d:multistatus>`;
      }
      // HOLIDAY COLLECTION PROPFIND
      else if (p === `cal/${u}/holidays`) {
        const depth = req.headers.depth || '0';
        const files = getHolidayEvents(u);
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">
<d:response><d:href>/cdav/cal/${u}/holidays/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><cal:calendar/></d:resourcetype>
  <d:displayname>Public Holidays</d:displayname>
  <cs:getctag>"h-ct-1"</cs:getctag>
  <d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
${depth!=='0'?files.map(f=>`<d:response><d:href>/cdav/cal/${u}/holidays/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag><d:getcontenttype>text/calendar; charset=utf-8</d:getcontenttype>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n'):''}
</d:multistatus>`;
      }
      // ADDRESSBOOK COLLECTION
      else if (p === `card/${u}/default`) {
        const depth = req.headers.depth || '0';
        const files = getFiles(u,'card');
        const ct = getCTag(u,'card');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:cs="http://calendarserver.org/ns/">
<d:response><d:href>/cdav/card/${u}/default/</d:href><d:propstat><d:prop>
  <d:resourcetype><d:collection/><card:addressbook/></d:resourcetype>
  <d:displayname>StorageBerry Contacts</d:displayname>
  <cs:getctag>${ct}</cs:getctag>
  <d:current-user-privilege-set><d:privilege><d:all/></d:privilege></d:current-user-privilege-set>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
${depth!=='0'?files.map(f=>`<d:response><d:href>/cdav/card/${u}/default/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag><d:getcontenttype>text/vcard; charset=utf-8</d:getcontenttype>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n'):''}
</d:multistatus>`;
      }
      // SINGLE FILE PROPFIND
      else if (p.startsWith(`cal/${u}/default/`) || p.startsWith(`card/${u}/default/`)) {
        const isCal = p.startsWith(`cal/`);
        const name = p.split('/').pop();
        const files = getFiles(u, isCal?'cal':'card');
        const f = files.find(z=>z.name===name);
        if (!f) return res.status(404).send('Not Found');
        x = `<d:multistatus xmlns:d="DAV:">
<d:response><d:href>/cdav/${p}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag>
  <d:getcontenttype>${isCal?'text/calendar':'text/vcard'}; charset=utf-8</d:getcontenttype>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`;
      }
      else { return res.status(404).send('Not Found'); }

      res.set('Content-Type','application/xml; charset=utf-8');
      return res.status(207).send(xmlHead + x);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  REPORT
    // ════════════════════════════════════════════════════════════════════════
    if (method === 'REPORT') {
      let x = '';
      if (p === `cal/${u}/default`) {
        const files = getFiles(u,'cal');
        const nd = body.includes('calendar-data');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
${files.map(f=>`<d:response><d:href>/cdav/cal/${u}/default/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag>${nd?`\n  <cal:calendar-data>${f.content()}</cal:calendar-data>`:''}
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n')}
</d:multistatus>`;
      } else if (p === `cal/${u}/holidays`) {
        const files = getHolidayEvents(u);
        const nd = body.includes('calendar-data');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
${files.map(f=>`<d:response><d:href>/cdav/cal/${u}/holidays/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag>${nd?`\n  <cal:calendar-data>${f.content()}</cal:calendar-data>`:''}
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n')}
</d:multistatus>`;
      } else if (p === `card/${u}/default`) {
        const files = getFiles(u,'card');
        const nd = body.includes('address-data');
        x = `<d:multistatus xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav">
${files.map(f=>`<d:response><d:href>/cdav/card/${u}/default/${f.name}</d:href><d:propstat><d:prop>
  <d:getetag>${f.etag}</d:getetag>${nd?`\n  <card:address-data>${f.content()}</card:address-data>`:''}
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('\n')}
</d:multistatus>`;
      } else { return res.status(404).send('Not found'); }
      res.set('Content-Type','application/xml; charset=utf-8');
      return res.status(207).send(xmlHead + x);
    }

    // ════════════════════════════════════════════════════════════════════════
    //  GET
    // ════════════════════════════════════════════════════════════════════════
    if (method === 'GET' || method === 'HEAD') {
      // Root / collection: return status page
      if (p === '' || p === `p/${u}` || p === `cal/${u}` || p === `card/${u}` || p === `cal/${u}/default` || p === `card/${u}/default`) {
        return res.send(`StorageBerry CalDAV/CardDAV OK - User: ${u} - Use PROPFIND to interact`);
      }
      if (p === '.test') {
        return res.json({ ok:true, user:u, calFiles:getFiles(u,'cal').length, cardFiles:getFiles(u,'card').length });
      }
      if (p.startsWith(`cal/${u}/default/`)) {
        const f = getFiles(u,'cal').find(z=>z.name===p.split('/').pop());
        if (f) { res.set('Content-Type','text/calendar; charset=utf-8'); res.set('ETag',f.etag); return res.send(f.content()); }
      }
      if (p.startsWith(`cal/${u}/holidays/`)) {
        const f = getHolidayEvents(u).find(z=>z.name===p.split('/').pop());
        if (f) { res.set('Content-Type','text/calendar; charset=utf-8'); res.set('ETag',f.etag); return res.send(f.content()); }
      }
      if (p.startsWith(`card/${u}/default/`)) {
        const f = getFiles(u,'card').find(z=>z.name===p.split('/').pop());
        if (f) { res.set('Content-Type','text/vcard; charset=utf-8'); res.set('ETag',f.etag); return res.send(f.content()); }
      }
      return res.status(404).send('Not Found');
    }

    // ════════════════════════════════════════════════════════════════════════
    //  PUT
    // ════════════════════════════════════════════════════════════════════════
    if (method === 'PUT') {
      let dir, name;
      if (p.startsWith(`cal/${u}/default/`)) { dir='.calendars'; name=p.split('/').pop(); }
      else if (p.startsWith(`card/${u}/default/`)) { dir='.contacts'; name=p.split('/').pop(); }
      else return res.status(400).send('Bad Request');
      const fp = path.join(getUserDir(u), dir, name);
      const isNew = !fs.existsSync(fp);
      fs.writeFileSync(fp, body);
      const st = fs.statSync(fp);
      res.set('ETag', `"${Math.floor(st.mtimeMs)}-${st.size}"`);
      console.log(`[CDAV] PUT ${dir}/${name} (${isNew?'new':'update'})`);
      return res.status(isNew?201:204).end();
    }

    // ════════════════════════════════════════════════════════════════════════
    //  DELETE
    // ════════════════════════════════════════════════════════════════════════
    if (method === 'DELETE') {
      let dir, name;
      if (p.startsWith(`cal/${u}/default/`)) { dir='.calendars'; name=p.split('/').pop(); }
      else if (p.startsWith(`card/${u}/default/`)) { dir='.contacts'; name=p.split('/').pop(); }
      else return res.status(404).end();
      const fp = path.join(getUserDir(u), dir, name);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
      console.log(`[CDAV] DELETE ${dir}/${name}`);
      return res.status(204).end();
    }

    // PROPPATCH
    if (method === 'PROPPATCH') {
      res.set('Content-Type','application/xml; charset=utf-8');
      return res.status(207).send(xmlHead+`<d:multistatus xmlns:d="DAV:"><d:response><d:href>${req.originalUrl}</d:href><d:propstat><d:prop/><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`);
    }

    next();
  });

  console.log('[CDAV] CalDAV/CardDAV registered at /cdav/');
};
