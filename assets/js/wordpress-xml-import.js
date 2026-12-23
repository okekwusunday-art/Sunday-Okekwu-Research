(() => {
  const fileInput = document.getElementById("wordpressXmlFiles");
  const importButton = document.getElementById("importWordPressXml");
  const status = document.getElementById("wordpressXmlStatus");
  const tokenInput = document.getElementById("ownerToken");
  if (!fileInput || !importButton || !status || !tokenInput) return;

  const textOf = (node, name) => {
    const found = Array.from(node.children).find(child => child.localName === name);
    return found ? found.textContent.trim() : "";
  };
  const listOf = (item, taxonomy) => Array.from(item.children)
    .filter(node => node.localName === "category" && node.getAttribute("domain") === taxonomy)
    .map(node => node.getAttribute("nicename") || node.textContent.trim())
    .filter(Boolean);

  function parseWxr(xmlText, filename) {
    const doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error(filename + " is not a valid WordPress XML export.");
    const items = Array.from(doc.getElementsByTagName("item"));
    if (!items.length) throw new Error(filename + " contains no WordPress article records.");
    const posts = [];
    for (const item of items) {
      const type = textOf(item, "post_type") || "post";
      const state = textOf(item, "status");
      if (type !== "post" || state !== "publish") continue;
      const originalId = textOf(item, "post_id");
      if (!originalId) continue;
      const title = textOf(item, "title") || "Untitled";
      const contentNode = Array.from(item.children).find(node => node.localName === "encoded" && node.prefix === "content");
      const excerptNode = Array.from(item.children).find(node => node.localName === "encoded" && node.prefix === "excerpt");
      const link = textOf(item, "link");
      const guid = textOf(item, "guid");
      posts.push({
        originalId,
        title,
        contentHtml:contentNode ? contentNode.textContent : "",
        excerpt:excerptNode ? excerptNode.textContent : "",
        date:textOf(item, "post_date"),
        modified:textOf(item, "post_modified"),
        author:textOf(item, "creator") || "Sunday Okekwu",
        type,
        status:state,
        slug:textOf(item, "post_name"),
        url:link,
        guid,
        categories:listOf(item,"category"),
        tags:listOf(item,"post_tag")
      });
    }
    return posts;
  }

  async function sendBatch(posts, sourceFile) {
    const response = await fetch("/api/import-xml", {
      method:"POST",
      headers:{"content-type":"application/json","x-owner-token":tokenInput.value},
      body:JSON.stringify({posts,sourceFile})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.detail || data.error || "The server rejected an import batch.");
    return data;
  }

  importButton.addEventListener("click", async () => {
    const files = Array.from(fileInput.files || []);
    if (!tokenInput.value.trim()) { status.textContent = "Enter your private owner token in the field above. It is used only for this request."; return; }
    if (!files.length) { status.textContent = "Select the nine XML export files (000 through 008) first."; return; }
    if (files.some(file => !file.name.toLowerCase().endsWith(".xml"))) { status.textContent = "Only WordPress .xml export files are accepted."; return; }
    if (!window.confirm("Import published articles from " + files.length + " selected WordPress XML files? Existing records will be skipped. Your WordPress website and existing GKE publications will not be deleted.")) return;

    importButton.disabled = true;
    fileInput.disabled = true;
    let totalFound = 0, totalImported = 0, totalSkipped = 0, filesDone = 0;
    try {
      for (const file of files) {
        status.textContent = "Reading " + file.name + " (" + Math.round(file.size / 1024 / 1024) + " MB)…";
        const posts = parseWxr(await file.text(), file.name);
        totalFound += posts.length;
        for (let start = 0; start < posts.length; start += 5) {
          const batch = posts.slice(start,start + 5);
          const result = await sendBatch(batch,file.name);
          totalImported += result.imported;
          totalSkipped += result.skipped;
          status.textContent = "Importing " + file.name + ": " + Math.min(start + batch.length,posts.length) + " of " + posts.length + " articles processed. Newly imported: " + totalImported + "; already present: " + totalSkipped + ".";
        }
        filesDone++;
      }
      status.textContent = "XML archive import completed. Files processed: " + filesDone + ". Published articles found: " + totalFound + ". Newly imported: " + totalImported + ". Already present or skipped: " + totalSkipped + ".";
    } catch (error) {
      status.textContent = "Import stopped safely after " + filesDone + " complete files. " + error.message + " You can select the same files and run it again; existing records will be skipped.";
    } finally {
      importButton.disabled = false;
      fileInput.disabled = false;
    }
  });
})();
