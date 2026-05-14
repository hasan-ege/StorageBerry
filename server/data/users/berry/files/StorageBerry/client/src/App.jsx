import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { File, Folder, Upload, Share2, Trash2, ChevronRight, Moon, Sun, Users, Globe, X, Download, HardDrive, LayoutGrid, RefreshCw, FileUp, FileDown, User, Calendar, Plus, Pencil, Save, Gift, Flag, Settings, Palette, Database, Shield, Info, ChevronDown, Check, ListTodo, Clock, BookOpen, Sunrise, Coffee, GraduationCap, Sunset as SunsetIcon, Star, LogOut, Home, Search, StickyNote, FolderPlus, Type } from 'lucide-react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Axios Interceptors ──────────────────────────────────────────────────────
axios.interceptors.request.use(config => {
  const session = JSON.parse(sessionStorage.getItem('session'));
  if (session?.token) config.headers.Authorization = `Bearer ${session.token}`;
  return config;
});
axios.interceptors.response.use(r => r, err => {
  // Sadece oturum VARDI ama süresi doldu ise yenile. Oturum yoksa (login ekranı) dokunma.
  const hadSession = sessionStorage.getItem('session');
  if (err.response?.status === 401 && hadSession) {
    sessionStorage.removeItem('session');
    window.location.reload();
  }
  return Promise.reject(err);
});

// ─── i18n ────────────────────────────────────────────────────────────────────
const LANG = {
  tr: {
    dashboard:'Panel',files:'Dosyalar',contacts:'Kişiler',calendar:'Takvim',tasks:'Görevler',schedule:'Ders Programı',trash:'Çöp Kutusu',settings:'Ayarlar',notesTab:'Notlar',
    upload:'Yükle',uploadFile:'Dosya',uploadFolder:'Klasör',search:'Ara...',newFolder:'Yeni Klasör',rename:'Yeniden Adlandır',
    addContact:'Kişi Ekle',importVcf:'VCF İçe Aktar',exportVcf:'VCF Dışa Aktar',
    addEvent:'Etkinlik Ekle',importIcs:'ICS İçe Aktar',exportIcs:'ICS Dışa Aktar',
    prev:'Önceki',next:'Sonraki',events:'Etkinlikler',holidays:'Tatiller',birthdays:'Doğum Günleri',
    eventTitle:'Etkinlik Adı *',eventDate:'Tarih',eventTime:'Saat',eventDesc:'Açıklama',
    appearance:'Görünüm',calendarSettings:'Takvim',webdav:'WebDAV / DAV',storage:'Depolama',about:'Hakkında',
    theme:'TEMA',darkMode:'Karanlık Mod',lightMode:'Aydınlık Mod',accentColor:'VURGU RENGİ',fontSize:'YAZI BOYUTU',
    small:'Küçük',default_:'Varsayılan',large:'Büyük',
    country:'ÜLKE (Resmi Tatiller)',visibleLayers:'GÖRÜNEBİLİR KATMANLAR',personalEvents:'Kişisel Etkinlikler',publicHolidays:'Resmi Tatiller',contactBirthdays:'Doğum Günleri',
    endpoints:'BAĞLANTI NOKTALARI',serverHost:'SUNUCU',setupGuide:'DAVx5 KURULUM REHBERİ',credentials:'KİMLİK BİLGİLERİ',
    diskUsage:'DISK KULLANIMI',used:'Kullanılan',free:'Boş',totalFiles:'Toplam Dosya',dataPath:'VERİ YOLU',
    save:'Kaydet',saved:'Kaydedildi!',delete:'Sil',cancel:'İptal',edit:'Düzenle',copy:'Kopyala',
    morning:'[*] Sabah Rutini',beforeSchool:'[>] Okul Öncesi',afterSchool:'[<] Okul Sonrası',evening:'[-] Akşam',night:'[~] Gece',
    addTask:'Görev ekle...',noTasks:'Henüz görev yok',
    mon:'Pazartesi',tue:'Salı',wed:'Çarşamba',thu:'Perşembe',fri:'Cuma',
    period:'Ders',emptyCell:'—',editSchedule:'Düzenle',saveSchedule:'Kaydet',cancelEdit:'İptal',
    language:'DİL',selfHosted:'Kendi Sunucunuzda Bulut',version:'Sürüm',
    restore:'Geri Yükle',permDelete:'Kalıcı Sil',emptyTrash:'Çöpü Boşalt',
    name:'Ad Soyad',phone:'Telefon',email:'E-posta',birthday:'Doğum Tarihi',organization:'Kurum',jobTitle:'Ünvan',address:'Adres',notes:'Notlar',
    noDetails:'Detay yok. Kalem ikonuyla bilgi ekleyin.',
    login:'Giriş Yap', username:'Kullanıcı Adı', password:'Şifre', logout:'Çıkış Yap', users:'Kullanıcılar', role:'Rol', admin:'Yönetici', user:'Kullanıcı', addUser:'Kullanıcı Ekle', add:'Ekle',
    recentFiles:'Son Dosyalar',pendingTasks:'Bekleyen Görevler',upcomingEvents:'Yaklaşan Etkinlikler',quickAccess:'Hızlı Erişim',storageUsage:'Depolama',welcomeBack:'Tekrar Hoşgeldin',
    noteTitle:'Not Başlığı',noteContent:'Not içeriği...',addNote:'Not Ekle',noNotes:'Henüz not yok',quota:'Kota',unlimited:'Sınırsız',folderName:'Klasör adı',enterNewName:'Yeni ad girin'
  },
  en: {
    dashboard:'Dashboard',files:'Files',contacts:'Contacts',calendar:'Calendar',tasks:'Tasks',schedule:'Schedule',trash:'Trash Bin',settings:'Settings',notesTab:'Notes',
    upload:'Upload',uploadFile:'File',uploadFolder:'Folder',search:'Search...',newFolder:'New Folder',rename:'Rename',
    addContact:'Add Contact',importVcf:'Import VCF',exportVcf:'Export VCF',
    addEvent:'Add Event',importIcs:'Import ICS',exportIcs:'Export ICS',
    prev:'Prev',next:'Next',events:'Events',holidays:'Holidays',birthdays:'Birthdays',
    eventTitle:'Event Title *',eventDate:'Date',eventTime:'Time',eventDesc:'Description',
    appearance:'Appearance',calendarSettings:'Calendar',webdav:'WebDAV / DAV',storage:'Storage',about:'About',
    theme:'THEME',darkMode:'Dark Mode',lightMode:'Light Mode',accentColor:'ACCENT COLOR',fontSize:'FONT SIZE',
    small:'Small',default_:'Default',large:'Large',
    country:'COUNTRY (Public Holidays)',visibleLayers:'VISIBLE LAYERS',personalEvents:'Personal Events',publicHolidays:'Public Holidays',contactBirthdays:'Contact Birthdays',
    endpoints:'ENDPOINTS',serverHost:'SERVER HOST',setupGuide:'DAVx5 SETUP GUIDE',credentials:'CREDENTIALS',
    diskUsage:'DISK USAGE',used:'Used',free:'Free',totalFiles:'Total Files',dataPath:'DATA PATH',
    save:'Save',saved:'Saved!',delete:'Delete',cancel:'Cancel',edit:'Edit',copy:'Copy',
    morning:'[*] Morning Routine',beforeSchool:'[>] Before School',afterSchool:'[<] After School',evening:'[-] Evening',night:'[~] Night',
    addTask:'Add a task...',noTasks:'No tasks yet',
    mon:'Monday',tue:'Tuesday',wed:'Wednesday',thu:'Thursday',fri:'Friday',
    period:'Period',emptyCell:'—',editSchedule:'Edit',saveSchedule:'Save',cancelEdit:'Cancel',
    language:'LANGUAGE',selfHosted:'Self-Hosted Cloud Platform',version:'Version',
    restore:'Restore',permDelete:'Delete',emptyTrash:'Empty Trash',
    name:'Full Name',phone:'Phone',email:'Email',birthday:'Birthday',organization:'Organization',jobTitle:'Job Title',address:'Address',notes:'Notes',
    noDetails:'No details. Tap the pencil to add info.',
    login:'Login', username:'Username', password:'Password', logout:'Logout', users:'Users', role:'Role', admin:'Admin', user:'User', addUser:'Add User', add:'Add',
    recentFiles:'Recent Files',pendingTasks:'Pending Tasks',upcomingEvents:'Upcoming Events',quickAccess:'Quick Access',storageUsage:'Storage',welcomeBack:'Welcome Back',
    noteTitle:'Note Title',noteContent:'Note content...',addNote:'Add Note',noNotes:'No notes yet',quota:'Quota',unlimited:'Unlimited',folderName:'Folder name',enterNewName:'Enter new name'
  }
};

const formatSize = (b) => { if (!b) return '0 B'; const u = ['B','KB','MB','GB','TB']; const i = Math.floor(Math.log(b)/Math.log(1024)); return (b/Math.pow(1024,i)).toFixed(i===0?0:1)+' '+u[i]; };

const TEXT_EXT = ['txt','md','json','js','jsx','ts','tsx','css','html','xml','csv','py','java','c','cpp','h','sh','bat','cmd','ps1','yml','yaml','toml','ini','cfg','conf','log','sql','rb','php','go','rs','swift','kt','env','gitignore','dockerfile','makefile','gradle','properties','reg','vbs','inf','htaccess','nginx','editorconfig','prettierrc','eslintrc','babelrc','lock','map','license','readme'];

const isText = (name) => { const ext = (name||'').split('.').pop().toLowerCase(); return TEXT_EXT.includes(ext); };

const parseVCF = (text) => { const c=[]; text.split('END:VCARD').forEach(card => { if (!card.includes('BEGIN:VCARD')) return; const fn=card.match(/FN[;:]([^\r\n]+)/); if(!fn)return; const tel=card.match(/TEL[^:]*:([^\r\n]+)/); const em=card.match(/EMAIL[^:]*:([^\r\n]+)/); c.push({name:fn[1].trim(),info:tel?tel[1].trim():em?em[1].trim():''}); }); return c; };
const genVCF = (contacts) => contacts.map(c => 'BEGIN:VCARD\nVERSION:3.0\nFN:'+c.name+'\n'+(c.info&&c.info.includes('@')?'EMAIL:':'TEL:')+c.info+'\nEND:VCARD').join('\n');

const parseICS = (text) => { const events=[]; text.split('END:VEVENT').forEach(block => { if(!block.includes('BEGIN:VEVENT'))return; const s=block.match(/SUMMARY:([^\r\n]+)/); const d=block.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/); const desc=block.match(/DESCRIPTION:([^\r\n]+)/); if(s&&d) events.push({title:s[1].trim(),date:d[1]+'-'+d[2]+'-'+d[3],time:'',description:desc?desc[1].trim():''}); }); return events; };
const genICS = (events) => { let s='BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//StorageBerry//EN\n'; events.forEach(e => { const d=(e.date||'').replace(/-/g,''); s+='BEGIN:VEVENT\nDTSTART:'+d+'\nSUMMARY:'+e.title+'\n'+(e.description?'DESCRIPTION:'+e.description+'\n':'')+'END:VEVENT\n'; }); return s+'END:VCALENDAR'; };

const TAB_MAP = {'/':'dashboard','/dashboard':'dashboard','/files':'files','/contacts':'contacts','/calendar':'calendar','/tasks':'tasks','/schedule':'schedule','/notes':'notes','/trash':'trash','/settings':'settings','/login':'login'};

