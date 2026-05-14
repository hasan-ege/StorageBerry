import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { Rss, Plus, RefreshCw, Star, BookOpen, ChevronLeft, ExternalLink, Trash2, Search, X, FileUp, FileDown, Settings, Check, Eye, EyeOff, Inbox, Filter } from 'lucide-react';

const formatDate = (d) => { if (!d) return ''; try { return new Date(d).toLocaleDateString('tr-TR', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }); } catch(e) { return d; } };

const stripHtml = (html) => { if (!html) return ''; return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 200); };

export default function FreshRSS({ lang }) {
  const t = lang === 'en' ? {
    feeds:'Feeds', articles:'Articles', addFeed:'Add Feed', url:'Feed URL', category:'Category', refresh:'Refresh', refreshAll:'Refresh All',
    starred:'Starred', unread:'Unread', all:'All', markAllRead:'Mark All Read', search:'Search articles...', noFeeds:'No feeds yet. Add your first RSS feed!',
    noArticles:'No articles', settings:'Settings', theme:'Theme', customCss:'Custom CSS', importOpml:'Import OPML', exportOpml:'Export OPML',
    delete:'Delete', cancel:'Cancel', save:'Save', add:'Add', openOriginal:'Open Original', back:'Back', readMore:'Read More',
    totalFeeds:'Feeds', totalArticles:'Articles', unreadCount:'Unread', starredCount:'Starred', layout:'Layout', list:'List', card:'Card',
    feedAdded:'Feed added!', refreshing:'Refreshing...', general:'General', cssPlaceholder:'/* Your custom CSS here */'
  } : {
    feeds:'Beslemeler', articles:'Makaleler', addFeed:'Besleme Ekle', url:'Besleme URL', category:'Kategori', refresh:'Yenile', refreshAll:'Tümünü Yenile',
    starred:'Yıldızlı', unread:'Okunmamış', all:'Tümü', markAllRead:'Tümünü Okundu İşaretle', search:'Makale ara...', noFeeds:'Henüz besleme yok. İlk RSS beslemenizi ekleyin!',
    noArticles:'Makale yok', settings:'Ayarlar', theme:'Tema', customCss:'Özel CSS', importOpml:'OPML İçe Aktar', exportOpml:'OPML Dışa Aktar',
    delete:'Sil', cancel:'İptal', save:'Kaydet', add:'Ekle', openOriginal:'Orijinali Aç', back:'Geri', readMore:'Devamını Oku',
    totalFeeds:'Besleme', totalArticles:'Makale', unreadCount:'Okunmamış', starredCount:'Yıldızlı', layout:'Düzen', list:'Liste', card:'Kart',
    feedAdded:'Besleme eklendi!', refreshing:'Yenileniyor...', general:'Genel', cssPlaceholder:'/* Özel CSS kodunuz buraya */'
  };

  const [feeds, setFeeds] = useState([]);
  const [articles, setArticles] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedFeed, setSelectedFeed] = useState(null);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [filter, setFilter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [showAddFeed, setShowAddFeed] = useState(false);
  const [newFeedUrl, setNewFeedUrl] = useState('');
  const [newFeedCat, setNewFeedCat] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [themes, setThemes] = useState([]);
  const [rssSettings, setRssSettings] = useState({ theme: 'default', customCss: '', layout: 'list' });
  const [themeCss, setThemeCss] = useState('');
  const opmlRef = useRef(null);

  const fetchStats = useCallback(async () => {
    try { const r = await axios.get('/api/freshrss/stats'); setStats(r.data); } catch(e) {}
  }, []);

  const fetchFeeds = useCallback(async () => {
    try { const r = await axios.get('/api/freshrss/feeds'); setFeeds(r.data); } catch(e) {}
  }, []);

  const fetchArticles = useCallback(async (feedId, f, sq) => {
    try {
      const params = new URLSearchParams();
      if (feedId) params.append('feedId', feedId);
      if (f === 'unread') params.append('unread', 'true');
      if (f === 'starred') params.append('starred', 'true');
      if (sq) params.append('search', sq);
      params.append('limit', '100');
      const r = await axios.get('/api/freshrss/articles?' + params.toString());
      setArticles(r.data.articles || []);
    } catch(e) {}
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const [s, th] = await Promise.all([axios.get('/api/freshrss/settings'), axios.get('/api/freshrss/themes')]);
      setRssSettings(s.data);
      setThemes(th.data);
      if (s.data.theme) {
        try { const css = await axios.get('/api/freshrss/themes/' + s.data.theme + '/css'); setThemeCss(css.data); } catch(e) { setThemeCss(''); }
      }
    } catch(e) {}
  }, []);

  useEffect(() => { fetchFeeds(); fetchStats(); fetchSettings(); }, [fetchFeeds, fetchStats, fetchSettings]);
  useEffect(() => { fetchArticles(selectedFeed, filter, searchQ); }, [selectedFeed, filter, searchQ, fetchArticles]);

  const addFeed = async () => {
    if (!newFeedUrl.trim()) return;
    setLoading(true);
    try {
      await axios.post('/api/freshrss/feeds', { url: newFeedUrl, category: newFeedCat || t.general });
      setNewFeedUrl(''); setNewFeedCat(''); setShowAddFeed(false);
      fetchFeeds(); fetchStats(); fetchArticles(selectedFeed, filter, searchQ);
    } catch(e) { alert(e.response?.data?.error || 'Error'); }
    setLoading(false);
  };

  const deleteFeed = async (id) => {
    if (!confirm(t.delete + '?')) return;
    await axios.delete('/api/freshrss/feeds/' + id);
    if (selectedFeed === id) setSelectedFeed(null);
    fetchFeeds(); fetchStats(); fetchArticles(null, filter, searchQ);
  };

  const refreshFeed = async (id) => {
    setLoading(true);
    try { await axios.post('/api/freshrss/feeds/' + id + '/refresh'); fetchArticles(selectedFeed, filter, searchQ); fetchStats(); } catch(e) {}
    setLoading(false);
  };

  const refreshAll = async () => {
    setLoading(true);
    try { await axios.post('/api/freshrss/refresh-all'); fetchFeeds(); fetchArticles(selectedFeed, filter, searchQ); fetchStats(); } catch(e) {}
    setLoading(false);
  };

  const markRead = async (art) => {
    await axios.put('/api/freshrss/articles/' + art.id + '/read', { read: true });
    setArticles(prev => prev.map(a => a.id === art.id ? { ...a, read: true } : a));
    fetchStats();
  };

  const toggleStar = async (art, e) => {
    if (e) e.stopPropagation();
    const r = await axios.put('/api/freshrss/articles/' + art.id + '/star', { starred: !art.starred });
    setArticles(prev => prev.map(a => a.id === art.id ? { ...a, starred: r.data.starred } : a));
    if (selectedArticle?.id === art.id) setSelectedArticle({ ...selectedArticle, starred: r.data.starred });
    fetchStats();
  };

  const markAllRead = async () => {
    await axios.post('/api/freshrss/mark-all-read', { feedId: selectedFeed || undefined });
    fetchArticles(selectedFeed, filter, searchQ); fetchStats();
  };

  const openArticle = (art) => { markRead(art); setSelectedArticle(art); };

  const saveSettings = async (updates) => {
    const newS = { ...rssSettings, ...updates };
    setRssSettings(newS);
    await axios.put('/api/freshrss/settings', updates);
    if (updates.theme) {
      try { const css = await axios.get('/api/freshrss/themes/' + updates.theme + '/css'); setThemeCss(css.data); } catch(e) { setThemeCss(''); }
    }
  };

  const exportOpml = () => { window.open('/api/freshrss/export-opml?token=' + JSON.parse(sessionStorage.getItem('session'))?.token, '_blank'); };

  const importOpml = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const text = await f.text();
    try { const r = await axios.post('/api/freshrss/import-opml', { opml: text }); alert(`${r.data.imported} feeds imported`); fetchFeeds(); fetchStats(); } catch(err) { alert(err.response?.data?.error || 'Error'); }
    e.target.value = '';
  };

  const themeClass = 'theme-' + (rssSettings.theme || 'default');
  const categories = [...new Set(feeds.map(f => f.category || t.general))];

  // ── Article Reader View ──
  if (selectedArticle) {
    return (
      <div className={`rss-container ${themeClass}`} style={{height:'100%',overflow:'auto'}}>
        <style>{themeCss}{rssSettings.customCss||''}</style>
        {rssSettings.theme === 'nothing' && <NothingDecorations />}
        <div className="rss-article-reader">
          <div style={{marginBottom:'16px'}}>
            <button className="btn btn-ghost" onClick={() => setSelectedArticle(null)} style={{fontSize:'0.78rem'}}><ChevronLeft size={14}/> {t.back}</button>
          </div>
          <div className="article-header">
            <h1>{selectedArticle.title}</h1>
            <div className="meta-row">
              {selectedArticle.feed && <span className="feed-badge">{selectedArticle.feed.title}</span>}
              <span>{selectedArticle.author}</span>
              <span>{formatDate(selectedArticle.pubDate)}</span>
              <Star size={16} className={`star-btn ${selectedArticle.starred?'active':''}`} style={{cursor:'pointer',fill:selectedArticle.starred?'currentColor':'none'}} onClick={(e)=>toggleStar(selectedArticle,e)}/>
              {selectedArticle.link && <a href={selectedArticle.link} target="_blank" rel="noopener noreferrer" style={{display:'flex',alignItems:'center',gap:'4px',fontSize:'0.72rem',color:'var(--accent)'}}><ExternalLink size={12}/> {t.openOriginal}</a>}
            </div>
          </div>
          <div className="article-body" dangerouslySetInnerHTML={{__html: selectedArticle.content || selectedArticle.summary || '<p>No content</p>'}} />
        </div>
      </div>
    );
  }

  // ── Settings View ──
  if (showSettings) {
    return (
      <div className={`rss-container ${themeClass}`} style={{height:'100%',overflow:'auto',padding:'24px'}}>
        <style>{themeCss}{rssSettings.customCss||''}</style>
        <div style={{maxWidth:'640px'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'24px'}}>
            <h3 style={{fontSize:'1rem',margin:0}}><Settings size={18} style={{verticalAlign:'middle',marginRight:'8px'}}/>{t.settings}</h3>
            <button className="btn btn-ghost" onClick={()=>setShowSettings(false)}><ChevronLeft size={14}/> {t.back}</button>
          </div>
          {/* Theme */}
          <div style={{marginBottom:'24px'}}>
            <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.theme.toUpperCase()}</span>
            <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
              {themes.map(th=>(
                <div key={th.id} onClick={()=>saveSettings({theme:th.id})} style={{padding:'14px 18px',borderRadius:'8px',border:rssSettings.theme===th.id?'2px solid var(--accent)':'1px solid var(--border)',cursor:'pointer',background:rssSettings.theme===th.id?'var(--surface-2)':'transparent',minWidth:'140px',transition:'all 0.15s'}}>
                  <div style={{fontWeight:600,fontSize:'0.85rem',marginBottom:'4px'}}>{th.name}</div>
                  <div style={{fontSize:'0.68rem',color:'var(--text-dim)'}}>{th.description?.substring(0,60)}</div>
                  {rssSettings.theme===th.id&&<Check size={14} style={{color:'var(--accent)',marginTop:'6px'}}/>}
                </div>
              ))}
            </div>
          </div>
          {/* Custom CSS */}
          <div style={{marginBottom:'24px'}}>
            <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.customCss.toUpperCase()}</span>
            <textarea className="input" value={rssSettings.customCss||''} onChange={e=>setRssSettings({...rssSettings,customCss:e.target.value})} placeholder={t.cssPlaceholder} style={{width:'100%',minHeight:'150px',fontFamily:'var(--font-mono)',fontSize:'0.78rem',resize:'vertical'}}/>
            <button className="btn" style={{marginTop:'8px'}} onClick={()=>saveSettings({customCss:rssSettings.customCss})}>{t.save}</button>
          </div>
          {/* Layout */}
          <div style={{marginBottom:'24px'}}>
            <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>{t.layout.toUpperCase()}</span>
            <div style={{display:'flex',gap:'8px'}}>
              {['list','card'].map(l=>(
                <button key={l} className={`btn ${rssSettings.layout===l?'':'btn-ghost'}`} onClick={()=>saveSettings({layout:l})}>{l==='list'?t.list:t.card}</button>
              ))}
            </div>
          </div>
          {/* OPML */}
          <div>
            <span style={{fontSize:'0.75rem',color:'var(--text-dim)',display:'block',marginBottom:'8px',fontWeight:600}}>OPML</span>
            <div style={{display:'flex',gap:'8px'}}>
              <button className="btn btn-ghost" onClick={()=>opmlRef.current?.click()}><FileUp size={14}/> {t.importOpml}</button>
              <button className="btn btn-ghost" onClick={exportOpml}><FileDown size={14}/> {t.exportOpml}</button>
              <input type="file" ref={opmlRef} accept=".opml,.xml" style={{display:'none'}} onChange={importOpml}/>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Main RSS View ──
  return (
    <div className={`rss-container ${themeClass}`} style={{display:'flex',height:'100%',overflow:'hidden',position:'relative'}}>
      <style>{themeCss}{rssSettings.customCss||''}</style>
      {rssSettings.theme === 'nothing' && <NothingDecorations />}

      {/* Sidebar - Feeds */}
      <div className="rss-feed-list" style={{width:'260px',flexShrink:0,overflowY:'auto',background:'var(--surface)',position:'relative',zIndex:1}}>
        {/* Stats Bar */}
        {stats && <div style={{padding:'14px 16px',borderBottom:'1px solid var(--border)',display:'grid',gridTemplateColumns:'1fr 1fr',gap:'6px'}}>
          {[[t.unreadCount,stats.unreadCount,'var(--accent)'],[t.starredCount,stats.starredCount,'#f39c12']].map(([label,val,color])=>(
            <div key={label} style={{textAlign:'center',padding:'8px',borderRadius:'6px',background:'var(--surface-2)'}}>
              <div style={{fontSize:'1.1rem',fontWeight:700,color}}>{val}</div>
              <div style={{fontSize:'0.6rem',color:'var(--text-muted)'}}>{label}</div>
            </div>
          ))}
        </div>}

        {/* Actions */}
        <div style={{padding:'10px 12px',borderBottom:'1px solid var(--border)',display:'flex',gap:'4px',flexWrap:'wrap'}}>
          <button className="btn btn-ghost" style={{flex:1,fontSize:'0.68rem',padding:'6px'}} onClick={()=>setShowAddFeed(!showAddFeed)}><Plus size={12}/></button>
          <button className="btn btn-ghost" style={{flex:1,fontSize:'0.68rem',padding:'6px'}} onClick={refreshAll} disabled={loading}><RefreshCw size={12} className={loading?'spin':''}/></button>
          <button className="btn btn-ghost" style={{flex:1,fontSize:'0.68rem',padding:'6px'}} onClick={()=>setShowSettings(true)}><Settings size={12}/></button>
        </div>

        {/* Add Feed Form */}
        {showAddFeed && <div className="rss-add-feed" style={{padding:'12px',borderBottom:'1px solid var(--border)'}}>
          <input className="input" placeholder={t.url} value={newFeedUrl} onChange={e=>setNewFeedUrl(e.target.value)} style={{width:'100%',marginBottom:'6px',fontSize:'0.75rem'}} onKeyDown={e=>{if(e.key==='Enter')addFeed()}}/>
          <input className="input" placeholder={t.category} value={newFeedCat} onChange={e=>setNewFeedCat(e.target.value)} style={{width:'100%',marginBottom:'6px',fontSize:'0.75rem'}}/>
          <div style={{display:'flex',gap:'6px'}}>
            <button className="btn" style={{flex:1,fontSize:'0.72rem'}} onClick={addFeed} disabled={loading}>{t.add}</button>
            <button className="btn btn-ghost" style={{fontSize:'0.72rem'}} onClick={()=>setShowAddFeed(false)}>{t.cancel}</button>
          </div>
        </div>}

        {/* Filter Tabs */}
        <div style={{display:'flex',borderBottom:'1px solid var(--border)'}}>
          {[['all',t.all,Inbox],['unread',t.unread,EyeOff],['starred',t.starred,Star]].map(([key,label,Icon])=>(
            <div key={key} onClick={()=>{setFilter(key);setSelectedFeed(null)}} style={{flex:1,padding:'8px',textAlign:'center',cursor:'pointer',fontSize:'0.68rem',fontWeight:filter===key?600:400,color:filter===key?'var(--accent)':'var(--text-dim)',borderBottom:filter===key?'2px solid var(--accent)':'2px solid transparent',transition:'all 0.15s',display:'flex',alignItems:'center',justifyContent:'center',gap:'4px'}}>
              <Icon size={12}/>{label}
            </div>
          ))}
        </div>

        {/* Feed List */}
        <div style={{overflowY:'auto',flex:1}}>
          <div className={`rss-feed-item ${!selectedFeed?'active':''}`} onClick={()=>setSelectedFeed(null)} style={{padding:'10px 16px',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid var(--border)'}}>
            <span style={{fontSize:'0.78rem',fontWeight:600}}>{t.all}</span>
            {stats && <span className="feed-unread-badge">{stats.unreadCount}</span>}
          </div>
          {categories.map(cat => (
            <div key={cat}>
              <div className="rss-category-header">{cat}</div>
              {feeds.filter(f=>(f.category||t.general)===cat).map(feed=>(
                <div key={feed.id} className={`rss-feed-item ${selectedFeed===feed.id?'active':''}`} onClick={()=>setSelectedFeed(feed.id)} style={{padding:'10px 16px',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px'}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:'0.78rem',fontWeight:500,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{feed.title}</div>
                    {feed.lastError && <div style={{fontSize:'0.6rem',color:'var(--danger)'}}>⚠ Error</div>}
                  </div>
                  <div style={{display:'flex',alignItems:'center',gap:'4px',flexShrink:0}}>
                    {stats?.feedStats?.find(s=>s.id===feed.id)?.unread > 0 && <span className="feed-unread-badge">{stats.feedStats.find(s=>s.id===feed.id).unread}</span>}
                    <Trash2 size={11} style={{cursor:'pointer',color:'var(--text-muted)',opacity:0.5}} onClick={e=>{e.stopPropagation();deleteFeed(feed.id)}}/>
                  </div>
                </div>
              ))}
            </div>
          ))}
          {!feeds.length && <div className="rss-empty-state" style={{padding:'40px 16px'}}>
            <div className="empty-icon"><Rss size={24} color="var(--text-muted)"/></div>
            <p style={{fontSize:'0.78rem',marginTop:'12px'}}>{t.noFeeds}</p>
          </div>}
        </div>
      </div>

      {/* Main - Articles */}
      <div style={{flex:1,overflowY:'auto',position:'relative',zIndex:1}}>
        {/* Article Toolbar */}
        <div style={{padding:'10px 18px',borderBottom:'1px solid var(--border)',display:'flex',alignItems:'center',gap:'10px',background:'var(--surface)',position:'sticky',top:0,zIndex:2}}>
          <div style={{display:'flex',alignItems:'center',gap:'6px',flex:1,background:'var(--surface-2)',borderRadius:'6px',padding:'4px 10px',border:'1px solid var(--border)'}}>
            <Search size={14} color="var(--text-muted)"/>
            <input className="input" placeholder={t.search} value={searchQ} onChange={e=>setSearchQ(e.target.value)} style={{border:'none',background:'transparent',padding:'2px 0',fontSize:'0.78rem',flex:1}}/>
            {searchQ && <X size={12} style={{cursor:'pointer',color:'var(--text-muted)'}} onClick={()=>setSearchQ('')}/>}
          </div>
          <button className="btn btn-ghost" style={{fontSize:'0.7rem',padding:'6px 10px'}} onClick={markAllRead}><Eye size={12}/> {t.markAllRead}</button>
          {selectedFeed && <button className="btn btn-ghost" style={{fontSize:'0.7rem',padding:'6px 10px'}} onClick={()=>refreshFeed(selectedFeed)}><RefreshCw size={12}/></button>}
        </div>

        {/* Articles List - 3 Column Masonry */}
        <div className="rss-articles-container" style={{ flex: 1, overflowY: 'auto' }}>
          {!articles.length ? (
            <div className="rss-empty-state" style={{ padding: '80px 20px', textAlign: 'center' }}>
              <BookOpen size={48} color="var(--text-muted)" style={{ marginBottom: '16px' }} />
              <p style={{ fontSize: '0.9rem', color: 'var(--text-dim)' }}>{t.noArticles}</p>
            </div>
          ) : (
            <div className="rss-columns">
              {[0, 1, 2].map(colIdx => (
                <div key={colIdx} className="rss-column">
                  {articles.filter((_, idx) => idx % 3 === colIdx).map(art => {
                    const hasImage = !!art.image;
                    return (
                      <div key={art.id} className={`rss-article-card ${art.read ? 'read' : 'unread'}`} onClick={() => openArticle(art)}>
                        <div style={{ width: '100%', overflow: 'hidden', background: 'var(--surface-2)', minHeight: hasImage ? 'auto' : '100px' }}>
                          {hasImage ? (
                            <img src={art.image} className="rss-card-image" alt="" loading="lazy" />
                          ) : (
                            <div style={{ width: '100%', height: '120px', background: `linear-gradient(135deg, var(--accent) 0%, var(--surface) 100%)`, opacity: 0.1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Rss size={32} color="var(--accent)" />
                            </div>
                          )}
                        </div>
                        <div className="rss-card-body">
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                            <h2 className="rss-card-title">{art.title}</h2>
                            <Star 
                              size={18} 
                              style={{ 
                                cursor: 'pointer', 
                                flexShrink: 0, 
                                fill: art.starred ? 'var(--accent)' : 'none', 
                                color: art.starred ? 'var(--accent)' : 'var(--text-muted)',
                                transition: 'all 0.2s'
                              }} 
                              onClick={e => toggleStar(art, e)} 
                            />
                          </div>
                          <p className="rss-card-snippet" style={{ WebkitLineClamp: Math.floor(Math.random() * 3) + 3 }}>
                            {stripHtml(art.summary || art.content)}
                          </p>
                          <div className="rss-card-meta">
                            <span className="rss-badge">{art.feed?.title || 'RSS'}</span>
                            <span className="rss-date">{formatDate(art.pubDate)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function NothingDecorations() {
  return <>
    <div className="nothing-particles">
      {[1,2,3,4,5,6,7,8].map(i=><div key={i} className="nothing-particle"/>)}
    </div>
    <div className="nothing-phone-glow">
      <div className="glyph-strip-1"/><div className="glyph-strip-2"/><div className="glyph-strip-3"/>
    </div>
  </>;
}
