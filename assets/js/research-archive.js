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
 const dimensions=[
  {id:'household-financial-configuration',label:'Household Financial Configuration',terms:['household financial configuration','household finance','family finance','family financial','household budget','personal finance','financial planning','income protection','emergency fund','household income','family budget','debt management','savings plan']},
  {id:'childrens-education-funding',label:"Children's Education Funding",terms:['children education','child education','education funding','education finance','school fees','tuition','education cost','education costs','education planning','student funding','scholarship','human capital']},
  {id:'investment-wealth-creation',label:'Investment & Wealth Creation',terms:['investment','investing','wealth creation','wealth accumulation','portfolio','asset allocation','capital allocation','compounding','financial markets','real return','investment return','productive investment']},
  {id:'risk-management-retirement',label:'Risk Management & Retirement',terms:['risk management','insurance','retirement','pension','annuity','risk transfer','protection gap','income continuity','longevity','life cover','life insurance','health insurance','financial resilience']},
  {id:'public-finance-development',label:'Public Finance & Development',terms:['public finance','public expenditure','government revenue','fiscal policy','fiscal capacity','taxation','tax revenue','public debt','budget deficit','debt sustainability','public investment','development finance','macroeconomic']},
  {id:'african-productive-transformation',label:'African Productive Transformation',terms:['africa','african','industrialisation','industrialization','manufacturing','productive capacity','value chain','value chains','trade policy','international trade','export','imports','import substitution','industrial finance','economic transformation','productive assets']}
 ];
 const selectedDimension=new URLSearchParams(window.location.search).get('dimension')||'';
 const knownDimension=dimensions.some(d=>d.id===selectedDimension)?selectedDimension:'';
 function articleDimensions(a){
  const taxonomy=[...(Array.isArray(a.categories)?a.categories:[]),...(Array.isArray(a.tags)?a.tags:[])].join(' ').toLowerCase();
  const raw=new DOMParser().parseFromString(a.content||'','text/html').body.textContent||'';
  const title=String(a.title||'').toLowerCase();
  const excerpt=String(a.excerpt||a.summary||'').toLowerCase();
  const body=(title+' '+excerpt+' '+raw).toLowerCase();
  return dimensions.filter(d=>{
   const explicit=d.terms.some(term=>taxonomy.includes(term));
   if(explicit)return true;
   let score=0;
   for(const term of d.terms){
    const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const re=new RegExp('(^|[^a-z0-9])'+escaped+'([^a-z0-9]|$)','g');
    const titleHits=(title.match(re)||[]).length;
    const excerptHits=(excerpt.match(re)||[]).length;
    const bodyHits=(body.match(re)||[]).length;
    if(titleHits)score+=3;
    if(excerptHits)score+=2;
    if(bodyHits>1)score+=Math.min(bodyHits,3);
   }
   return score>=3;
  }).map(d=>d.id);
 }
 function ensureFilters(){
  if(root.querySelector('.research-dimension-filters'))return;
  const nav=document.createElement('nav');nav.className='research-dimension-filters';nav.setAttribute('aria-label','Filter research by dimension');
  const all=document.createElement('a');all.href='research.html#published-archive';all.textContent='All research';if(!knownDimension)all.setAttribute('aria-current','page');nav.append(all);
  dimensions.forEach(d=>{const link=document.createElement('a');link.href='research.html?dimension='+encodeURIComponent(d.id)+'#published-archive';link.textContent=d.label;if(d.id===knownDimension)link.setAttribute('aria-current','page');nav.append(link);});
  const heading=document.createElement('p');heading.className='research-filter-status';heading.textContent=knownDimension?'Showing research classified under '+dimensions.find(d=>d.id===knownDimension).label+'. Articles may appear in more than one dimension.':'Browse all published research or select one of the six connected dimensions.';
  root.before(nav);nav.after(heading);
 }
 function card(a,index,total){
  const article=document.createElement('article');article.className='research-card';
  const isResearchPage= !/(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i.test([a.slug||'',a.title||'',a.excerpt||''].join(' '));
  const stable=String(a.id||a.slug||index).replace(/[^a-zA-Z0-9_-]/g,'-');article.id='research-'+stable;
  const navigation=document.createElement('div');navigation.className='archive-reading-navigation';
  const back=document.createElement('a');back.href='research.html#published-archive';back.textContent='← Back to Research Library';navigation.append(back);
  article.append(navigation);
  const meta=document.createElement('small');meta.textContent=[a.originalDate||a.publishedAt||a.createdAt,a.author].filter(Boolean).join(' · ');
  const publicPath=a.source==='publication'&&a.id?'/publication.html?id='+encodeURIComponent(a.id):(a.sourcePlatform==='wordpress.com'&&a.slug&&isResearchPage?'/research-archive/'+encodeURIComponent(a.slug):(typeof a.url==='string'&&/^https?:\/\//i.test(a.url)?a.url:''));
  const title=document.createElement('h3');
  if(publicPath){const titleLink=document.createElement('a');titleLink.href=publicPath;titleLink.textContent=a.title||'Untitled research';titleLink.className='archive-article-title';title.append(titleLink);}
  else title.textContent=a.title||'Untitled research';
  const body=document.createElement('div');body.className='published-article-content';
  const raw=new DOMParser().parseFromString(a.content||a.body||'','text/html');
  [...raw.body.childNodes].forEach(n=>body.append(cleanNode(n)));
  article.append(meta,title);
  const assigned=articleDimensions(a);
  if(assigned.length){const tags=document.createElement('div');tags.className='article-dimension-tags';assigned.forEach(id=>{const d=dimensions.find(x=>x.id===id);const link=document.createElement('a');link.href='research.html?dimension='+encodeURIComponent(id)+'#published-archive';link.textContent=d.label;tags.append(link);});article.append(tags);}
  if(!body.textContent.trim()){const p=document.createElement('p');p.textContent=a.excerpt||a.summary||'';article.append(p);}else article.append(body);
  if(publicPath){
   const actions=document.createElement('div');actions.className='archive-publication-actions';
   const read=document.createElement('a');read.className='text-link';read.href=publicPath;read.textContent=a.source==='publication'?'Read full publication →':(a.sourcePlatform==='wordpress.com'&&isResearchPage?'Read GKE research page →':'Open original article →');
   const absoluteUrl=new URL(publicPath,window.location.origin).href;
   const shareLabel=document.createElement('label');shareLabel.className='archive-share-label';shareLabel.textContent='PUBLIC ARTICLE LINK — COPY AND SHARE';
   const shareUrl=document.createElement('a');shareUrl.className='archive-share-url';shareUrl.href=absoluteUrl;shareUrl.textContent=absoluteUrl;shareUrl.target='_blank';shareUrl.rel='noopener noreferrer';shareUrl.setAttribute('aria-label','Open public article link');
   const copy=document.createElement('button');copy.type='button';copy.className='button button-outline archive-copy-link';copy.textContent='Copy article link';
   copy.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(absoluteUrl);copy.textContent='Link copied';}
    catch{const field=document.createElement('textarea');field.value=absoluteUrl;field.setAttribute('readonly','');field.style.position='absolute';field.style.left='-9999px';document.body.append(field);field.select();const ok=document.execCommand('copy');field.remove();copy.textContent=ok?'Link copied':'Select the URL above to copy';}
    window.setTimeout(()=>{copy.textContent='Copy article link';},2500);
   });
   actions.append(read,shareLabel,shareUrl,copy);article.append(actions);
  }
  return {element:article,dimensions:assigned};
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
  ensureFilters();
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
  const allItems=[...articles,...publicationArticles];
  const visibleItems=allItems.filter(item=>!knownDimension||articleDimensions(item).includes(knownDimension));
  visibleItems.forEach((item,index)=>{const built=card(item,index,visibleItems.length);const nav=built.element.querySelector('.archive-reading-navigation');if(nav){if(index>0){const prev=document.createElement('a');prev.href='#research-'+String(visibleItems[index-1].id||visibleItems[index-1].slug||index-1).replace(/[^a-zA-Z0-9_-]/g,'-');prev.textContent='← Previous article';nav.append(prev);}if(index<visibleItems.length-1){const next=document.createElement('a');next.href='#research-'+String(visibleItems[index+1].id||visibleItems[index+1].slug||index+1).replace(/[^a-zA-Z0-9_-]/g,'-');next.textContent='Next article →';nav.append(next);}}root.append(built.element);});
  if(!visibleItems.length){const p=document.createElement('p');p.textContent=knownDimension?'No articles in this archive page are classified under this dimension. Use the page controls to check other archive pages, or select All research.':'No articles are available on this page.';root.append(p);}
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