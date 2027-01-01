(() => {
 const root=document.getElementById('gke-publication-register');if(!root)return;
 const card=p=>{
  const article=document.createElement('article');article.className='gke-publication-card';
  const label=document.createElement('small');label.textContent=p.type==='book'?'GKE BOOK':'GKE RESEARCH ARTICLE';article.appendChild(label);
  const title=document.createElement('h3');title.textContent=p.title||'Untitled publication';article.appendChild(title);
  const summary=document.createElement('p');summary.textContent=p.summary||'Publication record available.';article.appendChild(summary);
  const meta=document.createElement('p');meta.textContent='By '+(p.author||'Author not stated')+(p.publishedAt?' · '+new Date(p.publishedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'');article.appendChild(meta);
  const link=document.createElement('a');link.href='/publication.html?id='+encodeURIComponent(p.id);link.textContent='Open publication record →';article.appendChild(link);
  return article;
 };
 fetch('/api/publications',{headers:{accept:'application/json'}}).then(r=>{if(!r.ok)throw Error('The publication register is temporarily unavailable.');return r.json();}).then(data=>{
  const records=Array.isArray(data.publications)?data.publications:[];
  if(!records.length){root.innerHTML='<p class="notice">No GKE publication records are currently available in this register. Browse the Research Library for the preserved research archive.</p>';return;}
  const grid=document.createElement('div');grid.className='gke-publication-grid';records.forEach(p=>grid.appendChild(card(p)));root.replaceChildren(grid);
 }).catch(()=>{root.innerHTML='<p class="notice">The GKE publication register could not be loaded. The Research Library remains available.</p>';});
})();
