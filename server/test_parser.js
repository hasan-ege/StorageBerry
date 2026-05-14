const {parseString}=require('xml2js');
const https=require('https');
https.get('https://www.theminimalists.com/feed/',{headers:{'User-Agent':'Mozilla/5.0'}},res=>{
  let d='';
  res.on('data',c=>d+=c);
  res.on('end',()=>{
    parseString(d,{explicitArray:false,trim:true,normalizeTags:true},(err,res)=>{
      const items=res.rss.channel.item;
      const getText=(val)=>{
        if(!val)return'';
        if(typeof val==='string')return val;
        if(Array.isArray(val))return getText(val[0]);
        if(typeof val==='object'){
          let str=val._||'';
          for(const key of Object.keys(val)){
            if(key!=='_'&&key!=='$'){
              const child=val[key];
              if(Array.isArray(child)){
                child.forEach(c=>{
                  const attrs=c&&c.$?Object.entries(c.$).map(([a,v])=>` ${a}="${v}"`).join(''):'';
                  str+=`<${key}${attrs}>${getText(c)}</${key}>`;
                });
              }else{
                const attrs=child&&child.$?Object.entries(child.$).map(([a,v])=>` ${a}="${v}"`).join(''):'';
                str+=`<${key}${attrs}>${getText(child)}</${key}>`;
              }
            }
          }
          return str;
        }
        return String(val);
      };
      console.log('Original typeof:', typeof items[0]['content:encoded']);
      console.log('Parsed length:', getText(items[0]['content:encoded']).length);
    });
  });
});
