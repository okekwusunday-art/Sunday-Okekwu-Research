(() => {
 const form=document.getElementById('articleForm'); if(!form)return;
 const $=id=>document.getElementById(id);
 let current='';
 const safeUrl=value=>{if(!value)return '';try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
 const token=()=>$('ownerToken')?.value.trim()||'';
 const request=async(path,options={})=>{
  const response=await fetch(path,{...options,headers:{'content-type':'application/json','x-owner-token':token(),...(options.headers||{})}});
  const data=await response.json().catch(()=>({error:'The server returned an unreadable response.'}));
  if(!response.ok)throw Error(data.error||('Request failed ('+response.status+').'));
  return data;
 };
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const d={title:$('articleTitle').value.trim(),author:$('articleAuthor').value.trim(),summary:$('articleSummary').value.trim(),body:$('articleBody').value.trim(),relatedBookTitle:$('relatedBookTitle').value.trim(),relatedBookAuthor:$('relatedBookAuthor').value.trim(),relatedBookNote:$('relatedBookDescription').value.trim(),relatedBookCoverUrl:safeUrl($('relatedBookCover').value.trim()),relatedBookPrice:$('relatedBookPrice').value.trim(),relatedBookCurrency:$('relatedBookCurrency').value,relatedBookPurchaseUrl:safeUrl($('relatedBookBuy').value.trim()),status:$('publicationStatus')?.value||'draft'};
  if(!d.title||!d.author||!d.summary||!d.body){$('articleStatus').textContent='Complete the article title, author, introduction and full article text.';return;}
  const hasBook=!!(d.relatedBookTitle||d.relatedBookNote||d.relatedBookPurchaseUrl||d.relatedBookCoverUrl||d.relatedBookPrice);
  if(hasBook&&(!d.relatedBookTitle||!d.relatedBookNote||!d.relatedBookPurchaseUrl)){$('articleStatus').textContent='For a related book, provide its title, relevance note and valid purchase link.';return;}
  if(!token()){$('articleStatus').textContent='Enter the private owner token above before saving. The token is not stored by this page.';return;}
  const button=form.querySelector('[type="submit"]');button.disabled=true;button.textContent='Saving article…';
  try{
   const saved=await request('/api/publications',{method:'POST',body:JSON.stringify({type:'article',...d})});
   current=new URL(saved.url||('/publication.html?id='+encodeURIComponent(saved.id)),window.location.origin).href;
   $('generatedArticleUrl').textContent=current;$('copyArticleLink').disabled=false;$('openArticleLink').href=current;$('openArticleLink').setAttribute('aria-disabled','false');
   const preview=$('articlePreview');preview.replaceChildren();
   const h=document.createElement('h3');h.textContent=d.title;preview.appendChild(h);
   const p=document.createElement('p');p.textContent=d.summary;preview.appendChild(p);
   if(hasBook){const b=document.createElement('p');b.textContent='Related book: '+d.relatedBookTitle;preview.appendChild(b);}
   $('articleStatus').textContent='Saved permanently as '+saved.status+'. Public link: '+current;
  }catch(error){$('articleStatus').textContent='Save failed: '+error.message;}
  finally{button.disabled=false;button.textContent='Save article to publishing centre';}
 });
 $('copyArticleLink')?.addEventListener('click',async()=>{if(!current)return;try{await navigator.clipboard.writeText(current);$('articleStatus').textContent='Article link copied.'}catch{$('articleStatus').textContent='Copy was blocked. Select and copy the link above.'}});
})();