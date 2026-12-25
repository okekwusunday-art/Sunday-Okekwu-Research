(() => {
 const $ = id => document.getElementById(id);
 const tokenInput = $("ownerToken");
 if (!tokenInput) return;
 const status = $("ownerStatus");
 const token = () => tokenInput.value.trim();
 const selectedStatus = () => $("publicationStatus").value;
 const setStatus = message => { status.textContent = message; };
 const request = async (url, options = {}) => {
  const headers = Object.assign({"accept":"application/json","content-type":"application/json","x-owner-token":token()}, options.headers || {});
  const response = await fetch(url, Object.assign({}, options, {headers}));
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || "The publishing service returned an error (" + response.status + ").");
  return data;
 };
 const resetLink = type => {
  const field = type === "book" ? "generatedBookUrl" : "generatedArticleUrl";
  const copy = type === "book" ? "copyBookLink" : "copyArticleLink";
  const open = type === "book" ? "openBookLink" : "openArticleLink";
  const output = $(field), copyButton = $(copy), openLink = $(open);
  if (output) output.textContent = "No public link yet. Publish this item publicly to generate a reader link.";
  if (copyButton) { copyButton.disabled = true; copyButton.onclick = null; }
  if (openLink) { openLink.href = "#"; openLink.setAttribute("aria-disabled","true"); }
 };
 const showLink = (type, id) => {
  const url = new URL("publication.html", location.href);
  url.searchParams.set("id", id);
  const field = type === "book" ? "generatedBookUrl" : "generatedArticleUrl";
  const copy = type === "book" ? "copyBookLink" : "copyArticleLink";
  const open = type === "book" ? "openBookLink" : "openArticleLink";
  const output = $(field), copyButton = $(copy), openLink = $(open);
  if (output) output.textContent = url.href;
  if (copyButton) {
   copyButton.disabled = false;
   copyButton.onclick = async () => {
    try { await navigator.clipboard.writeText(url.href); setStatus("Public publication link copied."); }
    catch { setStatus("Copy was blocked. Select and copy the generated link."); }
   };
  }
  if (openLink) { openLink.href = url.href; openLink.setAttribute("aria-disabled","false"); }
  return url.href;
 };
 const save = async (type, payload) => {
  if (!token()) { setStatus("Enter your private owner token first. It must be configured in Cloudflare as GKE_OWNER_TOKEN."); return; }
  resetLink(type);
  payload.type = type;
  payload.status = selectedStatus();
  setStatus("Saving " + type + " record to the publication database…");
  try {
   const result = await request("/api/publications", {method:"POST",body:JSON.stringify(payload)});
   if (result.status === "published") {
    const link = showLink(type, result.id);
    setStatus("Published successfully. Public reader link: " + link);
   } else {
    setStatus("Saved securely as a private draft. No public reader link is available until you publish it.");
   }
   await loadRecords();
  } catch (error) { setStatus(error.message); }
 };
 const bookForm = $("bookForm");
 if (bookForm) bookForm.addEventListener("submit", event => {
  event.preventDefault(); event.stopImmediatePropagation();
  const safe = value => value.trim();
  save("book", {
   title:safe($("bookTitle").value), author:safe($("bookAuthor").value),
   summary:safe($("bookDescription").value), coverUrl:safe($("bookCover").value),
   price:safe($("bookPrice").value), currency:$("bookCurrency").value,
   purchaseUrl:safe($("bookBuy").value), format:$("bookFormat").value
  });
 }, true);
 const articleForm = $("articleForm");
 if (articleForm) articleForm.addEventListener("submit", event => {
  event.preventDefault(); event.stopImmediatePropagation();
  save("article", {
   title:$("articleTitle").value.trim(), author:$("articleAuthor").value.trim(),
   summary:$("articleSummary").value.trim(), body:$("articleBody").value.trim(),
   relatedBookTitle:$("relatedBookTitle").value.trim(), relatedBookAuthor:$("relatedBookAuthor").value.trim(),
   relatedBookNote:$("relatedBookDescription").value.trim(), relatedBookCoverUrl:$("relatedBookCover").value.trim(),
   relatedBookPrice:$("relatedBookPrice").value.trim(), relatedBookCurrency:$("relatedBookCurrency").value,
   relatedBookPurchaseUrl:$("relatedBookBuy").value.trim()
  });
 }, true);
 async function loadRecords() {
  if (!token()) { setStatus("Enter the private owner token before loading saved publications."); return; }
  setStatus("Loading saved books and articles…");
  try {
   const data = await request("/api/publications", {method:"GET"});
   const list = $("ownerPublicationList");
   list.replaceChildren();
   const records = data.publications || [];
   if (!records.length) { setStatus("The database is connected. No saved publications were found yet."); return; }
   const heading = document.createElement("h3"); heading.textContent = "Saved publications (" + records.length + ")"; list.appendChild(heading);
   records.forEach(record => {
    const item = document.createElement("div");
    item.className = "notice";
    const title = document.createElement("strong"); title.textContent = record.title + " — " + record.type; item.appendChild(title);
    const meta = document.createElement("p"); meta.textContent = "Status: " + record.status + " · Author: " + record.author; item.appendChild(meta);
    if (record.status === "published") {
     const link = document.createElement("a"); link.href = "publication.html?id=" + encodeURIComponent(record.id); link.textContent = "Open public page"; item.appendChild(link);
    } else {
     const note = document.createElement("p"); note.textContent = "Private draft — not accessible to public readers."; item.appendChild(note);
    }
    list.appendChild(item);
   });
   try {
    const archive = await request('/api/articles?status=all', {method:'GET'});
    const imported = Array.isArray(archive.articles) ? archive.articles : [];
    if (imported.length) {
     const heading = document.createElement('h3'); heading.textContent = 'Imported WordPress research (' + imported.length + ')'; list.appendChild(heading);
     imported.forEach(article => {
      const item = document.createElement('div'); item.className = 'notice';
      const title = document.createElement('strong'); title.textContent = article.title || 'Untitled article'; item.appendChild(title);
      const meta = document.createElement('p'); meta.textContent = 'Original date: ' + (article.originalDate || 'Not supplied') + ' · Status: ' + (article.status || 'published'); item.appendChild(meta);
      const slug = String(article.id || article.slug || '').replace(/[^a-zA-Z0-9_-]/g, '-');
      const url = new URL('research.html#research-' + slug, location.href).href;
      const link = document.createElement('a'); link.href = url; link.textContent = 'Open public article'; item.appendChild(link);
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'button button-outline'; copy.textContent = 'Copy public article link';
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); copy.textContent = 'Link copied'; } catch { copy.textContent = 'Select link manually'; } });
      item.appendChild(copy); list.appendChild(item);
     });
    }
   } catch (error) { setStatus('Loaded saved publications. Imported archive links could not be retrieved: ' + error.message); }
   setStatus("Loaded " + records.length + " saved publication record(s).");
  } catch (error) { setStatus(error.message); }
 }
 const loadButton = $("loadOwnerPublications");
 if (loadButton) loadButton.addEventListener("click", loadRecords);
 const importButton = $("importWordPressArchive");
 if (importButton) importButton.addEventListener("click", async () => {
  if (!token()) { setStatus("Enter the private owner token before starting the archive import."); return; }
  const confirmed = window.confirm("Import the published WordPress archive into the connected GKE database? Existing imported records will be skipped. The original WordPress website will not be changed.");
  if (!confirmed) return;
  importButton.disabled = true;
  importButton.textContent = "Importing archive…";
  setStatus("Connecting to WordPress and importing the archive. Keep this page open until the result appears…");
  try {
   const result = await request("/api/import", {method:"POST"});
   setStatus("Archive import completed. WordPress posts found: " + result.sourcePosts +
    ". Newly imported: " + result.imported + ". Already present or skipped: " + result.alreadyPresentOrSkipped +
    ". WordPress records now in D1: " + result.wordpressRecordsInDatabase + ".");
  } catch (error) {
   setStatus("Archive import did not complete: " + error.message);
  } finally {
   importButton.disabled = false;
   importButton.textContent = "Import full WordPress archive into D1";
  }
 });
})();