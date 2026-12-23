(() => {
 const list=document.querySelector('.book-list');if(!list)return;
 const card=p=>{
  const article=document.createElement('article');article.className='book-card';
  const label=document.createElement('small');label.textContent=p.type==='book'?'GKE PUBLICATION':'RESEARCH ARTICLE';article.appendChild(label);
  const title=document.createElement('h3');title.textContent=p.title||'Untitled publication';article.appendChild(title);
  const summary=document.createElement('p');summary.textContent=p.summary||'';article.appendChild(summary);
  const author=document.createElement('p');author.textContent=p.author?'By '+p.author:'';article.appendChild(author);
  const link=document.createElement('a');link.className='text-link';link.href='/publication.html?id='+encodeURIComponent(p.id);link.textContent=p.type==='book'?'View book page →':'Read article →';article.appendChild(link);
  return article;
 };
 fetch('/api/publications',{headers:{accept:'application/json'}}).then(r=>{if(!r.ok)throw Error('Publications service unavailable');return r.json();}).then(data=>{
  const records=Array.isArray(data.publications)?data.publications:[];
  if(!records.length)return;
  const heading=document.createElement('h2');heading.textContent='Recently published on Global Knowledge Exchange';
  const section=document.createElement('section');section.className='gke-published-catalogue';section.appendChild(heading);
  const grid=document.createElement('div');grid.className='book-list';records.forEach(p=>grid.appendChild(card(p)));section.appendChild(grid);
  list.parentNode.insertBefore(section,list);
 }).catch(()=>{});
})();