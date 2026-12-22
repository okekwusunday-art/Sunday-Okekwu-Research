(() => {
 const p=new URLSearchParams(location.search), get=k=>p.get(k)||'';
 const title=get('title'),author=get('author'),summary=get('summary'),body=get('body');
 document.title=(title||'Research Article')+' | Global Knowledge Exchange';
 document.getElementById('articleTitle').textContent=title||'Research article';
 document.getElementById('articleByline').textContent=author?'By '+author:'';
 document.getElementById('articleSummary').textContent=summary;
 const article=document.getElementById('articleContent');
 // Preserve plain-text paragraph and heading breaks safely; do not interpret submitted HTML.
 body.split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean).forEach(block=>{
  const lines=block.split('\n').map(s=>s.trim()).filter(Boolean);
  if(lines.length===1&&/^#{1,3}\s/.test(lines[0])){const level=Math.min(3,(lines[0].match(/^#+/)[0].length));const h=document.createElement('h'+level);h.textContent=lines[0].replace(/^#{1,3}\s*/,'');article.appendChild(h);}
  else{lines.forEach(line=>{const para=document.createElement('p');para.textContent=line;article.appendChild(para);});}
 });
 const bookTitle=get('bookTitle'),bookDescription=get('bookDescription'),bookBuy=get('bookBuy');
 const panel=document.getElementById('relatedBook');
 if(bookTitle&&bookDescription&&/^https?:\/\//i.test(bookBuy)){
  panel.hidden=false;
  const kicker=document.createElement('p');kicker.className='eyebrow';kicker.textContent='RELATED READING';
  const heading=document.createElement('h2');heading.textContent=bookTitle;
  const byline=document.createElement('p');byline.className='related-book-author';byline.textContent=get('bookAuthor')?'By '+get('bookAuthor'):'';
  const desc=document.createElement('p');desc.textContent=bookDescription;
  if(get('bookCover')&&/^https?:\/\//i.test(get('bookCover'))){const img=document.createElement('img');img.src=get('bookCover');img.alt='Cover of '+bookTitle;img.loading='lazy';panel.appendChild(img);}
  const price=document.createElement('p');price.className='related-book-price';price.textContent=get('bookPrice')?get('bookCurrency')+' '+get('bookPrice'):'';
  const link=document.createElement('a');link.className='button button-gold';link.href=bookBuy;link.target='_blank';link.rel='noopener noreferrer';link.textContent='View / buy this book';
  const note=document.createElement('small');note.textContent='This publication is suggested because it develops a subject related to the article. Purchase is completed through the linked seller.';
  panel.append(kicker,heading,byline,desc,price,link,note);
 }
})();