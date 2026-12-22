(() => {
 const form=document.getElementById('bookForm'); if(!form)return;
 const $=id=>document.getElementById(id);
 let currentUrl='';
 const safeUrl=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
 const makeLink=(data)=>{const u=new URL('book.html',window.location.href);Object.entries(data).forEach(([k,v])=>{if(v!==''&&v!=null)u.searchParams.set(k,String(v))});return u.href};
 form.addEventListener('submit',e=>{
  e.preventDefault();
  const data={title:$('bookTitle').value.trim(),author:$('bookAuthor').value.trim(),description:$('bookDescription').value.trim(),cover:safeUrl($('bookCover').value.trim()),price:$('bookPrice').value.trim(),currency:$('bookCurrency').value,format:$('bookFormat').value,buy:safeUrl($('bookBuy').value.trim())};
  if(!data.title||!data.author||!data.description||!data.buy){$('bookStatus').textContent='Complete all required fields and provide a valid purchase URL.';return}
  if(!data.buy){$('bookStatus').textContent='The purchase link must be a valid HTTPS or HTTP URL.';return}
  currentUrl=makeLink(data);$('generatedBookUrl').textContent=currentUrl;$('copyBookLink').disabled=false;$('openBookLink').href=currentUrl;$('openBookLink').setAttribute('aria-disabled','false');
  const preview=$('bookPreview');preview.innerHTML='';
  if(data.cover){const img=document.createElement('img');img.src=data.cover;img.alt='Book cover';img.referrerPolicy='no-referrer';preview.appendChild(img)}
  else{const cover=document.createElement('div');cover.className='book-cover-placeholder';cover.textContent='BOOK COVER';preview.appendChild(cover)}
  const h=document.createElement('h3');h.textContent=data.title;preview.appendChild(h);
  const author=document.createElement('p');author.textContent='By '+data.author+' · '+data.format;preview.appendChild(author);
  const desc=document.createElement('p');desc.textContent=data.description;preview.appendChild(desc);
  const price=document.createElement('p');price.textContent=data.price?data.currency+' '+data.price:'Price shown by seller';preview.appendChild(price);
  const link=document.createElement('a');link.className='button button-gold';link.href=data.buy;link.target='_blank';link.rel='noopener';link.textContent='Get this book';preview.appendChild(link);
  $('bookStatus').textContent='Your share link is ready. Copy it and share it with readers.';
 });
 $('copyBookLink').addEventListener('click',async()=>{if(!currentUrl)return;try{await navigator.clipboard.writeText(currentUrl);$('bookStatus').textContent='Book link copied.'}catch{$('bookStatus').textContent='Copy was blocked by your browser. Select and copy the link above.'}});
})();