const ShareView = () => {
  const { pathname } = useLocation();
  const token = pathname.split('/')[2];
  const [share, setShare] = useState(null);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  
  const fetchShare = useCallback(() => {
    axios.get('/public-api/shares/'+token).then(r => {
      setShare(r.data);
      setError('');
      if(r.data.isFolder) {
        axios.get('/public-api/shares/'+token+'/files').then(fr=>setFiles(fr.data)).catch(console.error);
      }
    }).catch(e => {
       setError('Paylaşım bulunamadı veya süresi doldu.');
    });
  }, [token]);

  useEffect(() => { fetchShare(); }, [fetchShare]);
  
  if (error) return <div style={{padding:'40px',textAlign:'center',color:'var(--danger)'}}>{error}</div>;
  if (!share) return <div style={{padding:'40px',textAlign:'center'}}>Yükleniyor...</div>;
  
  const handleDownload = (p) => {
    let url = `/public-api/shares/${token}/download`;
    const params = new URLSearchParams();
    if(p) params.append('path', p);
    const qs = params.toString();
    if(qs) url += '?' + qs;
    
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div style={{minHeight:'100vh',background:'var(--bg)',color:'var(--text)',padding:'40px 20px'}}>
      <div style={{maxWidth:'800px',margin:'0 auto',background:'var(--surface)',borderRadius:'12px',padding:'24px',border:'1px solid var(--border)',boxShadow:'0 8px 32px rgba(0,0,0,0.1)'}}>
        <div style={{display:'flex',alignItems:'center',gap:'12px',marginBottom:'24px'}}>
          <HardDrive size={32} color="var(--accent)"/>
          <div>
            <h2 style={{margin:0,fontSize:'1.2rem'}}>StorageBerry Shared {share.isFolder?'Folder':'File'}</h2>
            <p style={{margin:0,fontSize:'0.8rem',color:'var(--text-dim)'}}>{share.name}</p>
          </div>
        </div>
        
        {!share.isFolder ? (
          <div style={{textAlign:'center',padding:'40px 0'}}>
            <File size={64} color="var(--text-muted)" style={{marginBottom:'16px',margin:'0 auto'}}/>
            <h3 style={{marginBottom:'24px'}}>{share.name}</h3>
            <button className="btn" style={{margin:'0 auto'}} onClick={()=>handleDownload()}><Download size={16}/> İndir</button>
          </div>
        ) : (
          <div className="grid-layout">
            {files.map(f => (
              <div key={f.name} className="grid-item">
                {f.isDirectory ? <Folder className="item-icon" size={24}/> : <File className="item-icon" size={24}/>}
                <div className="item-row">
                  <span className="item-name">{f.name}</span>
                  {!f.isDirectory && <button className="btn btn-ghost" style={{padding:'4px'}} onClick={()=>handleDownload(f.name)}><Download size={14}/></button>}
                </div>
                <span className="item-meta">{f.isDirectory ? 'Klasör' : formatSize(f.size)}</span>
              </div>
            ))}
            {!files.length && <div className="empty-state">Bu klasör boş.</div>}
          </div>
        )}
      </div>
    </div>
  );
};

