(() => {
 const root=document.getElementById('published-archive');
 if(!root)return;
 const allowed=new Set(['P','BR','H1','H2','H3','H4','UL','OL','LI','BLOCKQUOTE','STRONG','B','EM','I','U','A','PRE','CODE','TABLE','THEAD','TBODY','TR','TH','TD','HR','FIGURE','FIGCAPTION','IMG']);
 function cleanNode(node){
  if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent||'');
  if(node.nodeType!==Node.ELEMENT_NODE)return document.createDocumentFragment();
  const tag=node.tagName;
  if(!allowed.has(tag)){const frag=document.createDocumentFragment();[...node.childNodes].forEach(n=>frag.append(cleanNode(n)));return frag;}
  const el=document.createElement(tag.toLowerCase());
  if(tag==='A'){
   const href=node.getAttribute('href')||'';
   if(/^https?:\/\//i.test(href)||href.startsWith('/')){el.setAttribute('href',href);el.setAttribute('rel','noopener noreferrer');}
  }
  if(tag==='IMG'){
   const src=node.getAttribute('src')||'';
   if(/^https:\/\//i.test(src)){el.setAttribute('src',src);el.setAttribute('loading','lazy');el.setAttribute('alt',node.getAttribute('alt')||'');}
   else return document.createDocumentFragment();
  }else [...node.childNodes].forEach(n=>el.append(cleanNode(n)));
  return el;
 }
 function card(a){
  const article=document.createElement('article');article.className='research-card';
  const meta=document.createElement('small');meta.textContent=[a.originalDate,a.author].filter(Boolean).join(' · ');
  const title=document.createElement('h3');title.textContent=a.title||'Untitled research';
  const body=document.createElement('div');body.className='published-article-content';
  const raw=new DOMParser().parseFromString(a.content||'','text/html');
  [...raw.body.childNodes].forEach(n=>body.append(cleanNode(n)));
  article.append(meta,title);
  if(!body.textContent.trim()){const p=document.createElement('p');p.textContent=a.excerpt||'';article.append(p);}else article.append(body);
  const publicPath=a.source==='publication'&&a.id?'/publication.html?id='+encodeURIComponent(a.id):(typeof a.url==='string'&&/^https?:\\/\\//i.test(a.url)?a.url:'');
  if(publicPath){
   const actions=document.createElement('div');actions.className='archive-publication-actions';
   const read=document.createElement('a');read.className='text-link';read.href=publicPath;read.target='_blank';read.rel='noopener noreferrer';read.textContent=a.source==='publication'?'Read full publication →':'Open original article →';
   const copy=document.createElement('button');copy.type='button';copy.className='button button-outline archive-copy-link';copy.textContent='Copy article link';
   copy.addEventListener('click',async()=>{
    const absoluteUrl=new URL(publicPath,window.location.origin).href;
    try{await navigator.clipboard.writeText(absoluteUrl);copy.textContent='Link copied';}
    catch{const field=document.createElement('textarea');field.value=absoluteUrl;field.setAttribute('readonly','');field.style.position='absolute';field.style.left='-9999px';document.body.append(field);field.select();const ok=document.execCommand('copy');field.remove();copy.textContent=ok?'Link copied':'Copy unavailable';}
    window.setTimeout(()=>{copy.textContent='Copy article link';},2200);
   });
   const urlLabel=document.createElement('small');urlLabel.className='archive-public-url';urlLabel.textContent=new URL(publicPath,window.location.origin).href;
   actions.append(read,copy,urlLabel);article.append(actions);
  }
  return article;
 }
 async function getJson(path){
  const response=await fetch(path,{headers:{accept:'application/json'}});
  if(!response.ok)throw Error('Archive service unavailable ('+response.status+').');
  return response.json();
 }
 async function loadPage(page=1){
  root.setAttribute('aria-busy','true');
  const old=root.querySelector('.archive-controls');
  if(old)old.remove();
  let data;
  try{data=await getJson('/api/articles?page='+page+'&per_page=20');}
  catch(error){root.replaceChildren();const p=document.createElement('p');p.textContent=error.message;root.append(p);root.removeAttribute('aria-busy');return;}
  const articles=Array.isArray(data.articles)?data.articles:[];
  let publicationArticles=[];
  if(page===1){
   try{
    const pubs=await getJson('/api/publications');
    publicationArticles=(pubs.publications||[]).filter(p=>p.type==='article').map(p=>({id:p.id,source:'publication',title:p.title,author:p.author,originalDate:p.publishedAt||p.createdAt,content:p.body||'',excerpt:p.summary||''}));
   }catch{}
  }
  root.replaceChildren();
  const info=document.createElement('p');info.className='archive-result-count';
  if(data.scope==='wordpress-public-fallback'){
   info.textContent='Showing '+(articles.length?((page-1)*data.perPage+1):0)+'–'+((page-1)*data.perPage+articles.length)+' of '+data.archiveTotal+' legacy WordPress posts. These are displayed read-only; full database import remains pending.';
  }else info.textContent=articles.length+' archived research record(s) loaded from the GKE database.';
  root.append(info);
  [...articles,...publicationArticles].forEach(item=>root.append(card(item)));
  if(!articles.length&&!publicationArticles.length){const p=document.createElement('p');p.textContent='No articles are available on this page.';root.append(p);}
  if(data.scope==='wordpress-public-fallback'&&data.totalPages>1){
   const controls=document.createElement('div');controls.className='archive-controls';
   const previous=document.createElement('button');previous.type='button';previous.className='button button-outline';previous.textContent='← Previous';previous.disabled=page<=1;previous.addEventListener('click',()=>loadPage(page-1));
   const next=document.createElement('button');next.type='button';next.className='button button-outline';next.textContent='Next →';next.disabled=page>=data.totalPages;next.addEventListener('click',()=>loadPage(page+1));
   const pageLabel=document.createElement('span');pageLabel.textContent='Page '+page+' of '+data.totalPages;
   controls.append(previous,pageLabel,next);root.append(controls);
  }
  root.removeAttribute('aria-busy');
 }
 loadPage(1);
})();