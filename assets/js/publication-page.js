(() => {
 const $ = id => document.getElementById(id);
 const params = new URLSearchParams(location.search);
 const id = params.get("id");
 const safeLink = value => { try { const u = new URL(value); return ["https:","http:"].includes(u.protocol) ? u.href : ""; } catch { return ""; } };
 const addText = (parent, tag, text, className) => { if (!text) return; const el=document.createElement(tag); el.textContent=text; if(className)el.className=className; parent.appendChild(el); };
 async function load() {
  if (!id) throw new Error("This publication link is incomplete.");
  const response = await fetch("/api/publications?id=" + encodeURIComponent(id), {headers:{"accept":"application/json"}});
  const data = await response.json();
  if (!response.ok || !data.publication) throw new Error(data.error || "This publication is not available.");
  const p=data.publication;
  document.title=p.title+" | Global Knowledge Exchange";
  const canonicalUrl = new URL("/publication?id=" + encodeURIComponent(p.id), location.origin).href;
  const setMeta = (name, value, property = false) => {
   const selector = property ? 'meta[property="' + name + '"]' : 'meta[name="' + name + '"]';
   let meta = document.head.querySelector(selector);
   if (!meta) { meta = document.createElement("meta"); meta.setAttribute(property ? "property" : "name", name); document.head.appendChild(meta); }
   meta.setAttribute("content", String(value || "").slice(0, 500));
  };
  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
  canonical.href = canonicalUrl;
  const isPublished = p.status === "published";
  setMeta("robots", isPublished ? "index, follow, max-image-preview:large" : "noindex, nofollow");
  setMeta("description", p.summary || (p.type === "book" ? "Book publication by " : "Independent research article by ") + (p.author || "Global Knowledge Exchange") + ".");
  setMeta("og:type", p.type === "book" ? "book" : "article", true);
  setMeta("og:title", p.title + " | Global Knowledge Exchange", true);
  setMeta("og:description", p.summary || "", true);
  setMeta("og:url", canonicalUrl, true);
  const priorSchema = document.head.querySelector('script[data-gke-publication-schema]');
  if (priorSchema) priorSchema.remove();
  if (isPublished) {
   const schema = document.createElement("script");
   schema.type = "application/ld+json";
   schema.dataset.gkePublicationSchema = "true";
   const structured = {
    "@context": "https://schema.org",
    "@type": p.type === "book" ? "Book" : "Article",
    "name": p.title,
    "headline": p.title,
    "description": p.summary || "",
    "url": canonicalUrl,
    "author": p.author ? {"@type":"Person","name":p.author} : undefined,
    "publisher": {"@type":"Organization","name":"Global Knowledge Exchange","url":location.origin},
    "datePublished": p.publishedAt || undefined,
    "image": p.coverUrl || undefined
   };
   schema.textContent = JSON.stringify(structured);
   document.head.appendChild(schema);
  }
  $("kind").textContent=p.type==="book"?"BOOK & PUBLICATION":"INDEPENDENT RESEARCH ARTICLE";
  $("title").textContent=p.title;
  $("byline").textContent=p.author?"By "+p.author:"";
  $("summary").textContent=p.summary||"";
  if(p.coverUrl){const url=safeLink(p.coverUrl);if(url){const img=document.createElement("img");img.src=url;img.alt="Cover of "+p.title;img.loading="lazy";img.referrerPolicy="no-referrer";img.style.maxWidth="240px";$("cover").appendChild(img);}}
  if(p.type==="article"){
   const article=$("body");
   String(p.body||"").split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean).forEach(block=>{
    const lines=block.split("\n").map(s=>s.trim()).filter(Boolean);
    if(lines.length===1 && /^#{1,3}\s/.test(lines[0])) addText(article,"h"+Math.min(3,lines[0].match(/^#+/)[0].length),lines[0].replace(/^#{1,3}\s*/,""));
    else lines.forEach(line=>addText(article,"p",line));
   });
  } else {
   addText($("body"),"p",p.format?"Format: "+p.format:"");
   addText($("body"),"p",p.price?"Price: "+p.currency+" "+p.price:"Price is shown by the seller or distributor.");
   const url=safeLink(p.purchaseUrl);
   if(url){const a=document.createElement("a");a.className="button button-outline";a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Buy from publisher / distributor";$("body").appendChild(a);}
   const price=Number(p.price),currency=String(p.currency||"NGN").toUpperCase();
   if(currency==="NGN"&&Number.isFinite(price)&&price>0){
    const form=document.createElement("form");form.className="contact-card";form.style.marginTop="22px";
    addText(form,"h2","Buy securely on GKE");
    addText(form,"p","Pay with Paystack. Your order is confirmed by GKE directly with the payment provider.");
    const label=document.createElement("label");label.textContent="Email address for your receipt";const email=document.createElement("input");email.type="email";email.required=true;email.autocomplete="email";email.placeholder="you@example.com";label.appendChild(email);form.appendChild(label);
    const button=document.createElement("button");button.type="submit";button.className="button button-gold";button.textContent="Pay NGN "+price.toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2});form.appendChild(button);
    const message=document.createElement("p");message.setAttribute("role","status");message.setAttribute("aria-live","polite");form.appendChild(message);
    form.addEventListener("submit",async event=>{event.preventDefault();if(!email.reportValidity())return;button.disabled=true;message.textContent="Preparing secure Paystack checkout…";try{const response=await fetch("/api/paystack?action=initialize",{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify({publicationId:p.id,email:email.value.trim(),affiliateCode:params.get("ref")||""})});const result=await response.json();if(!response.ok||!result.authorizationUrl)throw new Error(result.error||"Checkout could not be started.");location.assign(result.authorizationUrl);}catch(error){message.textContent=error.message;button.disabled=false;}});
    $("body").appendChild(form);
   }
   addText($("body"),"small","External distributor purchases are completed on the linked sales platform. GKE checkout is available for priced NGN books.");
  }
  if(p.relatedBook){
   const r=p.relatedBook, panel=$("related");panel.hidden=false;
   addText(panel,"p","RELATED READING","eyebrow");addText(panel,"h2",r.title);addText(panel,"p",r.author?"By "+r.author:"");
   addText(panel,"p",r.note);
   const url=safeLink(r.purchaseUrl);
   if(url){const a=document.createElement("a");a.className="button button-gold";a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="View / buy this book";panel.appendChild(a);}
  }
  if(isPublished){
   const share=document.createElement("div");share.className="archive-publication-actions";
   const copy=document.createElement("button");copy.type="button";copy.className="button button-outline archive-copy-link";copy.textContent=p.type==="article"?"Copy article link":"Copy publication link";
   const note=document.createElement("span");note.className="form-help";note.setAttribute("role","status");note.setAttribute("aria-live","polite");
   copy.addEventListener("click",async()=>{
    const shareUrl=new URL("/publication.html?id="+encodeURIComponent(p.id),location.origin).href;
    try{
     if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(shareUrl);
     else{const field=document.createElement("textarea");field.value=shareUrl;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.appendChild(field);field.select();const ok=document.execCommand("copy");field.remove();if(!ok)throw Error("copy_failed");}
     copy.textContent="Link copied";note.textContent="Ready to paste and share.";
    }catch{note.textContent="Copy was blocked. Copy the page address from your browser.";}
    window.setTimeout(()=>{copy.textContent=p.type==="article"?"Copy article link":"Copy publication link";},2500);
   });
   share.append(copy,note);$("body").appendChild(share);
  }
  $("status").hidden=true;
 }
 load().catch(error=>{$("title").textContent="Publication unavailable";$("status").textContent=error.message;});
})();