const App = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState(() => JSON.parse(sessionStorage.getItem('session')) || null);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [sysUsers, setSysUsers] = useState([]);
  const [newUserObj, setNewUserObj] = useState({ username:'', password:'', role:'user' });
  const tab = TAB_MAP[location.pathname] || 'dashboard';
  const setTab = (t) => navigate(t === 'dashboard' ? '/' : '/' + t);
  const [files, setFiles] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [events, setEvents] = useState([]);
  const [curPath, setCurPath] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [preview, setPreview] = useState(null);
  const [textContent, setTextContent] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('theme')||'dark');
  const [newContact, setNewContact] = useState({name:'',phone:'',email:'',birthday:'',organization:'',title:'',address:'',note:''});
  const [contactPreview, setContactPreview] = useState(null);
  const [editContact, setEditContact] = useState(null);
  const [newEvent, setNewEvent] = useState({title:'',date:'',time:'',description:''});
  const [calMonth, setCalMonth] = useState(() => { const n=new Date(); return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0'); });
  const [davCreds, setDavCreds] = useState({username:'',password:''});
  const [davSaved, setDavSaved] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const [birthdays, setBirthdays] = useState([]);
  const [calCountry, setCalCountry] = useState('TR');
  const [countries, setCountries] = useState([]);
  const [calFilters, setCalFilters] = useState({events:true,holidays:true,birthdays:true});
  const [settingsSection, setSettingsSection] = useState('appearance');
  const [storageInfo, setStorageInfo] = useState(null);
  const [accentColor, setAccentColor] = useState(()=>localStorage.getItem('accent')||'#ff3366');
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [lang, setLang] = useState(()=>localStorage.getItem('lang')||'tr');
  const [todos, setTodos] = useState([]);
  const [newTodo, setNewTodo] = useState('');
  const [todoPeriod, setTodoPeriod] = useState('morning');
  const [schedule, setSchedule] = useState({});
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [tempSchedule, setTempSchedule] = useState({});
  const [dashData, setDashData] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userNotes, setUserNotes] = useState([]);
  const [editingNote, setEditingNote] = useState(null);
  const [newNote, setNewNote] = useState({title:'',content:'',color:'#ff3366'});
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState('');
  const t = LANG[lang] || LANG.tr;

  const fileRef = useRef(null), folderRef = useRef(null), vcfRef = useRef(null), icsRef = useRef(null);

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); localStorage.setItem('theme', theme); }, [theme]);
  useEffect(() => { document.documentElement.style.setProperty('--accent', accentColor); localStorage.setItem('accent', accentColor); }, [accentColor]);
  useEffect(() => { localStorage.setItem('lang', lang); if(session) axios.put('/api/app-settings',{language:lang}).catch(()=>{}); }, [lang, session]);

  const fetchFiles = useCallback(async (trash) => {
    const res = await axios.get(trash ? '/api/files?trash=true' : '/api/files');
    setFiles(Array.isArray(res.data) ? res.data : []);
  }, []);
  const fetchContacts = useCallback(async () => { 
    const r = await axios.get('/api/contacts'); 
    setContacts(Array.isArray(r.data) ? r.data : []); 
  }, []);
  const fetchEvents = useCallback(async () => { 
    const r = await axios.get('/api/events'); 
    setEvents(Array.isArray(r.data) ? r.data : []); 
  }, []);

  const fetchNotes = useCallback(async () => {
    const r = await axios.get('/api/notes');
    setUserNotes(Array.isArray(r.data) ? r.data : []);
  }, []);

  useEffect(() => {
    if (!session) return;
    if (tab==='dashboard') axios.get('/api/dashboard').then(r=>setDashData(r.data)).catch(()=>{});
    else if (tab==='files') fetchFiles(false);
    else if (tab==='trash') fetchFiles(true);
    else if (tab==='contacts') fetchContacts();
    else if (tab==='calendar') fetchEvents();
    else if (tab==='notes') fetchNotes();
    else if (tab==='settings') {
      axios.get('/api/storage-info').then(r=>setStorageInfo(r.data)).catch(()=>{});
      if (session?.user?.role === 'admin') axios.get('/api/users').then(r=>setSysUsers(r.data)).catch(()=>{});
    }
    else if (tab==='tasks') axios.get('/api/todos').then(r=>setTodos(Array.isArray(r.data)?r.data:[])).catch(()=>{});
    else if (tab==='schedule') axios.get('/api/schedule').then(r=>{setSchedule(r.data||{});setTempSchedule(r.data||{})}).catch(()=>{});
  }, [tab, session, fetchFiles, fetchContacts, fetchEvents, fetchNotes]);

  useEffect(() => {
    if (!session) return; // Giriş yapılmadıysa polling yapma
    if (tab!=='files'&&tab!=='trash') return;
    const iv = setInterval(() => fetchFiles(tab==='trash'), 5000);
    return () => clearInterval(iv);
  }, [tab, fetchFiles]);

  // Preview: load text content
  useEffect(() => {
    if (preview && isText(preview.name)) {
      axios.get('/api/file-content?path='+encodeURIComponent(preview.path)).then(r => setTextContent(r.data)).catch(() => setTextContent('Cannot load'));
    } else { setTextContent(''); }
  }, [preview]);

  const handleUpload = useCallback(async (e) => {
    const list = Array.from(e.target.files); if (!list.length) return;
    setUploadProgress(1);
    const loadedArr = new Array(list.length).fill(0);
    const totalSize = list.reduce((a, f) => a + f.size, 0) || 1;

    const uploadOne = async (file, idx) => {
      const fd = new FormData();
      const rel = file.webkitRelativePath || (curPath ? curPath+'/'+file.name : file.name);
      fd.append('relativePath', rel); fd.append('file', file);
      try {
        await axios.post('/api/upload', fd, {
          onUploadProgress: p => {
            loadedArr[idx] = p.loaded;
            setUploadProgress(Math.min(100, Math.max(1, Math.round(loadedArr.reduce((a,b)=>a+b,0) * 100 / totalSize))));
          }
        });
      } catch(er) { console.error(er); }
    };

    // Parallel upload in batches of 6
    const BATCH = 6;
    for (let i = 0; i < list.length; i += BATCH) {
      await Promise.all(list.slice(i, i + BATCH).map((f, j) => uploadOne(f, i + j)));
    }
    setUploadProgress(100);
    setTimeout(() => { setUploadProgress(0); e.target.value=''; fetchFiles(false); }, 400);
  }, [curPath, fetchFiles]);

  const toTrash = useCallback(async (fp,e) => { if(e)e.stopPropagation(); await axios.post('/api/files/trash',{filePath:fp}); setPreview(null); fetchFiles(false); }, [fetchFiles]);
  const folderTrash = useCallback(async (name,e) => { if(e)e.stopPropagation(); await axios.post('/api/folders/trash',{folderPath:curPath?curPath+'/'+name:name}); fetchFiles(false); }, [curPath, fetchFiles]);
  const restore = useCallback(async fp => { await axios.post('/api/files/restore',{filePath:fp}); fetchFiles(true); }, [fetchFiles]);
  const permDelete = useCallback(async fp => { if(!confirm('Permanently delete?'))return; await axios.post('/api/files/delete',{filePath:fp}); fetchFiles(true); }, [fetchFiles]);
  const emptyTrash = useCallback(async () => { if(!confirm('Empty all trash?'))return; await axios.post('/api/trash/empty'); fetchFiles(true); }, [fetchFiles]);

  // Search
  useEffect(() => {
    if (!searchQuery.trim()) { setSearchResults([]); return; }
    const timer = setTimeout(() => {
      axios.get('/api/search?q='+encodeURIComponent(searchQuery)).then(r=>setSearchResults(r.data||[])).catch(()=>{});
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Rename
  const handleRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await axios.post('/api/files/rename', { oldPath: renameTarget.path || renameTarget.name, newName: renameValue });
      setRenameTarget(null); setRenameValue(''); fetchFiles(false);
    } catch(e) { alert(e.response?.data?.error || 'Hata'); }
  };

  // Create Folder
  const handleMkdir = async () => {
    if (!mkdirName.trim()) return;
    const fp = curPath ? curPath + '/' + mkdirName : mkdirName;
    try {
      await axios.post('/api/folders/create', { folderPath: fp });
      setMkdirOpen(false); setMkdirName(''); fetchFiles(false);
    } catch(e) { alert(e.response?.data?.error || 'Hata'); }
  };

  const shareItem = async (name, isFolder, fp) => {
    const p = fp || (curPath ? curPath + '/' + name : name);
    try {
      const { data } = await axios.post('/api/shares', { path: p, isFolder, name });
      const link = window.location.origin + '/share/' + data.token;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).catch(()=>{});
      } else {
        const ta = document.createElement('textarea');
        ta.value = link;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch(err) {}
        document.body.removeChild(ta);
      }
      alert('Paylaşım bağlantısı oluşturuldu ve kopyalandı:\n' + link);
    } catch(e) { alert('Hata: ' + e.message); }
  };

  const { folders, files: items } = useMemo(() => {
    if (tab==='trash') return {folders:[],files};
    const fset=new Set(), cur=[];
    files.forEach(f => {
      const p=f.path||'';
      if (!curPath) { if(!p.includes('/'))cur.push(f); else fset.add(p.split('/')[0]); }
      else if (p.startsWith(curPath+'/')) { const r=p.substring(curPath.length+1); if(!r.includes('/'))cur.push(f); else fset.add(r.split('/')[0]); }
    });
    return { folders: Array.from(fset).sort(), files: cur.sort((a,b)=>a.name.localeCompare(b.name)) };
  }, [files, curPath, tab]);

  const crumbs = useMemo(() => curPath ? curPath.split('/') : [], [curPath]);

  // Calendar helpers
  const calDays = useMemo(() => {
    const [y,m] = calMonth.split('-').map(Number);
    const first = new Date(y,m-1,1); const last = new Date(y,m,0);
    const days = []; const startDay = first.getDay();
    for (let i=0; i<startDay; i++) days.push(null);
    for (let d=1; d<=last.getDate(); d++) days.push(y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0'));
    return days;
  }, [calMonth]);

  const eventsForDate = useCallback((date) => {
    const items = [];
    if (calFilters.events) events.filter(e=>e.date===date).forEach(e=>items.push({...e,type:'event'}));
    if (calFilters.holidays) holidays.filter(h=>h.date===date).forEach(h=>items.push({id:'h-'+h.date,title:h.name,type:'holiday'}));
    if (calFilters.birthdays && date) {
      const md = date.substring(5);
      birthdays.filter(b=>b.monthDay===md).forEach(b=>items.push({id:'b-'+b.name,title:b.name+' BD',type:'birthday'}));
    }
    return items;
  }, [events, holidays, birthdays, calFilters]);
  const prevMonth = () => { const [y,m]=calMonth.split('-').map(Number); setCalMonth(m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0')); };
  const nextMonth = () => { const [y,m]=calMonth.split('-').map(Number); setCalMonth(m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0')); };

  // Fetch holidays when country or month changes
  useEffect(() => {
    if (tab !== 'calendar') return;
    const year = calMonth.split('-')[0];
    axios.get('/api/holidays?country='+calCountry+'&year='+year).then(r=>setHolidays(Array.isArray(r.data)?r.data:[])).catch(()=>{});
    axios.get('/api/birthdays').then(r=>setBirthdays(Array.isArray(r.data)?r.data:[])).catch(()=>{});
  }, [tab, calMonth, calCountry]);

  // Load calendar settings + countries on first calendar visit
  useEffect(() => {
    if (tab !== 'calendar') return;
    axios.get('/api/calendar-settings').then(r=>{if(r.data&&r.data.country)setCalCountry(r.data.country)}).catch(()=>{});
    if(!countries.length) axios.get('/api/holidays/countries').then(r=>setCountries(Array.isArray(r.data)?r.data:[])).catch(()=>{});
  }, [tab]);

  const previewUrl = (p) => {
    // p is already a relative path like 'folder/file.png'
    // Only encode special chars, not the slashes
    const encoded = p.split('/').map(s => encodeURIComponent(s)).join('/');
    return '/previews/' + encoded + '?token=' + (session?.token || '');
  };

  const getFileType = (name, mime) => {
    const ext = (name || '').split('.').pop().toLowerCase();
    if (['png','jpg','jpeg','gif','webp','svg','bmp','ico','tiff','tif','avif'].includes(ext)) return 'image';
    if (['mp4','webm','ogg','mov','avi','mkv','m4v'].includes(ext)) return 'video';
    if (['mp3','wav','ogg','flac','aac','m4a','wma','opus'].includes(ext)) return 'audio';
    if (ext === 'pdf') return 'pdf';
    if (['doc','docx'].includes(ext)) return 'word';
    if (['xls','xlsx','csv'].includes(ext)) return 'excel';
    if (['ppt','pptx'].includes(ext)) return 'powerpoint';
    if (['zip','rar','7z','tar','gz','bz2'].includes(ext)) return 'archive';
    if (['exe','msi','dmg','deb','rpm','apk'].includes(ext)) return 'executable';
    if (isText(name)) return 'text';
    if (mime?.startsWith('image/')) return 'image';
    if (mime?.startsWith('video/')) return 'video';
    if (mime?.startsWith('audio/')) return 'audio';
    return 'unknown';
  };

  const FILE_TYPE_LABELS = { image:'Gorsel', video:'Video', audio:'Ses', pdf:'PDF', word:'Word', excel:'Excel', powerpoint:'PowerPoint', archive:'Arsiv', executable:'Calistirabilir', text:'Metin', unknown:'Dosya' };

  const renderPreviewContent = () => {
    if (!preview) return null;
    const ft = getFileType(preview.name, preview.mimetype);
    const url = previewUrl(preview.path);
    const ext = (preview.name||'').split('.').pop().toLowerCase();
    const cs = {background:'var(--bg)',border:'1px solid var(--border)',overflow:'hidden'};

    switch(ft) {
      case 'image':
        return <div style={{...cs,textAlign:'center',padding:'12px',maxHeight:'65vh',display:'flex',alignItems:'center',justifyContent:'center'}}>
          <img src={url} alt={preview.name} style={{maxWidth:'100%',maxHeight:'60vh',objectFit:'contain',cursor:'zoom-in'}} onClick={()=>window.open(url,'_blank')} />
        </div>;
      case 'video':
        return <div style={{...cs,textAlign:'center',padding:'0'}}>
          <video controls autoPlay style={{width:'100%',maxHeight:'60vh',display:'block'}}><source src={url}/></video>
        </div>;
      case 'audio':
        return <div style={{...cs,padding:'32px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:'16px'}}>
          <div style={{width:'80px',height:'80px',border:'2px solid var(--accent)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'0.7rem',fontFamily:'var(--font-mono)',color:'var(--accent)',textTransform:'uppercase',fontWeight:700}}>{ext}</div>
          <audio controls style={{width:'100%',maxWidth:'420px'}}><source src={url}/></audio>
        </div>;
      case 'pdf':
        return <iframe src={url} style={{width:'100%',height:'65vh',border:'1px solid var(--border)',background:'#fff'}} title="PDF"/>;
      case 'text':
        return <div style={{...cs,maxHeight:'60vh',overflow:'auto'}}>
          <div style={{padding:'8px 12px',borderBottom:'1px solid var(--border)',background:'var(--surface-2)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <span style={{fontSize:'0.7rem',fontFamily:'var(--font-mono)',color:'var(--text-dim)'}}>.{ext}</span>
            <span style={{fontSize:'0.65rem',color:'var(--text-muted)'}}>{formatSize(preview.size)}</span>
          </div>
          <pre style={{padding:'16px',fontSize:'0.78rem',fontFamily:'var(--font-mono)',whiteSpace:'pre-wrap',wordBreak:'break-word',color:'var(--text-dim)',margin:0,lineHeight:1.6}}>{textContent||'...'}</pre>
        </div>;
      default: {
        const labels = { word:'WORD', excel:'EXCEL', powerpoint:'PPTX', archive:'ARCHIVE', executable:'EXE' };
        return <div style={{...cs,padding:'48px 32px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:'12px'}}>
          <div style={{width:'72px',height:'72px',border:'2px solid var(--border)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'0.65rem',fontFamily:'var(--font-mono)',color:'var(--text-dim)',textTransform:'uppercase',fontWeight:700,letterSpacing:'1px'}}>{labels[ft]||ext.toUpperCase()||'?'}</div>
          <div style={{fontSize:'0.85rem',fontWeight:600,color:'var(--text)',maxWidth:'100%',wordBreak:'break-word'}}>{preview.name}</div>
          <div style={{fontSize:'0.72rem',color:'var(--text-muted)'}}>{FILE_TYPE_LABELS[ft]||'Dosya'} -- {formatSize(preview.size)}</div>
          <div style={{fontSize:'0.68rem',color:'var(--text-muted)',marginTop:'4px'}}>Onizleme desteklenmiyor. Indirebilirsiniz.</div>
        </div>;
      }
    }
  };

  const handleLogin = async () => {
    try {
      const { data } = await axios.post('/api/auth/login', loginForm);
      sessionStorage.setItem('session', JSON.stringify(data));
      setSession(data);
      setLoginError('');
      navigate('/');
    } catch(err) {
      setLoginError(err.response?.data?.error || 'Hata');
    }
  };
  
  const handleLogout = async () => {
    try { await axios.post('/api/auth/logout'); } catch(e) {}
    sessionStorage.removeItem('session');
    setSession(null);
    navigate('/login');
  };
  // Oturum yoksa /login'e yönlendir
  useEffect(() => {
    if (!session && location.pathname !== '/login' && !location.pathname.startsWith('/share/')) navigate('/login', {replace:true});
  }, [session, location.pathname, navigate]);

  if (location.pathname.startsWith('/share/')) {
    return <ShareView />;
  }

  if (!session) {
    return (
      <div style={{display:'flex',alignItems:'center',justifyContent:'center',minHeight:'100vh',background:'var(--bg)',color:'var(--text)'}}>
        <div style={{background:'var(--surface)',padding:'40px 32px',borderRadius:'16px',width:'100%',maxWidth:'360px',boxShadow:'0 8px 32px rgba(0,0,0,0.2)',border:'1px solid var(--border)'}}>
          <div style={{textAlign:'center',marginBottom:'32px'}}><HardDrive size={40} color="var(--accent)" style={{margin:'0 auto 16px'}}/><h2 style={{margin:0,fontSize:'1.5rem'}}>StorageBerry</h2><p style={{margin:'8px 0 0',fontSize:'0.8rem',color:'var(--text-dim)'}}>Self-Hosted Cloud Platform</p></div>
          {loginError && <div style={{color:'#ff4757',background:'#ff475711',padding:'10px',borderRadius:'8px',fontSize:'0.8rem',marginBottom:'20px',textAlign:'center',border:'1px solid #ff475744'}}>{loginError}</div>}
          <div style={{display:'flex',flexDirection:'column',gap:'16px'}}>
            <div>
              <label style={{fontSize:'0.75rem',fontWeight:600,marginBottom:'6px',display:'block',color:'var(--text-dim)'}}>{t.username}</label>
              <input className="input" placeholder="admin" value={loginForm.username} onChange={e=>setLoginForm({...loginForm,username:e.target.value})} style={{width:'100%'}}/>
            </div>
            <div>
              <label style={{fontSize:'0.75rem',fontWeight:600,marginBottom:'6px',display:'block',color:'var(--text-dim)'}}>{t.password}</label>
              <input className="input" type="password" placeholder="••••••••" value={loginForm.password} onChange={e=>setLoginForm({...loginForm,password:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')handleLogin()}} style={{width:'100%'}}/>
            </div>
            <button className="btn" style={{padding:'12px',marginTop:'8px',fontWeight:600,fontSize:'0.9rem'}} onClick={handleLogin}>{t.login}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <aside className="sidebar">
        <div className="logo" onClick={()=>{setCurPath('');setTab('dashboard')}} style={{cursor:'pointer'}}><HardDrive size={18} color="var(--accent)"/><span>StorageBerry</span></div>
        <nav className="nav-section">
          {[['dashboard',t.dashboard,Home],['files',t.files,LayoutGrid],['notes',t.notesTab,StickyNote],['contacts',t.contacts,Users],['calendar',t.calendar,Calendar],['tasks',t.tasks,ListTodo],['schedule',t.schedule,BookOpen]].map(([k,label,Icon])=>(
            <div key={k} className={'nav-item'+(tab===k?' active':'')} onClick={()=>setTab(k)}><Icon size={16}/> {label}</div>
          ))}
          <div className="nav-separator"/>
          <div className={'nav-item'+(tab==='trash'?' active':'')} onClick={()=>setTab('trash')}><Trash2 size={16}/> {t.trash}</div>
          <div className={'nav-item'+(tab==='settings'?' active':'')} onClick={()=>setTab('settings')}><Settings size={16}/> {t.settings}</div>
          <div className="nav-separator"/>
          <div className="nav-item" onClick={handleLogout} style={{color:'var(--danger)',cursor:'pointer'}}><LogOut size={16}/> {t.logout}</div>
        </nav>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            <span onClick={()=>{setCurPath('');if(tab!=='files')setTab('files')}}>{tab==='trash'?'trash':tab==='dashboard'?t.dashboard:'root'}</span>
            {tab==='files'&&crumbs.map((c,i)=><React.Fragment key={i}><ChevronRight size={12}/><span onClick={()=>setCurPath(crumbs.slice(0,i+1).join('/'))}>{c}</span></React.Fragment>)}
          </div>
          <div className="topbar-actions">
            {/* Search */}
            <div style={{position:'relative'}}>
              <div style={{display:'flex',alignItems:'center',gap:'6px',background:'var(--surface-2)',borderRadius:'6px',padding:'4px 10px',border:'1px solid var(--border)'}}>
                <Search size={14} color="var(--text-muted)"/>
                <input className="input" placeholder={t.search} value={searchQuery} onChange={e=>{setSearchQuery(e.target.value);setSearchOpen(true)}} onFocus={()=>setSearchOpen(true)} style={{border:'none',background:'transparent',padding:'2px 0',fontSize:'0.78rem',width:'140px'}}/>
                {searchQuery&&<X size={12} style={{cursor:'pointer',color:'var(--text-muted)'}} onClick={()=>{setSearchQuery('');setSearchOpen(false)}}/>}
              </div>
              {searchOpen&&searchResults.length>0&&<div style={{position:'absolute',top:'100%',right:0,marginTop:'4px',background:'var(--surface)',border:'1px solid var(--border)',borderRadius:'8px',width:'320px',maxHeight:'300px',overflowY:'auto',boxShadow:'0 12px 32px rgba(0,0,0,0.3)',zIndex:999}}>
                {searchResults.map(r=><div key={r.path} style={{display:'flex',alignItems:'center',gap:'10px',padding:'10px 14px',cursor:'pointer',borderBottom:'1px solid var(--border)',fontSize:'0.8rem'}} onClick={()=>{if(r.isDirectory){setCurPath(r.path);setTab('files')}else{setPreview(r);setTab('files')}setSearchOpen(false);setSearchQuery('')}} onMouseEnter={e=>e.currentTarget.style.background='var(--surface-2)'} onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                  {r.isDirectory?<Folder size={16} color="var(--accent)"/>:<File size={16} color="var(--text-dim)"/>}
                  <div style={{flex:1,minWidth:0}}><div style={{fontWeight:600,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.name}</div><div style={{fontSize:'0.65rem',color:'var(--text-muted)'}}>{r.path}</div></div>
                  <span style={{fontSize:'0.65rem',color:'var(--text-muted)',flexShrink:0}}>{r.isDirectory?'':formatSize(r.size)}</span>
                </div>)}
              </div>}
            </div>
            {tab==='files'&&<><button className="btn btn-ghost" onClick={()=>setMkdirOpen(true)}><FolderPlus size={14}/> {t.newFolder}</button><button className="btn btn-ghost" onClick={()=>folderRef.current.click()}>{t.uploadFolder}</button><button className="btn" onClick={()=>fileRef.current.click()}><Upload size={14}/> {uploadProgress>0?uploadProgress+'%':t.uploadFile}</button></>}
            {tab==='trash'&&files.length>0&&<button className="btn btn-danger" onClick={emptyTrash}>{t.emptyTrash}</button>}
            {tab==='contacts'&&<><button className="btn btn-ghost" onClick={()=>vcfRef.current.click()}><FileUp size={14}/> {t.importVcf}</button><button className="btn btn-ghost" onClick={()=>{if(typeof genVCF==='function'){const b=new Blob([genVCF(contacts)],{type:'text/vcard'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='contacts.vcf';a.click()}}}><FileDown size={14}/> {t.exportVcf}</button><input type="file" ref={vcfRef} accept=".vcf" style={{display:'none'}} onChange={async e=>{const f=e.target.files[0];if(!f)return;const text=await f.text();if(typeof parseVCF==='function'){const imp=parseVCF(text);if(imp.length){await axios.post('/api/contacts/bulk',imp);fetchContacts();}}e.target.value=''}}/></>}
            {tab==='calendar'&&<><button className="btn btn-ghost" onClick={()=>icsRef.current.click()}><FileUp size={14}/> {t.importIcs}</button><button className="btn btn-ghost" onClick={()=>{if(typeof genICS==='function'){const b=new Blob([genICS(events)],{type:'text/calendar'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='calendar.ics';a.click()}}}><FileDown size={14}/> {t.exportIcs}</button><input type="file" ref={icsRef} accept=".ics" style={{display:'none'}} onChange={async e=>{const f=e.target.files[0];if(!f)return;const text=await f.text();if(typeof parseICS==='function'){const imp=parseICS(text);if(imp.length){await axios.post('/api/events/bulk',imp);fetchEvents();}}e.target.value=''}}/></>}
            <button className="btn btn-ghost mobile-only" onClick={handleLogout} style={{color:'var(--danger)',padding:'8px'}}><LogOut size={16}/></button>
          </div>
        </header>


        <section className="explorer">
          {/* Dashboard */}
          {tab==='dashboard'&&<div style={{maxWidth:'900px'}}>
            <h2 style={{fontSize:'1.2rem',marginBottom:'24px'}}>{t.welcomeBack}, <span style={{color:'var(--accent)'}}>{session?.user?.username}</span> (⌐■_■)</h2>
            {dashData&&<>
              {/* Stats row */}
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(140px,1fr))',gap:'12px',marginBottom:'28px'}}>
                {[[t.totalFiles,dashData.totalFiles,'[DIR]'],[t.notesTab,dashData.notesCount,'[NOTE]'],[t.pendingTasks,dashData.todayTodos?.length||0,'[DONE]'],[t.upcomingEvents,dashData.upcomingEvents?.length||0,'[CAL]']].map(([label,val,icon])=>(
                  <div key={label} style={{padding:'20px',borderRadius:'12px',border:'1px solid var(--border)',background:'var(--surface)',textAlign:'center'}}>
                    <div style={{fontSize:'1.6rem',marginBottom:'4px'}}>{icon}</div>
                    <div style={{fontSize:'1.5rem',fontWeight:700,color:'var(--accent)'}}>{val}</div>
                    <div style={{fontSize:'0.7rem',color:'var(--text-dim)',marginTop:'2px'}}>{label}</div>
                  </div>
                ))}
              </div>
              {/* Storage bar */}
              <div style={{padding:'16px 20px',borderRadius:'12px',border:'1px solid var(--border)',background:'var(--surface)',marginBottom:'24px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}}>
                  <span style={{fontSize:'0.82rem',fontWeight:600}}>{t.storageUsage}</span>
                  <span style={{fontSize:'0.72rem',color:'var(--text-dim)'}}>{formatSize(dashData.storageUsed)}{dashData.quota>0?' / '+formatSize(dashData.quota):''}</span>
                </div>
                <div style={{height:'6px',background:'var(--surface-2)',borderRadius:'3px',overflow:'hidden'}}>
                  <div style={{height:'100%',width:dashData.quota>0?Math.min((dashData.storageUsed/dashData.quota)*100,100)+'%':'30%',background:'var(--accent)',borderRadius:'3px',transition:'width 0.3s'}}/>
                </div>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'20px'}}>
                {/* Recent Files */}
                <div style={{border:'1px solid var(--border)',borderRadius:'12px',padding:'20px',background:'var(--surface)'}}>
                  <h4 style={{fontSize:'0.85rem',marginBottom:'14px',display:'flex',alignItems:'center',gap:'8px'}}><File size={16} color="var(--accent)"/>{t.recentFiles}</h4>
                  {(dashData.recentFiles||[]).map(f=>(<div key={f.path} style={{display:'flex',alignItems:'center',gap:'10px',padding:'8px 0',borderBottom:'1px solid var(--border)',cursor:'pointer'}} onClick={()=>{setPreview(f);setTab('files')}}><File size={14} color="var(--text-dim)"/><span style={{flex:1,fontSize:'0.78rem',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{f.name}</span><span style={{fontSize:'0.65rem',color:'var(--text-muted)',flexShrink:0}}>{formatSize(f.size)}</span></div>))}
                  {!(dashData.recentFiles||[]).length&&<div style={{color:'var(--text-muted)',fontSize:'0.78rem',padding:'12px 0',textAlign:'center'}}>—</div>}
                </div>
                {/* Upcoming Events & Tasks */}
                <div style={{display:'flex',flexDirection:'column',gap:'20px'}}>
                  <div style={{border:'1px solid var(--border)',borderRadius:'12px',padding:'20px',background:'var(--surface)',flex:1}}>
                    <h4 style={{fontSize:'0.85rem',marginBottom:'14px',display:'flex',alignItems:'center',gap:'8px'}}><Calendar size={16} color="var(--accent)"/>{t.upcomingEvents}</h4>
                    {(dashData.upcomingEvents||[]).map((e,i)=>(<div key={i} style={{display:'flex',justifyContent:'space-between',padding:'6px 0',borderBottom:'1px solid var(--border)',fontSize:'0.78rem'}}><span>{e.title}</span><span style={{color:'var(--text-muted)',fontSize:'0.7rem'}}>{e.date}</span></div>))}
                    {!(dashData.upcomingEvents||[]).length&&<div style={{color:'var(--text-muted)',fontSize:'0.78rem',textAlign:'center'}}>—</div>}
                  </div>
                  <div style={{border:'1px solid var(--border)',borderRadius:'12px',padding:'20px',background:'var(--surface)',flex:1}}>
                    <h4 style={{fontSize:'0.85rem',marginBottom:'14px',display:'flex',alignItems:'center',gap:'8px'}}><ListTodo size={16} color="var(--accent)"/>{t.pendingTasks}</h4>
                    {(dashData.todayTodos||[]).map(td=>(<div key={td.id} style={{display:'flex',alignItems:'center',gap:'8px',padding:'6px 0',borderBottom:'1px solid var(--border)',fontSize:'0.78rem'}}><span style={{width:'6px',height:'6px',borderRadius:'50%',background:'var(--accent)',flexShrink:0}}/>{td.text}</div>))}
                    {!(dashData.todayTodos||[]).length&&<div style={{color:'var(--text-muted)',fontSize:'0.78rem',textAlign:'center'}}>—</div>}
                  </div>
                </div>
              </div>
              {/* Quick Access */}
              <div style={{display:'flex',gap:'10px',marginTop:'24px',flexWrap:'wrap'}}>
                {[['files',t.files,LayoutGrid],['notes',t.notesTab,StickyNote],['contacts',t.contacts,Users],['calendar',t.calendar,Calendar],['tasks',t.tasks,ListTodo]].map(([k,label,Icon])=>(<button key={k} className="btn btn-ghost" onClick={()=>setTab(k)} style={{flex:1,minWidth:'100px',justifyContent:'center',padding:'12px'}}><Icon size={16}/> {label}</button>))}
              </div>
            </>}
            {!dashData&&<div className="empty-state">Loading...</div>}
          </div>}

          {tab==='files'&&<div className="grid-layout">
            {folders.map(f=><div key={f} className="grid-item" onClick={()=>setCurPath(curPath?curPath+'/'+f:f)}><Folder className="item-icon" size={24}/><div className="item-row"><span className="item-name">{f}</span><div style={{display:'flex',gap:'4px'}}><Pencil size={12} className="card-delete-btn" onClick={e=>{e.stopPropagation();setRenameTarget({name:f,path:curPath?curPath+'/'+f:f,isFolder:true});setRenameValue(f)}}/><Share2 size={12} className="card-delete-btn" onClick={e=>{e.stopPropagation();shareItem(f,true);}}/><Trash2 size={12} className="card-delete-btn" onClick={e=>folderTrash(f,e)}/></div></div></div>)}
            {items.map(f=><div key={f.path} className="grid-item" onClick={()=>setPreview(f)}><File className="item-icon" size={24}/><div className="item-row"><span className="item-name">{f.name}</span><div style={{display:'flex',gap:'4px'}}><Pencil size={12} className="card-delete-btn" onClick={e=>{e.stopPropagation();setRenameTarget(f);setRenameValue(f.name)}}/><Share2 size={12} className="card-delete-btn" onClick={e=>{e.stopPropagation();shareItem(f.name,false,f.path);}}/><Trash2 size={12} className="card-delete-btn" onClick={e=>toTrash(f.path,e)}/></div></div><span className="item-meta">{formatSize(f.size)}</span></div>)}
            {!folders.length&&!items.length&&<div className="empty-state">Henüz dosya yok.</div>}
          </div>}

          {/* Notes */}
          {tab==='notes'&&<div style={{maxWidth:'800px'}}>
            <div style={{border:'1px solid var(--border)',borderRadius:0,padding:'20px',marginBottom:'24px',background:'var(--surface)'}}>
              <h4 style={{fontSize:'0.85rem',marginBottom:'12px'}}>{t.addNote}</h4>
              <input className="input" placeholder={t.noteTitle} value={newNote.title} onChange={e=>setNewNote({...newNote,title:e.target.value})} style={{width:'100%',marginBottom:'8px'}}/>
              <textarea className="input" placeholder={t.noteContent} value={newNote.content} onChange={e=>setNewNote({...newNote,content:e.target.value})} style={{width:'100%',minHeight:'80px',resize:'vertical',marginBottom:'8px',fontFamily:'var(--font-sans)'}}/>
              <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
                <span style={{fontSize:'0.7rem',color:'var(--text-dim)'}}>Renk:</span>
                {['#ff3366','#6c5ce7','#00b894','#0984e3','#e17055','#fdcb6e','#a29bfe','#55efc4'].map(c=>(
                  <div key={c} onClick={()=>setNewNote({...newNote,color:c})} style={{width:'20px',height:'20px',borderRadius:'50%',background:c,cursor:'pointer',border:newNote.color===c?'2px solid var(--text)':'2px solid transparent'}}/>
                ))}
                <button className="btn" style={{marginLeft:'auto'}} onClick={async()=>{if(!newNote.title.trim())return;const r=await axios.post('/api/notes',newNote);setUserNotes([...userNotes,r.data]);setNewNote({title:'',content:'',color:'#ff3366'})}}><Plus size={14}/> {t.addNote}</button>
              </div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:'12px'}}>
              {userNotes.map(n=>(
                <div key={n.id} style={{borderRadius:0,border:'1px solid var(--border)',overflow:'hidden',background:'var(--surface)'}}>
                  <div style={{height:'4px',background:n.color||'var(--accent)'}}/>
                  <div style={{padding:'16px'}}>
                    {editingNote?.id===n.id?(
                      <div style={{display:'flex',flexDirection:'column',gap:'8px'}}>
                        <input className="input" value={editingNote.title} onChange={e=>setEditingNote({...editingNote,title:e.target.value})} style={{fontSize:'0.85rem',fontWeight:600}}/>
                        <textarea className="input" value={editingNote.content} onChange={e=>setEditingNote({...editingNote,content:e.target.value})} style={{minHeight:'60px',resize:'vertical',fontSize:'0.78rem',fontFamily:'var(--font-sans)'}}/>
                        <div style={{display:'flex',gap:'6px'}}>
                          <button className="btn" style={{flex:1}} onClick={async()=>{await axios.put('/api/notes/'+editingNote.id,editingNote);setUserNotes(userNotes.map(x=>x.id===editingNote.id?{...x,...editingNote}:x));setEditingNote(null)}}><Save size={12}/> {t.save}</button>
                          <button className="btn btn-ghost" onClick={()=>setEditingNote(null)}>{t.cancel}</button>
                        </div>
                      </div>
                    ):(
                      <>
                        <h4 style={{fontSize:'0.88rem',fontWeight:600,marginBottom:'6px'}}>{n.title}</h4>
                        <p style={{fontSize:'0.78rem',color:'var(--text-dim)',whiteSpace:'pre-wrap',lineHeight:1.5,marginBottom:'12px',maxHeight:'120px',overflow:'hidden'}}>{n.content||'...'}</p>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                          <span style={{fontSize:'0.6rem',color:'var(--text-muted)'}}>{new Date(n.updatedAt).toLocaleDateString()}</span>
                          <div style={{display:'flex',gap:'6px'}}>
                            <Pencil size={13} style={{cursor:'pointer',color:'var(--text-dim)'}} onClick={()=>setEditingNote({...n})}/>
                            <Trash2 size={13} style={{cursor:'pointer',color:'var(--danger)',opacity:0.6}} onClick={async()=>{await axios.delete('/api/notes/'+n.id);setUserNotes(userNotes.filter(x=>x.id!==n.id))}}/>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {!userNotes.length&&<div className="empty-state">{t.noNotes}</div>}
            </div>
          </div>}

          {tab==='trash'&&<div className="grid-layout">
            {files.map(f=><div key={f.path} className="grid-item" style={{cursor:'default'}}><File className="item-icon" size={24}/><span className="item-name">{f.name}</span><span className="item-meta">{f.trashed_at?new Date(f.trashed_at).toLocaleDateString():''}</span><div style={{display:'flex',gap:'6px',marginTop:'4px'}}><button className="btn btn-ghost" onClick={()=>restore(f.path)} style={{padding:'4px 8px',fontSize:'0.7rem'}}><RefreshCw size={12}/> {t.restore}</button><button className="btn btn-ghost" onClick={()=>permDelete(f.path)} style={{padding:'4px 8px',fontSize:'0.7rem',color:'var(--danger)'}}><Trash2 size={12}/> {t.permDelete}</button></div></div>)}
            {!files.length&&<div className="empty-state">{t.trash} boş.</div>}
          </div>}


          {tab==='contacts'&&<div>
            <div style={{border:'1px solid var(--border)',borderRadius:'var(--radius)',padding:'16px',marginBottom:'20px'}}>
              <h4 style={{fontSize:'0.85rem',marginBottom:'12px'}}>{t.addContact}</h4>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'8px'}}>
                <input className="input" placeholder={t.name + " *"} value={newContact.name} onChange={e=>setNewContact({...newContact,name:e.target.value})}/>
                <input className="input" placeholder={t.phone} value={newContact.phone} onChange={e=>setNewContact({...newContact,phone:e.target.value})}/>
                <input className="input" placeholder={t.email} value={newContact.email} onChange={e=>setNewContact({...newContact,email:e.target.value})}/>
                <input className="input" type="date" placeholder={t.birthday} value={newContact.birthday} onChange={e=>setNewContact({...newContact,birthday:e.target.value})}/>
                <input className="input" placeholder={t.organization} value={newContact.organization} onChange={e=>setNewContact({...newContact,organization:e.target.value})}/>
                <input className="input" placeholder={t.jobTitle} value={newContact.jobTitle} onChange={e=>setNewContact({...newContact,jobTitle:e.target.value})}/>
                <input className="input" placeholder={t.address} value={newContact.address} onChange={e=>setNewContact({...newContact,address:e.target.value})} style={{gridColumn:'1/-1'}}/>
                <input className="input" placeholder={t.notes} value={newContact.notes} onChange={e=>setNewContact({...newContact,notes:e.target.value})} style={{gridColumn:'1/-1'}}/>
              </div>
              <button className="btn" style={{marginTop:'10px'}} onClick={async()=>{if(!newContact.name.trim())return;await axios.post('/api/contacts',newContact);setNewContact({name:'',phone:'',email:'',birthday:'',organization:'',jobTitle:'',address:'',notes:''});fetchContacts()}}><Plus size={14}/> {t.addContact}</button>
            </div>
            <div className="grid-layout">
              {contacts.map(c=><div key={c.id} className="grid-item" onClick={()=>setContactPreview(c)} style={{cursor:'pointer'}}>
                <User className="item-icon" size={20}/>
                <span className="item-name">{c.name}</span>
                <span className="item-meta" style={{fontFamily:'var(--font-sans)'}}>{c.phone||c.email||''}</span>
                <Trash2 size={12} className="card-delete-btn" style={{opacity:0.4}} onClick={e=>{e.stopPropagation();if(confirm(t.delete + '?')){axios.delete('/api/contacts/'+c.id).then(fetchContacts)}}}/>
              </div>)}
              {!contacts.length&&<div className="empty-state">Kişi bulunamadı.</div>}
            </div>
          </div>}

          {tab==='calendar'&&<div>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'12px',flexWrap:'wrap',gap:'8px'}}>
              <button className="btn btn-ghost" onClick={prevMonth}>{t.prev}</button>
              <h4 style={{fontSize:'0.95rem'}}>{calMonth}</h4>
              <button className="btn btn-ghost" onClick={nextMonth}>{t.next}</button>
            </div>
            <div style={{display:'flex',gap:'10px',marginBottom:'16px',flexWrap:'wrap',alignItems:'center'}}>
              <select className="input" value={calCountry} onChange={e=>{setCalCountry(e.target.value);axios.put('/api/calendar-settings',{country:e.target.value})}} style={{width:'auto',minWidth:'130px',fontSize:'0.75rem'}}>
                {countries.map(c=><option key={c.countryCode} value={c.countryCode}>{c.name}</option>)}
                {!countries.length&&<option value={calCountry}>{calCountry}</option>}
              </select>
              <label style={{fontSize:'0.7rem',display:'flex',alignItems:'center',gap:'4px',cursor:'pointer'}}><input type="checkbox" checked={calFilters.events} onChange={e=>setCalFilters({...calFilters,events:e.target.checked})}/><span style={{width:'8px',height:'8px',borderRadius:'50%',background:'var(--accent)',display:'inline-block'}}/> {t.events}</label>
              <label style={{fontSize:'0.7rem',display:'flex',alignItems:'center',gap:'4px',cursor:'pointer'}}><input type="checkbox" checked={calFilters.holidays} onChange={e=>setCalFilters({...calFilters,holidays:e.target.checked})}/><span style={{width:'8px',height:'8px',borderRadius:'50%',background:'#e74c3c',display:'inline-block'}}/> {t.holidays}</label>
              <label style={{fontSize:'0.7rem',display:'flex',alignItems:'center',gap:'4px',cursor:'pointer'}}><input type="checkbox" checked={calFilters.birthdays} onChange={e=>setCalFilters({...calFilters,birthdays:e.target.checked})}/><span style={{width:'8px',height:'8px',borderRadius:'50%',background:'#f1c40f',display:'inline-block'}}/> {t.birthdays}</label>
            </div>
            <div className="calendar-grid" style={{display:'grid',gridTemplateColumns:'repeat(7, 1fr)',gap:'4px',background:'var(--border)',padding:'1px',borderRadius:0,overflow:'hidden',border:'1px solid var(--border)'}}>
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div key={d} style={{padding:'8px',background:'var(--surface-2)',textAlign:'center',fontSize:'0.65rem',fontWeight:600,color:'var(--text-dim)',textTransform:'uppercase'}}>{d}</div>)}
              {calDays.map((date,i)=>{
                const items = eventsForDate(date);
                return <div key={i} style={{padding:'8px',background:date?'var(--surface)':'var(--bg)',minHeight:'80px',position:'relative'}}>
                  <span style={{fontSize:'0.75rem',fontWeight:date?600:400,color:date?'var(--text)':'var(--text-muted)'}}>{date?date.split('-')[2]:''}</span>
                  {items.map((item,ii)=>(
                    <div key={ii} style={{fontSize:'0.6rem',padding:'2px 4px',borderRadius:'3px',marginTop:'2px',background:item.type==='holiday'?'#e74c3c22':item.type==='birthday'?'#f1c40f22':'var(--accent-22)',color:item.type==='holiday'?'#e74c3c':item.type==='birthday'?'#f1c40f':'var(--accent)',border:'1px solid currentColor',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}} title={item.title}>
                      {item.title}
                    </div>
                  ))}
                </div>;
              })}
            </div>
            <div style={{border:'1px solid var(--border)',borderRadius:'var(--radius)',padding:'16px',marginTop:'20px'}}>
              <h4 style={{fontSize:'0.85rem',marginBottom:'12px'}}>{t.addEvent}</h4>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'8px'}}>
                <input className="input" placeholder={t.eventTitle} value={newEvent.title} onChange={e=>setNewEvent({...newEvent,title:e.target.value})} style={{gridColumn:'1/-1'}}/>
                <input className="input" type="date" value={newEvent.date} onChange={e=>setNewEvent({...newEvent,date:e.target.value})}/>
                <input className="input" type="time" value={newEvent.time} onChange={e=>setNewEvent({...newEvent,time:e.target.value})}/>
                <input className="input" placeholder={t.eventDesc} value={newEvent.description} onChange={e=>setNewEvent({...newEvent,description:e.target.value})} style={{gridColumn:'1/-1'}}/>
              </div>
              <button className="btn" style={{marginTop:'10px'}} onClick={async()=>{if(!newEvent.title||!newEvent.date)return;await axios.post('/api/events',newEvent);setNewEvent({title:'',date:'',time:'',description:''});fetchEvents()}}><Plus size={14}/> {t.addEvent}</button>
            </div>
          </div>}

          {tab==='tasks'&&<div style={{maxWidth:'700px'}}>
            <div style={{display:'flex',gap:'8px',marginBottom:'24px'}}>
              <input className="input" placeholder={t.addTask} value={newTodo} onChange={e=>setNewTodo(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&newTodo.trim()){axios.post('/api/todos',{text:newTodo,period:todoPeriod}).then(r=>setTodos([...todos,r.data]));setNewTodo('')}}} style={{flex:1}}/>
              <select className="input" value={todoPeriod} onChange={e=>setTodoPeriod(e.target.value)} style={{width:'auto',minWidth:'140px',fontSize:'0.75rem'}}>
                {['morning','beforeSchool','afterSchool','evening','night'].map(p=><option key={p} value={p}>{t[p]}</option>)}
              </select>
              <button className="btn" onClick={()=>{if(!newTodo.trim())return;axios.post('/api/todos',{text:newTodo,period:todoPeriod}).then(r=>setTodos([...todos,r.data]));setNewTodo('')}}><Plus size={14}/></button>
            </div>
            {['morning','beforeSchool','afterSchool','evening','night'].map(period=>{
              const periodTodos = todos.filter(td=>td.period===period);
              return <div key={period} style={{marginBottom:'20px'}}>
                <h4 style={{fontSize:'0.85rem',marginBottom:'10px',display:'flex',alignItems:'center',gap:'8px'}}>
                  <span>{t[period]}</span>
                  <span style={{fontSize:'0.65rem',color:'var(--text-dim)',background:'var(--surface-2)',padding:'2px 8px',borderRadius:'10px'}}>{periodTodos.length}</span>
                </h4>
                {periodTodos.length===0&&<div style={{padding:'12px 16px',borderRadius:'8px',border:'1px dashed var(--border)',color:'var(--text-muted)',fontSize:'0.75rem',textAlign:'center'}}>{t.noTasks}</div>}
                <div style={{display:'flex',flexDirection:'column',gap:'4px'}}>
                  {periodTodos.map(td=>(
                    <div key={td.id} style={{display:'flex',alignItems:'center',gap:'10px',padding:'10px 14px',borderRadius:'8px',border:'1px solid var(--border)',background:td.done?'var(--surface)':'var(--surface-2)',transition:'all 0.15s'}}>
                      <input type="checkbox" checked={td.done} onChange={()=>{axios.put('/api/todos/'+td.id,{done:!td.done}).then(()=>setTodos(todos.map(x=>x.id===td.id?{...x,done:!x.done}:x)))}} style={{accentColor:'var(--accent)',width:'16px',height:'16px',cursor:'pointer'}}/>
                      <span style={{flex:1,fontSize:'0.82rem',textDecoration:td.done?'line-through':'none',color:td.done?'var(--text-dim)':'var(--text)',transition:'all 0.15s'}}>{td.text}</span>
                      <X size={14} style={{cursor:'pointer',color:'var(--text-muted)',flexShrink:0}} onClick={()=>{axios.delete('/api/todos/'+td.id).then(()=>setTodos(todos.filter(x=>x.id!==td.id)))}}/>
                    </div>
                  ))}
                </div>
              </div>;
            })}
          </div>}

          {tab==='schedule'&&<div>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'16px'}}>
              <h3 style={{fontSize:'1rem'}}>{t.schedule}</h3>
              <div style={{display:'flex',gap:'8px'}}>
                {editingSchedule?<>
                  <button className="btn" onClick={()=>{axios.put('/api/schedule',tempSchedule).then(()=>{setSchedule(tempSchedule);setEditingSchedule(false)})}}><Save size={14}/> {t.saveSchedule}</button>
                  <button className="btn btn-ghost" onClick={()=>{setTempSchedule(schedule);setEditingSchedule(false)}}>{t.cancelEdit}</button>
                </>:<button className="btn btn-ghost" onClick={()=>{setTempSchedule({...schedule});setEditingSchedule(true)}}><Pencil size={14}/> {t.editSchedule}</button>}
              </div>
            </div>
            <div style={{overflowX:'auto'}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:'0.78rem'}}>
                <thead>
                  <tr>
                    <th style={{padding:'10px 12px',background:'var(--surface-2)',border:'1px solid var(--border)',fontWeight:600,fontSize:'0.7rem',color:'var(--text-dim)',minWidth:'60px'}}>{t.period}</th>
                    {['mon','tue','wed','thu','fri'].map(d=><th key={d} style={{padding:'10px 12px',background:'var(--surface-2)',border:'1px solid var(--border)',fontWeight:600,fontSize:'0.7rem',color:'var(--text-dim)',minWidth:'100px'}}>{t[d]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[1,2,3,4,5,6,7,8].map(h=>(
                    <tr key={h}>
                      <td style={{padding:'8px 12px',border:'1px solid var(--border)',background:'var(--surface)',textAlign:'center',fontWeight:600,color:'var(--accent)',fontSize:'0.75rem'}}>{h}</td>
                      {['mon','tue','wed','thu','fri'].map(d=>{
                        const key=d+'-'+h;
                        const val = editingSchedule ? (tempSchedule[key]||'') : (schedule[key]||'');
                        return <td key={d} style={{padding:'4px',border:'1px solid var(--border)',background:'var(--surface)'}}>
                          {editingSchedule?
                            <input className="input" value={val} onChange={e=>setTempSchedule({...tempSchedule,[key]:e.target.value})} style={{width:'100%',textAlign:'center',fontSize:'0.75rem',padding:'6px 4px',border:'none',background:'transparent'}} placeholder={t.emptyCell}/>
                            :<div style={{padding:'6px 8px',textAlign:'center',fontSize:'0.78rem',minHeight:'28px',color:val?'var(--text)':'var(--text-muted)'}}>{val||t.emptyCell}</div>
                          }
                        </td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>}

          {tab==='settings'&&<div style={{display:'flex',gap:'0',maxWidth:'900px',margin:'0 auto',width:'100%'}}>
            <div style={{width:'200px',flexShrink:0,borderRight:'1px solid var(--border)',paddingRight:'0'}}>
              {[['appearance',t.appearance,Palette],['calendar',t.calendarSettings,Calendar],['webdav',t.webdav,Globe],['storage',t.storage,Database], ...(session?.user?.role==='admin'?[['users',t.users,Shield]]:[]), ['about',t.about,Info]].map(([k,label,Icon])=>(
                <div key={k} onClick={()=>setSettingsSection(k)} style={{display:'flex',alignItems:'center',gap:'10px',padding:'10px 16px',cursor:'pointer',fontSize:'0.8rem',borderRadius:'6px 0 0 6px',background:settingsSection===k?'var(--surface-2)':'transparent',color:settingsSection===k?'var(--text)':'var(--text-dim)',fontWeight:settingsSection===k?600:400,borderRight:settingsSection===k?'2px solid var(--accent)':'2px solid transparent',transition:'all 0.15s'}}><Icon size={15}/> {label}</div>
              ))}
            </div>
            <div style={{flex:1,paddingLeft:'32px',minHeight:'400px'}}>

              {settingsSection==='appearance'&&<div>
                <h3 style={{fontSize:'1rem',marginBottom:'24px'}}>{t.appearance}</h3>
                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.language}</span>
                  <div style={{display:'flex',gap:'8px'}}>
                    {[['tr','TR Türkçe'],['en','EN English']].map(([code,label])=>(
                      <div key={code} onClick={()=>setLang(code)} style={{flex:1,padding:'12px 16px',borderRadius:'8px',border:lang===code?'2px solid var(--accent)':'1px solid var(--border)',cursor:'pointer',display:'flex',alignItems:'center',gap:'10px',background:lang===code?'var(--surface-2)':'transparent',transition:'all 0.15s'}}>
                        <span style={{fontSize:'0.82rem',fontWeight:lang===code?600:400}}>{label}</span>
                        {lang===code&&<Check size={14} style={{marginLeft:'auto',color:'var(--accent)'}}/>}
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.theme}</span>
                  <div style={{display:'flex',gap:'8px'}}>
                    {['dark','light'].map(th=>(
                      <div key={th} onClick={()=>setTheme(th)} style={{flex:1,padding:'14px 16px',borderRadius:'8px',border:theme===th?'2px solid var(--accent)':'1px solid var(--border)',cursor:'pointer',display:'flex',alignItems:'center',gap:'10px',background:theme===th?'var(--surface-2)':'transparent',transition:'all 0.15s'}}>
                        {th==='dark'?<Moon size={16}/>:<Sun size={16}/>}
                        <span style={{fontSize:'0.82rem',fontWeight:theme===th?600:400}}>{th==='dark'?t.darkMode:t.lightMode}</span>
                        {theme===th&&<Check size={14} style={{marginLeft:'auto',color:'var(--accent)'}}/>}
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.accentColor}</span>
                  <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
                    {['#ff3366','#6c5ce7','#00b894','#0984e3','#e17055','#fdcb6e','#a29bfe','#55efc4','#fd79a8','#74b9ff'].map(c=>(
                      <div key={c} onClick={()=>setAccentColor(c)} style={{width:'32px',height:'32px',borderRadius:'50%',background:c,cursor:'pointer',border:accentColor===c?'3px solid var(--text)':'3px solid transparent',transition:'all 0.15s',display:'flex',alignItems:'center',justifyContent:'center'}}>
                        {accentColor===c&&<Check size={14} color="#fff"/>}
                      </div>
                    ))}
                    <label style={{width:'32px',height:'32px',borderRadius:'50%',background:'conic-gradient(red,yellow,lime,aqua,blue,magenta,red)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',border:'3px solid transparent',overflow:'hidden',position:'relative'}}>
                      <input type="color" value={accentColor} onChange={e=>setAccentColor(e.target.value)} style={{position:'absolute',width:'100%',height:'100%',opacity:0,cursor:'pointer'}}/>
                    </label>
                  </div>
                </div>
                <div>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.fontSize}</span>
                  <div style={{display:'flex',gap:'8px'}}>
                    {[['small',t.small,'13px'],['default',t.default_,'14px'],['large',t.large,'16px']].map(([key,label,size])=>{
                      const current = document.documentElement.style.fontSize || '14px';
                      const isActive = current === size || (!document.documentElement.style.fontSize && size==='14px');
                      return <button key={key} className="btn btn-ghost" onClick={()=>document.documentElement.style.fontSize=size} style={{flex:1,fontSize:'0.78rem',borderColor:isActive?'var(--accent)':'var(--border)',color:isActive?'var(--accent)':'var(--text-dim)'}}>{label}</button>;
                    })}
                  </div>
                </div>
              </div>}

              {settingsSection==='users' && session?.user?.role==='admin' && <div>
                <h3 style={{fontSize:'1rem',marginBottom:'24px'}}>{t.users}</h3>
                <div style={{border:'1px solid var(--border)',padding:'16px',borderRadius:'8px',marginBottom:'24px',background:'var(--surface-2)'}}>
                  <h4 style={{fontSize:'0.85rem',marginBottom:'12px',display:'flex',alignItems:'center',gap:'8px'}}><Users size={16}/> {t.addUser}</h4>
                  <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
                    <input className="input" placeholder={t.username} value={newUserObj.username} onChange={e=>setNewUserObj({...newUserObj,username:e.target.value})} style={{flex:1,minWidth:'150px'}}/>
                    <input className="input" type="password" placeholder={t.password} value={newUserObj.password} onChange={e=>setNewUserObj({...newUserObj,password:e.target.value})} style={{flex:1,minWidth:'150px'}}/>
                    <select className="input" value={newUserObj.role} onChange={e=>setNewUserObj({...newUserObj,role:e.target.value})} style={{width:'120px'}}>
                      <option value="user">{t.user}</option>
                      <option value="admin">{t.admin}</option>
                    </select>
                    <button className="btn" onClick={()=>{if(!newUserObj.username||!newUserObj.password)return;axios.post('/api/users',newUserObj).then(r=>{setSysUsers([...sysUsers,r.data.user]);setNewUserObj({username:'',password:'',role:'user'})}).catch(err=>alert(err.response?.data?.error||'Hata'))}}><Plus size={14}/> {t.add}</button>
                  </div>
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:'8px'}}>
                  {sysUsers.map(u=>(
                    <div key={u.id} style={{padding:'14px 16px',background:'var(--surface)',borderRadius:'8px',border:'1px solid var(--border)'}}>
                      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'8px'}}>
                        <div style={{display:'flex',alignItems:'center',gap:'12px'}}>
                          <div style={{width:'36px',height:'36px',borderRadius:'50%',background:u.role==='admin'?'var(--accent)':'var(--surface-2)',color:u.role==='admin'?'#fff':'var(--text)',display:'flex',alignItems:'center',justifyContent:'center',fontWeight:700,fontSize:'1.1rem'}}>{u.username[0].toUpperCase()}</div>
                          <div><div style={{fontWeight:600,fontSize:'0.9rem',color:'var(--text)'}}>{u.username}</div><div style={{fontSize:'0.7rem',color:'var(--text-dim)'}}>{u.role==='admin'?t.admin:t.user}</div></div>
                        </div>
                        <div style={{display:'flex',gap:'6px',alignItems:'center'}}>
                          {u.id !== session?.user?.id && <button className="btn btn-ghost" style={{color:'var(--danger)',padding:'6px'}} onClick={()=>{if(confirm(t.delete+' "'+u.username+'"?'))axios.delete('/api/users/'+u.id).then(()=>setSysUsers(sysUsers.filter(x=>x.id!==u.id))).catch(err=>alert(err.response?.data?.error||'Hata'))}}><Trash2 size={16}/></button>}
                        </div>
                      </div>
                      {/* Quota */}
                      <div style={{display:'flex',alignItems:'center',gap:'10px',padding:'8px 0',borderTop:'1px solid var(--border)'}}>
                        <span style={{fontSize:'0.7rem',color:'var(--text-dim)',fontWeight:600,minWidth:'40px'}}>{t.quota}:</span>
                        <input className="input" placeholder="e.g. 500M, 2G (0=unlimited)" 
                               defaultValue={u.quota ? (u.quota >= 1073741824 ? Math.round(u.quota/1073741824)+'G' : Math.round(u.quota/1048576)+'M') : '0'} 
                               onBlur={e=>{
                                  let v = e.target.value.toUpperCase().trim();
                                  let q = 0;
                                  if (v.endsWith('G')) q = parseFloat(v)*1024*1024*1024;
                                  else if (v.endsWith('M')) q = parseFloat(v)*1024*1024;
                                  else q = parseFloat(v)*1024*1024;
                                  q = parseInt(q)||0;
                                  axios.put('/api/users/'+u.id+'/quota',{quota:q}).then(()=>setSysUsers(sysUsers.map(x=>x.id===u.id?{...x,quota:q}:x))).catch(err=>alert(err.response?.data?.error||'Hata'));
                               }} 
                               style={{fontSize:'0.75rem',padding:'4px 8px',width:'140px'}}/>
                        <button className="btn btn-ghost" style={{padding:'4px 8px',fontSize:'0.65rem'}} onClick={()=>{axios.get('/api/users/'+u.id+'/usage').then(r=>{const pct=r.data.quota>0?Math.round(r.data.used/r.data.quota*100):0;alert(u.username+': '+formatSize(r.data.used)+(r.data.quota>0?' / '+formatSize(r.data.quota)+' ('+pct+'%)':' ('+t.unlimited+')'))}).catch(()=>{})}}>[STAT]</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>}

              {settingsSection==='calendar'&&<div>
                <h3 style={{fontSize:'1rem',marginBottom:'24px'}}>Calendar Settings</h3>
                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>COUNTRY (Public Holidays)</span>
                  <select className="input" value={calCountry} onChange={e=>{setCalCountry(e.target.value);axios.put('/api/calendar-settings',{country:e.target.value})}} style={{width:'100%',maxWidth:'300px'}}>
                    {countries.map(c=><option key={c.countryCode} value={c.countryCode}>{c.name}</option>)}
                    {!countries.length&&<option value={calCountry}>{calCountry}</option>}
                  </select>
                </div>
                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>VISIBLE LAYERS</span>
                  <div style={{display:'flex',flexDirection:'column',gap:'8px'}}>
                    {[['events','Personal Events','var(--accent)'],['holidays','Public Holidays','#e74c3c'],['birthdays','Contact Birthdays','#e84393']].map(([key,label,color])=>(
                      <label key={key} style={{display:'flex',alignItems:'center',gap:'10px',padding:'10px 14px',borderRadius:'8px',border:'1px solid var(--border)',cursor:'pointer',background:calFilters[key]?'var(--surface-2)':'transparent',transition:'all 0.15s'}}>
                        <input type="checkbox" checked={calFilters[key]} onChange={e=>setCalFilters({...calFilters,[key]:e.target.checked})} style={{accentColor:color}}/>
                        <span style={{width:'10px',height:'10px',borderRadius:'50%',background:color,display:'inline-block'}}/>
                        <span style={{fontSize:'0.82rem'}}>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>}

              {settingsSection==='webdav'&&(()=>{
                const host = window.location.hostname;
                const proto = window.location.protocol === 'https:' ? 'https' : 'http';
                const davBase = window.location.origin + '/dav';
                const copyUrl = (url) => { 
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).catch(()=>{});
                  } else {
                    const ta = document.createElement('textarea');
                    ta.value = url;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    try { document.execCommand('copy'); } catch(err) {}
                    document.body.removeChild(ta);
                  }
                };
                return <div>
                <h3 style={{fontSize:'1rem',marginBottom:'6px'}}>WebDAV / DAVx5</h3>
                <p style={{fontSize:'0.72rem',color:'var(--text-dim)',marginBottom:'24px'}}>Connect mobile devices and desktop apps to sync files, contacts, and calendars.</p>

                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>SERVER HOST</span>
                  <div style={{padding:'12px 14px',borderRadius:'8px',border:'1px solid var(--border)',background:'var(--surface)',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                    <code style={{fontSize:'0.85rem',fontFamily:'var(--font-mono)',color:'var(--accent)'}}>{host}</code>
                    <span style={{fontSize:'0.65rem',color:'var(--text-dim)',background:'var(--surface-2)',padding:'2px 8px',borderRadius:'10px'}}>{proto.toUpperCase()}</span>
                  </div>
                </div>

                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>ENDPOINTS</span>
                  <div style={{display:'flex',flexDirection:'column',gap:'10px'}}>
                    {[['WebDAV (Files)',davBase],['DAVx5 (Contacts & Calendar)',window.location.origin+'/cdav/']].map(([label,url])=>(
                      <div key={label} style={{padding:'12px 14px',borderRadius:'8px',border:'1px solid var(--border)',background:'var(--surface)',display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px'}}>
                        <div style={{flex:1,minWidth:0}}>
                          <span style={{fontSize:'0.65rem',color:'var(--text-dim)',display:'block',marginBottom:'4px',fontWeight:600}}>{label.toUpperCase()}</span>
                          <code style={{fontSize:'0.8rem',fontFamily:'var(--font-mono)',wordBreak:'break-all'}}>{url}</code>
                        </div>
                        <button className="btn btn-ghost" onClick={()=>copyUrl(url)} style={{flexShrink:0,fontSize:'0.7rem',padding:'6px 10px'}}>Copy</button>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{marginBottom:'24px'}}>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>DAVx5 (ANDROID) KURULUM REHBERİ</span>
                  <div style={{padding:'14px',borderRadius:'8px',border:'1px solid var(--border)',background:'var(--surface)'}}>
                    <ol style={{fontSize:'0.78rem',color:'var(--text-dim)',paddingLeft:'16px',lineHeight:'2.2'}}>
                      <li>DAVx5'i açın → sağ alttaki <strong style={{color:'var(--text)'}}>+</strong> butonuna basın</li>
                      <li><strong style={{color:'var(--text)'}}>Login with URL and user name</strong> seçeneğini seçin</li>
                      <li>Base URL: <code style={{color:'var(--accent)',fontFamily:'var(--font-mono)',cursor:'pointer',background:'var(--surface-2)',padding:'2px 6px',borderRadius:'4px'}} onClick={()=>copyUrl(window.location.origin+'/cdav/')}>{window.location.origin+'/cdav/'}</code> <span style={{fontSize:'0.65rem'}}>(tıklayınca kopyalanır)</span></li>
                      <li>User name: <strong style={{color:'var(--text)'}}>{session?.user?.username || 'admin'}</strong></li>
                      <li>Password: StorageBerry şifreniz</li>
                      <li><strong style={{color:'var(--text)'}}>StorageBerry Calendar</strong> ve <strong style={{color:'var(--text)'}}>StorageBerry Contacts</strong> seçin</li>
                    </ol>
                    <div style={{marginTop:'10px',padding:'10px',borderRadius:'6px',background:'var(--accent)11',border:'1px solid var(--accent)33',fontSize:'0.72rem',color:'var(--accent)'}}>
                      ⚠️ Cloudflare Tunnel kullanıyorsanız, Base URL olarak Cloudflare domain adresinizi kullanın (örn: https://berry.example.com/cdav/)
                    </div>
                  </div>
                </div>

                <div>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>CREDENTIALS</span>
                  <div style={{padding:'12px',borderRadius:'8px',border:'1px solid var(--border)',background:'var(--surface-2)',fontSize:'0.8rem',color:'var(--text-dim)'}}>
                    WebDAV login bilgileri, <strong style={{color:'var(--text)'}}>StorageBerry hesabınızla aynıdır.</strong> Sisteme giriş yaparken kullandığınız kullanıcı adı ve şifrenizi kullanabilirsiniz.
                  </div>
                </div>
              </div>;})()}

              {settingsSection==='storage'&&<div>
                <h3 style={{fontSize:'1rem',marginBottom:'24px'}}>Storage</h3>
                {storageInfo&&<>
                  <div style={{marginBottom:'24px'}}>
                    <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'12px',fontWeight:600}}>DISK USAGE</span>
                    <div style={{padding:'16px',borderRadius:0,border:'1px solid var(--border)',background:'var(--surface)'}}>
                      <div style={{display:'flex',justifyContent:'space-between',fontSize:'0.82rem',marginBottom:'8px'}}>
                        <span>{t.used}: <strong>{formatSize(storageInfo.used)}</strong></span>
                        <span style={{color:'var(--text-dim)'}}>{storageInfo.quota > 0 ? `Limit: ${formatSize(storageInfo.quota)}` : `${t.free}: ${formatSize(storageInfo.free)}`}</span>
                      </div>
                      <div style={{height:'8px',background:'var(--surface-2)',borderRadius:0,overflow:'hidden'}}>
                        <div style={{height:'100%',width:storageInfo.quota > 0 ? Math.min((storageInfo.used/storageInfo.quota)*100,100)+'%' : Math.min((storageInfo.used/(storageInfo.used+storageInfo.free))*100,100)+'%',background:storageInfo.used/(storageInfo.quota>0?storageInfo.quota:(storageInfo.used+storageInfo.free))>0.9?'var(--danger)':'var(--accent)',borderRadius:0,transition:'width 0.3s'}}/>
                      </div>
                    </div>
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:'12px',marginBottom:'24px'}}>
                    {[['Total Files',storageInfo.totalFiles],['Contacts',storageInfo.totalContacts],['Events',storageInfo.totalEvents]].map(([label,value])=>(
                      <div key={label} style={{padding:'16px',borderRadius:'8px',border:'1px solid var(--border)',textAlign:'center',background:'var(--surface)'}}>
                        <div style={{fontSize:'1.5rem',fontWeight:700,color:'var(--accent)'}}>{value}</div>
                        <div style={{fontSize:'0.7rem',color:'var(--text-dim)',marginTop:'4px'}}>{label}</div>
                      </div>
                    ))}
                  </div>
                </>}
                {!storageInfo&&<div className="empty-state">Loading storage info...</div>}
                <div>
                  <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>DATA PATH</span>
                  <code style={{fontSize:'0.78rem',fontFamily:'var(--font-mono)',padding:'10px 14px',borderRadius:'8px',border:'1px solid var(--border)',display:'block',background:'var(--surface)',wordBreak:'break-all'}}>server/data/storage/</code>
                </div>
              </div>}

              {settingsSection==='about'&&<div>
                <h3 style={{fontSize:'1rem',marginBottom:'24px'}}>About StorageBerry</h3>
                <div style={{padding:'24px',borderRadius:'12px',border:'1px solid var(--border)',background:'var(--surface)',textAlign:'center',marginBottom:'24px'}}>
                  <HardDrive size={36} color="var(--accent)" style={{marginBottom:'12px'}}/>
                  <h2 style={{fontSize:'1.2rem',fontWeight:700,marginBottom:'4px'}}>StorageBerry</h2>
                  <p style={{fontSize:'0.78rem',color:'var(--text-dim)'}}>Self-Hosted Cloud Platform</p>
                  <div style={{display:'inline-block',padding:'4px 12px',borderRadius:'20px',background:'var(--surface-2)',fontSize:'0.7rem',marginTop:'8px',fontFamily:'var(--font-mono)'}}>v3.0.0</div>
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:'10px'}}>
                  {[['File Storage','WebDAV-compatible cloud storage with folder support'],['Contacts','CardDAV-synced contacts with detailed metadata'],['Calendar','CalDAV calendar with public holidays & birthdays'],['DAVx5 Sync','Full mobile sync via CalDAV/CardDAV protocols'],['File Preview','In-browser preview for images, videos, audio, text & more']].map(([title,desc])=>(
                    <div key={title} style={{padding:'12px 14px',borderRadius:'8px',border:'1px solid var(--border)',background:'var(--surface)'}}>
                      <span style={{fontSize:'0.82rem',fontWeight:600,display:'block',marginBottom:'2px'}}>{title}</span>
                      <span style={{fontSize:'0.72rem',color:'var(--text-dim)'}}>{desc}</span>
                    </div>
                  ))}
                </div>
              </div>}

            </div>
          </div>}
        </section>
      </main>

      <input type="file" ref={fileRef} onChange={handleUpload} style={{display:'none'}}/>
      <input type="file" ref={folderRef} onChange={handleUpload} style={{display:'none'}} webkitdirectory="true"/>

      <AnimatePresence>
        {preview&&<div className="modal-overlay" onClick={()=>setPreview(null)}>
          <motion.div className="modal-content" onClick={e=>e.stopPropagation()} initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:12}} transition={{duration:0.15}} style={{maxWidth:getFileType(preview.name,preview.mimetype)==='pdf'||getFileType(preview.name,preview.mimetype)==='video'?'720px':'560px'}}>
            {/* Header */}
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'16px 20px',borderBottom:'1px solid var(--border)'}}>
              <div style={{display:'flex',alignItems:'center',gap:'10px',minWidth:0}}>
                <span style={{fontSize:'0.6rem',fontFamily:'var(--font-mono)',color:'var(--accent)',padding:'2px 6px',border:'1px solid var(--accent)',textTransform:'uppercase',fontWeight:700,flexShrink:0}}>{(preview.name||'').split('.').pop()}</span>
                <span style={{fontSize:'0.85rem',fontWeight:600,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{preview.name}</span>
              </div>
              <X size={18} onClick={()=>setPreview(null)} style={{cursor:'pointer',color:'var(--text-dim)',flexShrink:0}}/>
            </div>
            {/* Content */}
            <div style={{padding:'16px 20px'}}>{renderPreviewContent()}</div>
            {/* Footer */}
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'12px 20px',borderTop:'1px solid var(--border)',gap:'8px'}}>
              <span style={{fontSize:'0.7rem',color:'var(--text-muted)',fontFamily:'var(--font-mono)'}}>{formatSize(preview.size)}</span>
              <div style={{display:'flex',gap:'6px'}}>
                <button className="btn" onClick={()=>{const a=document.createElement('a');a.href=previewUrl(preview.path);a.download=preview.name;a.click()}}><Download size={14}/> {t.save}</button>
                <button className="btn btn-ghost" onClick={()=>shareItem(preview.name, false, preview.path)}><Share2 size={14}/></button>
                <button className="btn btn-ghost" onClick={()=>setRenameTarget(preview)}><Pencil size={14}/></button>
                <button className="btn btn-ghost" style={{color:'var(--danger)',borderColor:'var(--danger)'}} onClick={()=>toTrash(preview.path)}><Trash2 size={14}/></button>
              </div>
            </div>
          </motion.div>
        </div>}
      </AnimatePresence>

      <AnimatePresence>
        {contactPreview&&<div className="modal-overlay" onClick={()=>{setContactPreview(null);setEditContact(null)}}>
          <motion.div className="modal-content" onClick={e=>e.stopPropagation()} initial={{opacity:0,scale:0.97}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.97}} transition={{duration:0.12}} style={{maxWidth:'420px'}}>
            <div className="modal-header">
              <h4>{editContact ? 'Edit Contact' : contactPreview.name}</h4>
              <div style={{display:'flex',gap:'8px',alignItems:'center'}}>
                {!editContact && <Pencil size={16} onClick={()=>setEditContact({...contactPreview})} style={{cursor:'pointer',color:'var(--text-dim)'}}/>}
                <X size={18} onClick={()=>{setContactPreview(null);setEditContact(null)}} style={{cursor:'pointer',color:'var(--text-dim)'}}/>
              </div>
            </div>
            {editContact ? (
              <div style={{display:'flex',flexDirection:'column',gap:'10px',marginBottom:'20px'}}>
                {[['name','Full Name'],['phone','Phone'],['email','Email'],['birthday','Birthday',true],['organization','Organization'],['title','Job Title'],['address','Address'],['note','Notes']].map(([key,label,isDate])=>(
                  <div key={key}>
                    <span style={{fontSize:'0.65rem',color:'var(--text-dim)',display:'block',marginBottom:'3px'}}>{label.toUpperCase()}</span>
                    <input className="input" type={isDate?'date':'text'} value={editContact[key]||''} onChange={e=>setEditContact({...editContact,[key]:e.target.value})} style={{width:'100%'}}/>
                  </div>
                ))}
                <div className="modal-actions" style={{marginTop:'4px'}}>
                  <button className="btn" onClick={async()=>{
                    await axios.put('/api/contacts/'+editContact.id, editContact);
                    setContactPreview(editContact);
                    setEditContact(null);
                    fetchContacts();
                  }}><Save size={14}/> Save</button>
                  <button className="btn btn-ghost" onClick={()=>setEditContact(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div style={{display:'flex',flexDirection:'column',gap:'12px',marginBottom:'20px'}}>
                {[['phone','PHONE'],['email','EMAIL'],['birthday','BIRTHDAY'],['organization','ORGANIZATION'],['title','JOB TITLE'],['address','ADDRESS'],['note','NOTES']].map(([key,label])=>
                  contactPreview[key] ? <div key={key}><span style={{fontSize:'0.65rem',color:'var(--text-dim)',display:'block',marginBottom:'2px'}}>{label}</span><span style={{fontSize:'0.85rem',whiteSpace:'pre-wrap'}}>{contactPreview[key]}</span></div> : null
                )}
                {!contactPreview.phone&&!contactPreview.email&&!contactPreview.birthday&&!contactPreview.organization&&<div className="empty-state" style={{padding:'16px 0'}}>No details. Tap the pencil to add info.</div>}
                <div className="modal-actions">
                  <button className="btn btn-ghost" style={{color:'var(--danger)',borderColor:'var(--danger)'}} onClick={()=>{axios.delete('/api/contacts/'+contactPreview.id).then(()=>{setContactPreview(null);fetchContacts()})}}><Trash2 size={14}/> Delete</button>
                </div>
              </div>
            )}
          </motion.div>
        </div>}
      </AnimatePresence>

      {/* Rename Modal */}
      <AnimatePresence>
        {renameTarget&&<div className="modal-overlay" onClick={()=>setRenameTarget(null)}>
          <motion.div className="modal-content" onClick={e=>e.stopPropagation()} initial={{opacity:0,scale:0.97}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.97}} transition={{duration:0.12}} style={{maxWidth:'400px'}}>
            <div className="modal-header"><h4>{t.rename}</h4><X size={18} onClick={()=>setRenameTarget(null)} style={{cursor:'pointer',color:'var(--text-dim)'}}/></div>
            <p style={{fontSize:'0.75rem',color:'var(--text-dim)',marginBottom:'16px'}}>{t.enterNewName}</p>
            <input className="input" value={renameValue} onChange={e=>setRenameValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleRename()}} style={{width:'100%',marginBottom:'16px'}} autoFocus/>
            <div className="modal-actions">
              <button className="btn" onClick={handleRename}><Save size={14}/> {t.save}</button>
              <button className="btn btn-ghost" onClick={()=>setRenameTarget(null)}>{t.cancel}</button>
            </div>
          </motion.div>
        </div>}
      </AnimatePresence>

      {/* Create Folder Modal */}
      <AnimatePresence>
        {mkdirOpen&&<div className="modal-overlay" onClick={()=>setMkdirOpen(false)}>
          <motion.div className="modal-content" onClick={e=>e.stopPropagation()} initial={{opacity:0,scale:0.97}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.97}} transition={{duration:0.12}} style={{maxWidth:'400px'}}>
            <div className="modal-header"><h4>{t.newFolder}</h4><X size={18} onClick={()=>setMkdirOpen(false)} style={{cursor:'pointer',color:'var(--text-dim)'}}/></div>
            <input className="input" placeholder={t.folderName} value={mkdirName} onChange={e=>setMkdirName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')handleMkdir()}} style={{width:'100%',marginBottom:'16px'}} autoFocus/>
            <div className="modal-actions">
              <button className="btn" onClick={handleMkdir}><FolderPlus size={14}/> {t.newFolder}</button>
              <button className="btn btn-ghost" onClick={()=>setMkdirOpen(false)}>{t.cancel}</button>
            </div>
          </motion.div>
        </div>}
      </AnimatePresence>

      <nav className="mobile-nav">
        <div className={'mobile-nav-item'+(tab==='dashboard'?' active':'')} onClick={()=>setTab('dashboard')}><Home size={20}/><span>{t.dashboard}</span></div>
        <div className={'mobile-nav-item'+(tab==='files'?' active':'')} onClick={()=>setTab('files')}><LayoutGrid size={20}/><span>{t.files}</span></div>
        <div className={'mobile-nav-item'+(tab==='notes'?' active':'')} onClick={()=>setTab('notes')}><StickyNote size={20}/><span>{t.notesTab}</span></div>
        <div className={'mobile-nav-item'+(tab==='calendar'?' active':'')} onClick={()=>setTab('calendar')}><Calendar size={20}/><span>{t.calendar}</span></div>
        <div className={'mobile-nav-item'+(tab==='settings'?' active':'')} onClick={()=>setTab('settings')}><Settings size={20}/><span>{t.settings}</span></div>
      </nav>
    </div>
  );
};

export default App;
