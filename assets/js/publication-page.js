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
  document.title=p.title+" | Sunday Okekwu Independent Research Centre";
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
   if(url){const a=document.createElement("a");a.className="button button-gold";a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="View / buy this book";$("body").appendChild(a);}
   addText($("body"),"small","Purchase and payment are completed by the linked distributor or seller.");
  }
  if(p.relatedBook){
   const r=p.relatedBook, panel=$("related");panel.hidden=false;
   addText(panel,"p","RELATED READING","eyebrow");addText(panel,"h2",r.title);addText(panel,"p",r.author?"By "+r.author:"");
   addText(panel,"p",r.note);
   const url=safeLink(r.purchaseUrl);
   if(url){const a=document.createElement("a");a.className="button button-gold";a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="View / buy this book";panel.appendChild(a);}
  }
  $("status").hidden=true;
 }
 load().catch(error=>{$("title").textContent="Publication unavailable";$("status").textContent=error.message;});
})();
