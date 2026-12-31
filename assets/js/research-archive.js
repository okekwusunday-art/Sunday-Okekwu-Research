(() => {
 const root=document.getElementById('published-archive');
 if(!root)return;
 const dimensions=[
  {id:'household-financial-configuration',label:'Household Financial Configuration',terms:['household financial configuration','household finance','family finance','family financial','household budget','personal finance','financial planning','income protection','emergency fund','household income','family budget','debt management','savings plan']},
  {id:'childrens-education-funding',label:"Children's Education Funding",terms:['children education','child education','education funding','education finance','school fees','tuition','education cost','education costs','education planning','student funding','scholarship','human capital']},
  {id:'investment-wealth-creation',label:'Investment & Wealth Creation',terms:['investment','investing','wealth creation','wealth accumulation','portfolio','asset allocation','capital allocation','compounding','financial markets','real return','investment return','productive investment']},
  {id:'risk-management-retirement',label:'Risk Management & Retirement',terms:['risk management','insurance','retirement','pension','annuity','risk transfer','protection gap','income continuity','longevity','life cover','life insurance','health insurance','financial resilience']},
  {id:'public-finance-development',label:'Public Finance & Development',terms:['public finance','public expenditure','government revenue','fiscal policy','fiscal capacity','taxation','tax revenue','public debt','budget deficit','debt sustainability','public investment','development finance','macroeconomic']},
  {id:'african-productive-transformation',label:'African Productive Transformation',terms:['africa','african','industrialisation','industrialization','manufacturing','productive capacity','value chain','value chains','trade policy','international trade','export','imports','import substitution','industrial finance','economic transformation','productive assets']}
 ];
 const selected=new URLSearchParams(location.search).get('dimension')||'';
 const activeDimension=dimensions.find(d=>d.id===selected);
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
  const note=document.createElement('p');note.className='research-filter-status';note.textContent=activeDimension?'Showing articles associated with '+activeDimension.label+'.':'The complete published archive is displayed below. Select a subject to narrow the list.';
  nav.after(note);
 }
 function card(a,index,total){
  const article=document.createElement('article');article.className='research-card';
  const stable=String(a.id||a.slug||index).replace(/[^a-zA-Z0-9_-]/g,'-');article.id='research-'+stable;
  const nav=document.createElement('div');nav.className='archive-reading-navigation';
  const back=document.createElement('a');back.href='/research.html#published-archive';back.textContent='← Back to complete research archive';nav.append(back);
  article.append(nav);
  const date=document.createElement('small');
  const rawDate=a.originalDate||a.publishedAt||a.createdAt||'';
  const parsedDate=rawDate?new Date(rawDate):null;
  date.textContent=(parsedDate&&!Number.isNaN(parsedDate.getTime())?parsedDate.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):rawDate)+(a.author?' · '+a.author:'');
  const title=document.createElement('h3');
  const publicPath=(a.sourcePlatform==='wordpress.com'||a.sourcePlatform==='wordpress')&&a.slug?'/research-archive/'+encodeURIComponent(a.slug):(a.slug?'/research-archive/'+encodeURIComponent(a.slug):(typeof a.url==='string'&&/^https?:\/\//i.test(a.url)?a.url:''));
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
    for(const next of remaining){
     if(!Array.isArray(next.articles))throw new Error('A page of the archive could not be read.');
     articles.push(...next.articles);
    }
   }
   addFilters();
   const uniqueArticles=[...new Map(articles.map((a,i)=>[String(a.id||a.slug||('row-'+i)),a])).values()];
   const visible=activeDimension?uniqueArticles.filter(a=>articleDimensions(a).includes(activeDimension.id)):uniqueArticles;
   root.replaceChildren();
   const count=document.createElement('p');count.className='archive-result-count';
   count.textContent='Displaying '+visible.length+' of '+uniqueArticles.length+' published research articles. Every article title links to its permanent GKE article page.';
   root.append(count);
   visible.forEach((a,i)=>root.append(card(a,i,visible.length)));
   if(!visible.length){const p=document.createElement('p');p.textContent='No published articles are currently classified under this subject. Select All research to view the full archive.';root.append(p);}
   root.removeAttribute('aria-busy');
  }catch(error){
   root.replaceChildren();const message=document.createElement('p');message.className='archive-load-error';message.textContent='The research archive could not be displayed. '+error.message+' Please refresh the page.';
   root.append(message);root.removeAttribute('aria-busy');
  }
 }
 load();
})();