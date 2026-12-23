(() => {
 const form=document.getElementById('bookForm'); if(!form)return;
 const $=id=>document.getElementById(id);
 let currentUrl='';
 const safeUrl=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
 const token=()=>$('ownerToken')?.value.trim()||'';
 const request=async(path,options={})=>{
  const response=await fetch(path,{...options,headers:{'content-type':'application/json','x-owner-token':token(),...(options.headers||{})}});
  const data=await response.json().catch(()=>({error:'The server returned an unreadable response.'}));
  if(!response.ok)throw Error(data.error||('Request failed ('+response.status+').'));
  return data;
 };
 const linkFor=data=>new URL(data.url||('/publication.html?id='+encodeURIComponent(data.id)),window.location.origin).href;
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const data={title:$('bookTitle').value.trim(),author:$('bookAuthor').value.trim(),summary:$('bookDescription').value.trim(),coverUrl:safeUrl($('bookCover').value.trim()),price:$('bookPrice').value.trim(),currency:$('bookCurrency').value,format:$('bookFormat').value,purchaseUrl:safeUrl($('bookBuy').value.trim()),status:$('publicationStatus')?.value||'draft'};
  if(!data.title||!data.author||!data.summary||!data.purchaseUrl){$('bookStatus').textContent='Complete the title, author, description and a valid purchase link.';return;}
  if(!token()){$('bookStatus').textContent='Enter the private owner token above before saving. The token is not stored by this page.';return;}
  const button=form.querySelector('[type="submit"]');button.disabled=true;button.textContent='Saving publication…';
  try{
   const saved=await request('/api/publications',{method:'POST',body:JSON.stringify({type:'book',...data,body:data.summary})});
   currentUrl=linkFor(saved);$('generatedBookUrl').textContent=currentUrl;$('copyBookLink').disabled=false;$('openBookLink').href=currentUrl;$('openBookLink').setAttribute('aria-disabled','false');
   const preview=$('bookPreview');preview.replaceChildren();
   if(data.coverUrl){const img=document.createElement('img');img.src=data.coverUrl;img.alt='Book cover';img.referrerPolicy='no-referrer';preview.appendChild(img);}
   else{const cover=document.createElement('div');cover.className='book-cover-placeholder';cover.textContent='BOOK COVER';preview.appendChild(cover);}
   const h=document.createElement('h3');h.textContent=data.title;preview.appendChild(h);
   const p=document.createElement('p');p.textContent='By '+data.author+' · '+data.format;preview.appendChild(p);
   const desc=document.createElement('p');desc.textContent=data.summary;preview.appendChild(desc);
   const price=document.createElement('p');price.textContent=data.price?data.currency+' '+data.price:'Price shown by seller';preview.appendChild(price);
   const a=document.createElement('a');a.className='button button-gold';a.href=data.purchaseUrl;a.target='_blank';a.rel='noopener';a.textContent='Get this book';preview.appendChild(a);
   $('bookStatus').textContent='Saved permanently as '+saved.status+'. Public link: '+currentUrl;
  }catch(error){$('bookStatus').textContent='Save failed: '+error.message;}
  finally{button.disabled=false;button.textContent='Save book to publishing centre';}
 });
 $('copyBookLink')?.addEventListener('click',async()=>{if(!currentUrl)return;try{await navigator.clipboard.writeText(currentUrl);$('bookStatus').textContent='Publication link copied.'}catch{$('bookStatus').textContent='Copy was blocked. Select and copy the link above.'}});
 const load=$('loadOwnerPublications');
 if(load)load.addEventListener('click',async()=>{
  if(!token()){$('ownerStatus').textContent='Enter the private owner token first.';return;}
  load.disabled=true;$('ownerStatus').textContent='Loading saved publications…';
  try{
   const data=await request('/api/publications');const list=$('ownerPublicationList');list.replaceChildren();
   (data.publications||[]).forEach(item=>{const row=document.createElement('p');const a=document.createElement('a');a.href='/publication.html?id='+encodeURIComponent(item.id);a.textContent=item.title+' ('+item.type+', '+item.status+')';row.appendChild(a);list.appendChild(row);});
   $('ownerStatus').textContent='Loaded '+(data.publications||[]).length+' saved publications.';
  }catch(error){$('ownerStatus').textContent='Could not load saved publications: '+error.message;}
  finally{load.disabled=false;}
 });
})();