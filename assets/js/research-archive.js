(() => {
 const root=document.getElementById('published-archive');
 if(!root)return;
 const PAGE_SIZE=10;
 const dimensions=[
  {id:'household-financial-configuration',label:'Household Financial Configuration',terms:['household financial configuration','household finance','family finance','family financial','household budget','personal finance','financial planning','income protection','emergency fund','household income','family budget','debt management','savings plan']},
  {id:'childrens-education-funding',label:"Children's Education Funding",terms:['children education','child education','education funding','education finance','school fees','tuition','education cost','education costs','education planning','student funding','scholarship','human capital']},
  {id:'investment-wealth-creation',label:'Investment & Wealth Creation',terms:['investment','investing','wealth creation','wealth accumulation','portfolio','asset allocation','capital allocation','compounding','financial markets','real return','investment return','productive investment']},
  {id:'risk-management-retirement',label:'Risk Management & Retirement',terms:['risk management','insurance','retirement','pension','annuity','risk transfer','protection gap','income continuity','longevity','life cover','life insurance','health insurance','financial resilience']},
  {id:'public-finance-development',label:'Public Finance & Development',terms:['public finance','public expenditure','government revenue','fiscal policy','fiscal capacity','taxation','tax revenue','public debt','budget deficit','debt sustainability','public investment','development finance','macroeconomic']},
  {id:'african-productive-transformation',label:'African Productive Transformation',terms:['africa','african','industrialisation','industrialization','manufacturing','productive capacity','value chain','value chains','trade policy','international trade','export','imports','import substitution','industrial finance','economic transformation','productive assets']}
 ];
 const params=new URLSearchParams(location.search);
 const selected=params.get('dimension')||'';
 const activeDimension=dimensions.find(d=>d.id===selected);
 let currentPage=Math.max(1,parseInt(params.get('page')||'1',10)||1);
 let allArticles=[];
 let searchTerm='';
 const text=value=>String(value||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&#8217;|&#8216;/g,"'").replace(/\s+/g,' ').trim();
 const articleDimensions=a=>{
  const categoryNames=a.categories&&typeof a.categories==='object'?Object.values(a.categories).map(v=>typeof v==='string'?v:(v&&v.name)||'').join(' '):'';
  const tagNames=a.tags&&typeof a.tags==='object'?Object.values(a.tags).map(v=>typeof v==='string'?v:(v&&v.name)||'').join(' '):'';
  const haystack=(String(a.title||'')+' '+text(a.excerpt)+' '+categoryNames+' '+tagNames).toLowerCase();
  return dimensions.filter(d=>d.terms.some(term=>haystack.includes(term))).map(d=>d.id);
 };
 function addFilters(){
  if(root.parentElement.querySelector('.research-dimension-filters'))return;
  const nav=document.createElement('nav');nav.className='research-dimension-filters';nav.setAttribute('aria-label','Filter research by subject');
  const add=(href,label,active)=>{const a=document.createElement('a');a.href=href;a.textContent=label;if(active)a.setAttribute('aria-current','page');nav.append(a);};
  add('/research.html#published-archive','All research',!activeDimension);
  dimensions.forEach(d=>add('/research.html?dimension='+encodeURIComponent(d.id)+'#published-archive',d.label,!!activeDimension&&activeDimension.id===d.id));
  root.before(nav);
  const note=document.createElement('p');note.className='research-filter-status';note.textContent=activeDimension?'Showing articles associated with '+activeDimension.label+'.':'Browse all published research or narrow the collection by subject.';
  nav.after(note);
 }
 function card(a,index,total){
  const article=document.createElement('article');article.className='research-card';
  const stable=String(a.id||a.slug||index).replace(/[^a-zA-Z0-9_-]/g,'-');article.id='research-'+stable;
  const date=document.createElement('div');date.className='research-record-meta';
  const rawDate=a.originalDate||a.publishedAt||a.createdAt||'';
  const parsedDate=rawDate?new Date(rawDate):null;
  const dateLabel=(parsedDate&&!Number.isNaN(parsedDate.getTime())?parsedDate.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):rawDate)||'Date not supplied';
  const datePart=document.createElement('span');datePart.textContent=dateLabel;date.append(datePart);
  const typePart=document.createElement('span');typePart.textContent=a.source==='publication'?'GKE research publication':'Research archive';date.append(typePart);
  if(a.author){const authorPart=document.createElement('span');authorPart.textContent=a.author;date.append(authorPart);}
  const title=document.createElement('h3');
  const publicPath=a.source==='publication'?'/publication.html?id='+encodeURIComponent(a.id):((a.sourcePlatform==='wordpress.com'||a.sourcePlatform==='wordpress')&&a.slug?'/research-archive/'+encodeURIComponent(a.slug):(a.slug?'/research-archive/'+encodeURIComponent(a.slug):(typeof a.url==='string'&&/^https?:\/\//i.test(a.url)?a.url:'')));
  if(publicPath){const link=document.createElement('a');link.href=publicPath;link.textContent=a.title||'Untitled research';link.className='archive-article-title';link.setAttribute('aria-label','Read full article: '+(a.title||'Untitled research'));title.append(link);}
  else title.textContent=a.title||'Untitled research';
  const excerpt=document.createElement('p');excerpt.className='archive-article-excerpt';excerpt.textContent=text(a.excerpt||a.summary||'');
  article.append(date,title);
  const assigned=articleDimensions(a);
  if(assigned.length){const tags=document.createElement('div');tags.className='article-dimension-tags';assigned.forEach(id=>{const d=dimensions.find(x=>x.id===id);const link=document.createElement('a');link.href='/research.html?dimension='+encodeURIComponent(id)+'#published-archive';link.textContent=d.label;tags.append(link);});article.append(tags);}
  if(excerpt.textContent)article.append(excerpt);
  if(publicPath){const actions=document.createElement('div');actions.className='archive-publication-actions';const read=document.createElement('a');read.className='text-link';read.href=publicPath;read.textContent='Continue reading →';actions.append(read);article.append(actions);}
  return article;
 }
 function updateAddress(page){
  const next=new URL(location.href);
  if(page>1)next.searchParams.set('page',String(page));else next.searchParams.delete('page');
  history.replaceState({},'',next.pathname+next.search+next.hash);
 }
 function pagination(page,pages,start,end,total){
  const wrap=document.createElement('nav');wrap.className='archive-pagination';wrap.setAttribute('aria-label','Research archive pages');
  const summary=document.createElement('p');summary.className='archive-page-summary';summary.textContent='Showing '+start+'–'+end+' of '+total+' articles · Page '+page+' of '+pages;wrap.append(summary);
  const controls=document.createElement('div');controls.className='archive-page-controls';
  const make=(label,target,disabled,current=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;if(current)b.setAttribute('aria-current','page');b.addEventListener('click',()=>{currentPage=target;render();updateAddress(currentPage);root.scrollIntoView({behavior:'smooth',block:'start'});});controls.append(b);};
  make('← Previous',Math.max(1,page-1),page===1);
  let numbers=[];
  if(pages<=7){numbers=Array.from({length:pages},(_,i)=>i+1);}
  else {numbers=[1];if(page>3)numbers.push('…');for(let n=Math.max(2,page-1);n<=Math.min(pages-1,page+1);n++)numbers.push(n);if(page<pages-2)numbers.push('…');numbers.push(pages);}
  numbers.forEach(n=>{if(n==='…'){const span=document.createElement('span');span.className='archive-page-ellipsis';span.textContent='…';controls.append(span);}else make(String(n),n,false,n===page);});
  make('Next →',Math.min(pages,page+1),page===pages);
  wrap.append(controls);return wrap;
 }
 function render(){
  const dimensioned=activeDimension?allArticles.filter(a=>articleDimensions(a).includes(activeDimension.id)):allArticles;
  const needle=searchTerm.trim().toLowerCase();
  const visible=needle?dimensioned.filter(a=>(String(a.title||'')+' '+text(a.excerpt||a.summary||'')).toLowerCase().includes(needle)):dimensioned;
  const pages=Math.max(1,Math.ceil(visible.length/PAGE_SIZE));
  currentPage=Math.min(Math.max(1,currentPage),pages);
  const start=visible.length?(currentPage-1)*PAGE_SIZE:0;
  const slice=visible.slice(start,start+PAGE_SIZE);
  root.replaceChildren();
  const count=document.createElement('p');count.className='archive-result-count';
  count.textContent=visible.length+' published research articles'+(activeDimension?' in '+activeDimension.label:'')+(needle?' matching your search':'')+'. Each title opens its permanent GKE article page.';
  root.append(count);
  const search=document.createElement('div');search.className='archive-search';
  const label=document.createElement('label');label.htmlFor='research-archive-search';label.textContent='Find a research article';
  const input=document.createElement('input');input.type='search';input.id='research-archive-search';input.placeholder='Search titles and summaries…';input.value=searchTerm;input.autocomplete='off';
  input.addEventListener('input',()=>{searchTerm=input.value;currentPage=1;render();updateAddress(1);const fresh=root.querySelector('#research-archive-search');if(fresh){fresh.focus();fresh.setSelectionRange(searchTerm.length,searchTerm.length);}});
  search.append(label,input);root.append(search);
  if(!visible.length){const p=document.createElement('p');p.className='archive-empty-state';p.textContent='No articles match this search. Try another keyword or select All research.';root.append(p);return;}
  const records=document.createElement('div');records.className='research-record-list';slice.forEach((a,i)=>records.append(card(a,start+i,visible.length)));root.append(records);
  root.append(pagination(currentPage,pages,start+1,Math.min(start+PAGE_SIZE,visible.length),visible.length));
 }
 async function getPage(page){
  const response=await fetch('/api/articles?page='+page+'&per_page=100&view=cards',{headers:{accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw new Error('The archive service returned '+response.status+'.');
  return response.json();
 }
 async function load(){
  root.setAttribute('aria-busy','true');root.replaceChildren();
  const loading=document.createElement('p');loading.textContent='Loading the published research archive…';root.append(loading);
  try{
   const first=await getPage(1);
   if(!Array.isArray(first.articles))throw new Error(first.error||'The archive returned an invalid response.');
   const articles=first.articles.slice();
   const pageSize=Math.max(1,Number(first.perPage||100));
   const pages=Math.max(1,Number(first.totalPages||Math.ceil(Number(first.total||first.articles.length)/pageSize)));
   if(pages>1){
    const remaining=await Promise.all(Array.from({length:pages-1},(_,i)=>getPage(i+2)));
    for(const next of remaining){if(!Array.isArray(next.articles))throw new Error('A page of the archive could not be read.');articles.push(...next.articles);}
   }
   let gkeCreatedArticles=[];
   try{
    const response=await fetch('/api/publications',{headers:{accept:'application/json'},cache:'no-store'});
    if(response.ok){
     const data=await response.json();
     gkeCreatedArticles=(Array.isArray(data.publications)?data.publications:[])
      .filter(p=>p.type==='article'&&p.status==='published')
      .map(p=>({id:p.id,slug:p.slug,title:p.title,author:p.author,excerpt:p.summary||'',summary:p.summary||'',content:p.body||'',originalDate:p.publishedAt||p.createdAt||'',publishedAt:p.publishedAt||'',status:p.status,source:'publication',sourcePlatform:'gke'}));
    }
   }catch(error){console.warn('GKE-created publication list could not be loaded.',error);}
   allArticles=[...new Map([...articles,...gkeCreatedArticles].map((a,i)=>[String(a.source==='publication'?'publication-'+a.id:(a.id||a.slug||('row-'+i))),a])).values()];
   addFilters();render();root.removeAttribute('aria-busy');
  }catch(error){
   root.replaceChildren();const message=document.createElement('p');message.className='archive-load-error';message.textContent='The research archive could not be displayed. '+error.message+' Please refresh the page.';
   root.append(message);root.removeAttribute('aria-busy');
  }
 }
 load();
})();