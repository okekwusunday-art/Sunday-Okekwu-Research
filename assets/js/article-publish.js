(() => {
 const form=document.getElementById('articleForm'); if(!form)return;
 const $=id=>document.getElementById(id);
 let current='';
 const safeUrl=value=>{if(!value)return '';try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
 const required=['articleTitle','articleAuthor','articleSummary','articleBody'];
 form.addEventListener('submit',e=>{
  e.preventDefault();
  const d={title:$('articleTitle').value.trim(),author:$('articleAuthor').value.trim(),summary:$('articleSummary').value.trim(),body:$('articleBody').value.trim(),bookTitle:$('relatedBookTitle').value.trim(),bookAuthor:$('relatedBookAuthor').value.trim(),bookDescription:$('relatedBookDescription').value.trim(),bookCover:safeUrl($('relatedBookCover').value.trim()),bookPrice:$('relatedBookPrice').value.trim(),bookCurrency:$('relatedBookCurrency').value,bookBuy:safeUrl($('relatedBookBuy').value.trim())};
  if(required.some(id=>!$(id).value.trim())){$('articleStatus').textContent='Complete the article title, author, introduction and article text.';return;}
  const hasBook=!!(d.bookTitle||d.bookDescription||d.bookBuy||d.bookCover||d.bookPrice);
  if(hasBook&&(!d.bookTitle||!d.bookDescription||!d.bookBuy)){$('articleStatus').textContent='For a related book, provide its title, relevance description and valid purchase link.';return;}
  if(hasBook&&!safeUrl($('relatedBookBuy').value.trim())){$('articleStatus').textContent='The book purchase link must be a valid HTTP or HTTPS URL.';return;}
  const url=new URL('research-article.html',window.location.href);
  Object.entries(d).forEach(([k,v])=>{if(v!==''&&v!=null)url.searchParams.set(k,String(v));});
  current=url.href;
  $('generatedArticleUrl').textContent=current;$('copyArticleLink').disabled=false;$('openArticleLink').href=current;$('openArticleLink').setAttribute('aria-disabled','false');
  const preview=$('articlePreview');preview.replaceChildren();
  const h=document.createElement('h3');h.textContent=d.title;preview.appendChild(h);
  const p=document.createElement('p');p.textContent=d.summary;preview.appendChild(p);
  if(hasBook){const b=document.createElement('p');b.textContent='Related book: '+d.bookTitle;preview.appendChild(b);}
  $('articleStatus').textContent=hasBook?'Article link generated with a related book recommendation inside the article.':'Article link generated without a book recommendation.';
 });
 $('copyArticleLink').addEventListener('click',async()=>{if(!current)return;try{await navigator.clipboard.writeText(current);$('articleStatus').textContent='Article link copied.'}catch{$('articleStatus').textContent='Copy was blocked by your browser. Select and copy the link above.'}});
})();