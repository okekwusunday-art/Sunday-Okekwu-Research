const BASE = "https://sunday-okekwu-research.pages.dev";
const API = "https://public-api.wordpress.com/rest/v1.1/sites/256511304/posts/";
const EXCLUDED = /(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i;
const textOf = value => typeof value === "string" ? value : value && typeof value.rendered === "string" ? value.rendered : "";
const stripHtml = value => String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&#8217;|&#8216;/g, "'").replace(/&amp;/gi, "&").replace(/&hellip;/gi, "…").replace(/\s+/g, " ").trim();
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
const eligible = post => post && post.status === "publish" && post.slug && !EXCLUDED.test([post.slug, textOf(post.title), textOf(post.excerpt)].join(" "));
const cleanContent = value => String(value || "")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/<(script|iframe|object|embed|form|input|button|meta|base)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
  .replace(/<(script|iframe|object|embed|form|input|button|meta|base)\b[^>]*\/?\s*>/gi, "")
  .replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
  .replace(/\s(href|src)\s*=\s*(["'])\s*(javascript:|data:text\/html)[\s\S]*?\2/gi, ' $1="#"');
const page = (body, status=200) => new Response(body, {
  status,
  headers: { "content-type":"text/html; charset=utf-8", "x-content-type-options":"nosniff", "referrer-policy":"strict-origin-when-cross-origin", "cache-control":status===200?"public, max-age=300, s-maxage=900":"public, max-age=60" }
});
export async function onRequestGet({ params, env }) {
  const slug = String(params.slug || "");
  if (!/^[a-z0-9-]{1,190}$/.test(slug)) return page('<!doctype html><html lang="en"><meta charset="utf-8"><title>Article not found</title><h1>Article not found</h1></html>',404);
  try {
    let post = null;
    let permanentlyStored = false;
    let readingSequence = [];
    if (env.GKE_DB) {
      try {
        const row = await env.GKE_DB.prepare("SELECT title,content_html,excerpt,original_date,modified_date,original_author,original_url,metadata_json FROM imported_articles WHERE slug = ? AND source_platform IN ('wordpress','wordpress.com') AND publication_status = 'published' LIMIT 1").bind(slug).first();
        if (row) {
          const sequence = await env.GKE_DB.prepare("SELECT slug,title FROM imported_articles WHERE source_platform IN ('wordpress','wordpress.com') AND publication_status = 'published' AND slug IS NOT NULL AND slug != '' ORDER BY COALESCE(original_date, imported_at) DESC, id DESC").all();
          readingSequence = sequence.results || [];
          let metadata = {};
          try { metadata = JSON.parse(row.metadata_json || "{}"); } catch {}
          post = {status:"publish",slug,title:{rendered:row.title},content:{rendered:row.content_html},excerpt:{rendered:row.excerpt},date:row.original_date,modified:row.modified_date,URL:row.original_url,author:{name:row.original_author},featured_image:metadata.featured_image || ""};
          permanentlyStored = true;
        }
      } catch {
        // Fall back to the read-only WordPress source if the permanent archive is unavailable.
      }
    }
    if (!post) {
      const response = await fetch(API + "slug:" + slug + "?fields=ID,slug,title,content,excerpt,date,modified,URL,status,author,featured_image", { headers:{accept:"application/json"} });
      if (!response.ok) throw new Error("source_unavailable");
      post = await response.json();
    }
    if (!eligible(post) || post.has_password || post.password) return page('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Article not found</title><h1>Article not found</h1><p>This research item is not available in the public archive.</p><a href="/research">Return to Research Library</a></html>',404);
    const title = textOf(post.title) || "Independent Research Article";
    const excerpt = stripHtml(textOf(post.excerpt)).slice(0, 420) || "Independent research publication by Sunday Okekwu.";
    const canonical = BASE + "/research-archive/" + encodeURIComponent(slug);
    const content = cleanContent(textOf(post.content));
    const author = textOf(post.author?.name) || "Sunday Okekwu";
    const datePublished = post.date || "";
    const dateModified = post.modified || datePublished;
    const originalUrl = /^https?:\/\//i.test(post.URL || "") ? post.URL : "";
    const currentIndex = readingSequence.findIndex(item => item.slug === slug);
    const newerArticle = currentIndex > 0 ? readingSequence[currentIndex - 1] : null;
    const nextArticle = currentIndex >= 0 && currentIndex < readingSequence.length - 1 ? readingSequence[currentIndex + 1] : null;
    const readingNavigation = readingSequence.length ? '<section class="reading-sequence" aria-label="Continue reading"><p class="sequence-label">CONTINUE READING</p><div class="sequence-grid">' +
      (newerArticle ? '<a class="sequence-card sequence-previous" href="/research-archive/' + encodeURIComponent(newerArticle.slug) + '"><span>← PREVIOUS ARTICLE</span><strong>' + escapeHtml(newerArticle.title) + '</strong></a>' : '<div class="sequence-card sequence-empty"><span>PREVIOUS ARTICLE</span><strong>You are at the beginning of the archive.</strong></div>') +
      (nextArticle ? '<a class="sequence-card sequence-next" href="/research-archive/' + encodeURIComponent(nextArticle.slug) + '"><span>NEXT ARTICLE →</span><strong>' + escapeHtml(nextArticle.title) + '</strong><em>Continue to the next research article</em></a>' : '<div class="sequence-card sequence-empty"><span>NEXT ARTICLE</span><strong>You have reached the end of the current archive.</strong></div>') +
      '</div><a class="sequence-library" href="/research.html#published-archive">View the complete Research Library</a></section>' : '<section class="reading-sequence"><a class="sequence-library" href="/research.html#published-archive">Return to the Research Library</a></section>';
    const relatedBooks = [
      {title:"The Economics of Financial Preparation",terms:["household","financial preparation","future obligations","education funding","school fees","retirement","financial readiness","resource allocation","household finance"],selar:"https://selar.com/36hjo19l33",sona:"https://readsona.com/book/the-economics-of-financial-preparation-sunday-okekwu-author",afrikdp:"https://afrikdp.com/book/the-economics-of-financial-preparation-sunday-okekwu"},
      {title:"Why Governments Struggle to Convert Public Expenditure into Economic Development",terms:["public expenditure","government spending","public finance","public investment","budget","fiscal","government revenue","public infrastructure","development accountability"],selar:"https://selar.com/87f7oys599",sona:"https://readsona.com/book/why-governments-struggle-to-convert-public-expenditure-into-economic-development-sunday-okekwu-author"},
      {title:"Financing Africa's Green Industrialisation",terms:["critical minerals","green industrial","mineral","industrialisation","industrialization","value addition","mineral processing","industrial finance","energy transition"],selar:"https://selar.com/4v4141937s",sona:"https://readsona.com/book/financing-africas-green-industrialisation-sunday-okekwu-author",afrikdp:"https://afrikdp.com/book/financing-africa-s-green-industrialisation-sunday-okekwu"},
      {title:"When Life Insurance Duration Does Not Match the Protection It Is Meant to Provide",terms:["life insurance","insurance duration","policy maturity","policy expiry","protection horizon","insurance cover","dependants","protection gap"],selar:"https://selar.com/d19c374lu5"},
      {title:"Is Insurance Really Necessary?",terms:["insurance","risk transfer","insured risk","insurance protection","financial protection","uninsured loss","policy exclusions"],selar:"https://selar.com/nvg79p3rc1"},
      {title:"Why People Build Wealth but Hesitate to Protect It",terms:["wealth protection","wealth preservation","financial exposure","asset protection","risk management","protect wealth"],selar:"https://selar.com/97y94l06x5"},
      {title:"Why Some Business Create Wealth Others Fail",terms:["business wealth creation","business failure","business survival","business growth","business profitability","enterprise wealth","business capital","business investment","investment selection","investment failure","investment suitability","investment risk","capital allocation","investment returns","investment performance"],selar:"https://selar.com/1l2v2715x9"},
      {title:"Don't Let School Fees Decide Your Child's Future",terms:["children education","education funding","school fees","tuition","education costs","education planning","child education"],selar:"https://selar.com/1e2v11777d"},
      {title:"Household Financial Configuration",terms:["household financial configuration","household finance","family finance","household income","household budget","family budget","household expenditure"],selar:"https://selar.com/916y40n3e0",sona:"https://readsona.com/book/household-financial-configuration-sunday-okekwu-author"},
      {title:"Africa's Market as a Productive Asset",terms:["africa's market","african market","consumer demand","domestic demand","productive market","import dependence","local production","market size"],selar:"https://selar.com/3083309499",sona:"https://readsona.com/book/africas-market-as-a-productive-asset-sunday-okekwu-author"},
      {title:"How Does Inflation Affect Savings and Investments?",terms:["inflation","purchasing power","real returns","nominal returns","price level","inflation-adjusted","savings and investments"],selar:"https://selar.com/773977p3a4",sona:"https://readsona.com/book/how-does-inflation-affect-savings-and-investments-sunday-okekwu-author"},
      {title:"How Does China's Escape from Mass Poverty Inform Africa's Development Challenge?",terms:["china","poverty reduction","mass poverty","productive transformation","structural transformation","development challenge"],selar:"https://selar.com/f395m65848",sona:"https://readsona.com/book/how-does-chinas-escape-from-mass-poverty-inform-africas-development-challenge-sunday-okekwu-author"},
      {title:"Why Does Africa Keep Looking Outside for Capital When Africans Also Have Capital?",terms:["domestic capital","capital mobilisation","capital mobilization","domestic savings","foreign capital","capital markets","institutional investors","pension funds"],selar:"https://selar.com/v9821n22l7",sona:"https://readsona.com/book/why-does-africa-keep-looking-outside-for-capital-when-africans-also-have-capital-sunday-okekwu-author"},
      {title:"The Perfect Portfolio",terms:["portfolio","asset allocation","diversification","portfolio management","investment portfolio","investment horizon"],selar:"https://selar.com/2996f27l29"},
      {title:"When 'Yes' Becomes 'Not Yet' in Insurance",terms:["insurance delay","insurance purchase","insurance decision","insurance adoption","insurance affordability","insurance premium"],selar:"https://selar.com/3813333934"},
      {title:"Why Good Money Advice Fails",terms:["financial advice","money advice","financial behaviour","financial behavior","financial decision","household resilience","financial literacy"],selar:"https://selar.com/391513565m"},
      {title:"Beyond Electoral Victory",terms:["electoral victory","manifesto","electoral promises","political accountability","political economy","public mandate","manifesto abandonment"],sona:"https://readsona.com/book/beyond-electoral-victory-sunday-okekwu-author",leanpub:"https://leanpub.com/beyondelectoralvictory"},
      {title:"Educational Planning in the New Industrial Revolution",terms:["educational planning","education system","human capital","industrial revolution","skills development","future skills"],sona:"https://readsona.com/book/educational-planning-in-the-new-industrial-revolution-sunday-okekwu-author"}
    ];
    const articleSearch = (title + " " + excerpt + " " + stripHtml(content)).toLowerCase();
    const bookIntroductions = {
      "The Economics of Financial Preparation":"This book examines how households organise income, prepare for future obligations and make financial decisions that support stability across education, investment, protection and retirement.",
      "Why Governments Struggle to Convert Public Expenditure into Economic Development":"This book examines why public spending does not automatically create productive capacity, and how budget choices, implementation discipline and institutional accountability shape development outcomes.",
      "Financing Africa's Green Industrialisation":"This book explores the financing, industrial policy and value-addition conditions required for Africa to convert its mineral and energy resources into productive industrial capacity.",
      "When Life Insurance Duration Does Not Match the Protection It Is Meant to Provide":"This book examines the mismatch that can arise between the duration of an insurance policy and the period during which a household actually needs financial protection.",
      "Is Insurance Really Necessary?":"This book examines insurance as an economic mechanism for transferring defined risks and protecting household or business resources against losses that could disrupt long-term plans.",
      "Why People Build Wealth but Hesitate to Protect It":"This book considers the gap between accumulating assets and managing the risks that can erode them, showing why wealth creation and wealth protection must be treated as connected decisions.",
      "Why Some Business Create Wealth Others Fail":"This book examines how business models, capital allocation, operating discipline and investment decisions influence whether an enterprise builds durable wealth or struggles to survive.",
      "Don't Let School Fees Decide Your Child's Future":"This book considers education funding as a long-term household obligation and explains why preparation should begin before school costs become an immediate financial pressure.",
      "Household Financial Configuration":"This book examines how income, spending, savings, obligations, protection and investment fit together as one household financial system rather than as disconnected money decisions.",
      "Africa's Market as a Productive Asset":"This book examines Africa's domestic market not merely as a consumer base, but as an economic asset that can support local production, enterprise growth and industrial development.",
      "How Does Inflation Affect Savings and Investments?":"This book explains how changes in the general price level affect purchasing power and the real value of savings and investment returns.",
      "How Does China's Escape from Mass Poverty Inform Africa's Development Challenge?":"This book examines the structural and productive changes associated with China's poverty-reduction experience and considers the lessons and limits for African development.",
      "Why Does Africa Keep Looking Outside for Capital When Africans Also Have Capital?":"This book examines the mobilisation of domestic savings and institutional capital, and the conditions needed to direct more African resources towards productive investment.",
      "The Perfect Portfolio":"This book examines portfolio construction, asset allocation and diversification as decisions that must reflect investment objectives, risk capacity and time horizon.",
      "When 'Yes' Becomes 'Not Yet' in Insurance":"This book examines why people delay insurance decisions and how affordability, perceived relevance, trust and timing influence the decision to obtain protection.",
      "Why Good Money Advice Fails":"This book examines why sound financial recommendations can fail when they do not account for household realities, behaviour, competing obligations and the conditions in which decisions are made.",
      "Beyond Electoral Victory":"This book examines the gap between winning political office and delivering sustained public outcomes, with attention to mandates, implementation and accountability.",
      "Educational Planning in the New Industrial Revolution":"This book examines how education systems and household planning must respond to changing skills requirements, technological transformation and the demands of a changing productive economy."
    };
    const matchedBooks = relatedBooks.map(book => {
      const hits = book.terms.filter(term => articleSearch.includes(term.toLowerCase())).length;
      const titleHit = book.terms.some(term => title.toLowerCase().includes(term.toLowerCase()));
      return {book,score:hits + (titleHit ? 4 : 0)};
    }).filter(item => item.score >= 2).sort((a,b)=>b.score-a.score).slice(0,1).map(item=>item.book);
    const relatedBooksHtml = matchedBooks.length ? (() => {
      const book = matchedBooks[0];
      const platforms = [
        {name:"Selar",url:book.selar},
        {name:"Sọna",url:book.sona},
        {name:"AfriKDP",url:book.afrikdp},
        {name:"Leanpub",url:book.leanpub}
      ].filter(item => typeof item.url === "string" && /^https:\/\//i.test(item.url));
      if (!platforms.length) return "";
      // Rotate the public platform link by article slug. Each article displays one link only;
      // books use only platforms for which an individual public book URL is recorded.
      const rotationSeed = Array.from(slug).reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) >>> 0, 7);
      const platform = platforms[rotationSeed % platforms.length];
      const introduction = bookIntroductions[book.title] || "This book develops the subject further and provides a connected reading for the questions examined in this research article.";
      return '<section class="related-books" aria-labelledby="related-books-heading"><p class="related-kicker">RELATED BOOK · FURTHER READING</p><h2 id="related-books-heading">Continue the Discussion</h2><div class="related-book-grid"><div class="related-book"><h3>' + escapeHtml(book.title) + '</h3><p class="related-book-intro">' + escapeHtml(introduction) + '</p><div class="book-platform-links"><a href="' + escapeHtml(platform.url) + '" target="_blank" rel="noopener noreferrer">View this book on ' + escapeHtml(platform.name) + ' →</a></div></div></div></section>';
    })() : "";
    const image = /^https:\/\//i.test(post.featured_image || "") ? post.featured_image : "";
    const schema = {
      "@context":"https://schema.org", "@type":"BlogPosting", "headline":title,
      "description":excerpt, "url":canonical, "mainEntityOfPage":canonical,
      "author":{"@type":"Person","name":author,"url":"https://orcid.org/0009-0008-1211-1177"},
      "publisher":{"@type":"Organization","name":"Sunday Okekwu Independent Research Centre","url":BASE},
      "datePublished":datePublished || undefined, "dateModified":dateModified || undefined,
      "image":image || undefined, "isBasedOn":originalUrl || undefined, "inLanguage":"en"
    };
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + ' | Sunday Okekwu Independent Research Centre</title>' +
      '<meta name="description" content="' + escapeHtml(excerpt) + '">' +
      '<meta name="robots" content="index, follow, max-image-preview:large">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '">' +
      '<meta property="og:type" content="article"><meta property="og:title" content="' + escapeHtml(title) + '">' +
      '<meta property="og:description" content="' + escapeHtml(excerpt) + '"><meta property="og:url" content="' + escapeHtml(canonical) + '">' +
      '<meta name="twitter:card" content="summary_large_image">' +
      (image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : '') +
      '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g,"\\u003c") + '</script>' +
      '<style>:root{color-scheme:light;--navy:#14243a;--gold:#b99a58;--ink:#243247;--muted:#64748b;--line:#e5e7eb}*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:var(--ink);font:17px/1.75 Georgia,"Times New Roman",serif}header{background:var(--navy);color:#fff;padding:17px max(22px,calc((100% - 1040px)/2));font:600 13px/1.5 Arial,sans-serif;letter-spacing:.07em}header a{color:#fff;text-decoration:none}.article-nav{display:flex;gap:18px;flex-wrap:wrap}.article-nav a{color:#fff;text-decoration:none}.article-nav a:hover{text-decoration:underline;color:#e8d9b5}main{max-width:960px;margin:34px auto;padding:0 22px}nav{font:14px Arial,sans-serif;margin:0 0 24px}nav a{color:#31577f;text-decoration:none}article{background:#fff;border:1px solid var(--line);padding:clamp(24px,5vw,58px);box-shadow:0 8px 30px #14243a0d}.eyebrow{font:700 12px Arial,sans-serif;letter-spacing:.13em;color:#8a6d35;text-transform:uppercase}h1{font:700 clamp(30px,5vw,43px)/1.2 Georgia,serif;color:var(--navy);margin:12px 0 18px}.byline{font:14px Arial,sans-serif;color:var(--muted);border-bottom:2px solid #d9c28e;padding-bottom:20px;margin-bottom:24px}.research-abstract{border-left:3px solid var(--gold);background:#faf8f2;padding:18px 22px;margin:0 0 28px;font:15px/1.75 Arial,sans-serif;color:#405066}.research-abstract strong{display:block;margin-bottom:6px;color:var(--navy);font-size:11px;letter-spacing:.12em;text-transform:uppercase}.research-integrity{font:12px/1.6 Arial,sans-serif;color:var(--muted);padding:12px 0;border-bottom:1px solid var(--line);margin-bottom:24px}.article-toc{border:1px solid var(--line);background:#fbfbfa;padding:18px 22px;margin:0 0 30px;font:14px/1.6 Arial,sans-serif}.article-toc h2{font:700 13px Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--navy);margin:0 0 10px}.article-toc ol{margin:0;padding-left:22px}.article-toc li{margin:5px 0}.article-toc a{color:#31577f;text-decoration:none}.article-toc a:hover{text-decoration:underline}.content{max-width:76ch;overflow-wrap:anywhere}.content h2,.content h3,.content h4{scroll-margin-top:24px}.affiliate-invitation{margin-top:32px;padding:22px 24px;background:#14243a;color:#fff;border-top:3px solid var(--gold);font:14px/1.7 Arial,sans-serif}.affiliate-invitation h2{font:700 22px/1.3 Georgia,serif;color:#fff;margin:0 0 8px}.affiliate-invitation p{color:#d8e0ea;margin:0 0 12px}.affiliate-invitation a{color:#ead6a5;font-weight:700}.content{overflow-wrap:anywhere}.content h2,.content h3,.content h4{font-family:Arial,sans-serif;color:var(--navy);line-height:1.35;margin-top:2em}.content p{margin:0 0 1.15em}.content img{max-width:100%;height:auto}.content blockquote{border-left:4px solid var(--gold);margin:1.5em 0;padding:.5em 1.2em;background:#f8f7f3}.content table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}.content th,.content td{border:1px solid var(--line);padding:8px;text-align:left}.content a{color:#31577f}.content a[href*="selar.com"],.content a[href*="readsona.com"],.content a[href*="afrikdp.com"],.content a[href*="leanpub.com"]{display:inline-block;margin:2px 3px;padding:3px 8px;border:1px solid #d9c28e;border-radius:3px;background:#fbf8ef;color:#31577f;font:700 .88em/1.6 Arial,sans-serif;text-decoration:none}.content a[href*="selar.com"]:hover,.content a[href*="readsona.com"]:hover,.content a[href*="afrikdp.com"]:hover,.content a[href*="leanpub.com"]:hover{background:#31577f;border-color:#31577f;color:#fff}.share-tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:28px;padding-top:20px;border-top:1px solid var(--line);font:14px Arial,sans-serif}.share-tools button{border:0;border-radius:4px;background:var(--navy);color:#fff;padding:11px 16px;font-weight:700;cursor:pointer}.share-url{color:#31577f;overflow-wrap:anywhere;font:13px/1.5 Arial,sans-serif}.share-tools span{color:var(--muted)}.source{font:14px Arial,sans-serif;border-top:1px solid var(--line);margin-top:22px;padding-top:20px}.related-books{border-top:1px solid var(--line);margin-top:32px;padding-top:22px;font-family:Arial,sans-serif}.related-kicker{font-size:11px;font-weight:700;letter-spacing:.14em;color:#8a6d35}.related-books h2{font:700 24px/1.25 Georgia,serif;color:var(--navy);margin:8px 0}.related-books>p{font-size:14px;color:var(--muted)}.related-book-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.related-book{border:1px solid #d9c28e;border-left:4px solid var(--gold);padding:16px;border-radius:5px;background:linear-gradient(135deg,#fffdf8 0%,#fbfbfa 72%);box-shadow:0 3px 12px #14243a0a}.related-book h3{font:700 16px/1.4 Georgia,serif;color:#8a6d35;margin:0 0 10px;padding-bottom:9px;border-bottom:1px solid #eadfc6}.related-book-intro{font:14px/1.7 Arial,sans-serif;color:#465467;margin:0 0 14px}.book-platform-links{display:flex;gap:8px;flex-wrap:wrap}.book-platform-links a{display:inline-block;padding:8px 12px;border:1px solid #31577f;border-radius:3px;background:#31577f;color:#fff;text-decoration:none;font:700 12px Arial,sans-serif;transition:background .15s ease,border-color .15s ease,color .15s ease}.book-platform-links a:hover,.book-platform-links a:focus-visible{background:#b99a58;border-color:#b99a58;color:#14243a;outline:2px solid #e9dfc8;outline-offset:2px}.book-catalogue-link{margin-top:14px}.book-catalogue-link a{color:#31577f;font-weight:700;text-decoration:underline;text-decoration-color:#b99a58;text-underline-offset:3px}.reading-sequence{border-top:2px solid var(--gold);margin-top:34px;padding-top:24px;font-family:Arial,sans-serif}.sequence-label{font-size:11px;font-weight:700;letter-spacing:.14em;color:#8a6d35}.sequence-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.sequence-card{display:flex;flex-direction:column;gap:10px;padding:18px;border:1px solid var(--line);border-radius:5px;text-decoration:none;color:var(--navy);background:#fafafa}.sequence-card span{font-size:11px;font-weight:700;letter-spacing:.08em;color:#8a6d35}.sequence-card strong{font:700 17px/1.4 Georgia,serif}.sequence-card em{font:12px Arial,sans-serif;color:var(--muted);font-style:normal}.sequence-next{border-color:#d9c28e;background:#fbfaf6}.sequence-empty{opacity:.7}.sequence-library{display:inline-block;margin-top:18px;color:#31577f;font-size:13px}@media(max-width:600px){.sequence-grid{grid-template-columns:1fr}}footer{max-width:900px;margin:0 auto 45px;padding:0 22px;color:var(--muted);font:13px Arial,sans-serif}@media(max-width:600px){main{margin:18px auto}.content{font-size:16px}}</style></head><body>' +
      '<header><a href="/">GLOBAL KNOWLEDGE EXCHANGE</a> · SUNDAY OKEKWU INDEPENDENT RESEARCH CENTRE</header>' +
      '<main><nav class="article-nav" aria-label="Article navigation"><a href="/research.html#published-archive">← Return to Research Library</a><a href="/affiliate.html">GKE Affiliate Centre</a><a href="/publications.html">Books & Publications</a></nav><article>' +
      '<p class="eyebrow">Independent Research · Research Archive</p><h1>' + escapeHtml(title) + '</h1>' +
      '<div class="byline">By ' + escapeHtml(author) + ' · ' + escapeHtml(datePublished ? new Date(datePublished).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}) : "Publication date not supplied") + '</div>' +
      '<section class="research-abstract" aria-label="Article overview"><strong>Article overview</strong>' + escapeHtml(excerpt) + '</section>' +
      '<p class="research-integrity">Publication status: independent research archive. This page preserves the original article text. Peer-review, institutional endorsement or external validation is not implied unless explicitly stated in the publication record.</p>' +
      '<nav class="article-toc" id="article-toc" aria-label="Article contents" hidden><h2>On this page</h2><ol></ol></nav>' +
      '<div class="content" id="article-full-text">' + content + '</div>' +
      relatedBooksHtml +
      '<section class="affiliate-invitation"><h2>Support independent research and knowledge exchange</h2><p>Readers, educators and institutions can help GKE publications and services reach wider audiences through the affiliate programme. Referral conditions and verified commission rules are published separately.</p><a href="/affiliate.html">Explore the GKE Affiliate Centre →</a></section>' +
      '<div class="share-tools"><a class="share-url" href="' + escapeHtml(canonical) + '">' + escapeHtml(canonical) + '</a><button type="button" data-copy-link>Copy article link</button><span data-copy-status aria-live="polite">Copy or share this permanent GKE URL.</span></div>' +
      '<div class="source">' + (originalUrl ? 'Original WordPress publication: <a href="' + escapeHtml(originalUrl) + '" rel="noopener noreferrer">View source article</a>. ' : '') +
      (permanentlyStored ? 'A permanent copy is stored in the GKE research archive. ' : 'The original WordPress archive remains the current source. ') + 'The original WordPress archive remains unchanged.</div>' +
      readingNavigation + '</article></main><footer>Independent Research · Lagos, Nigeria · International Perspective</footer>' +
      '<script>(()=>{const body=document.getElementById("article-full-text");const toc=document.getElementById("article-toc");if(body&&toc){const headings=[...body.querySelectorAll("h2,h3")];if(headings.length>=3){const list=toc.querySelector("ol");headings.forEach((h,i)=>{const label=h.textContent.trim();if(!label)return;const id="section-"+(i+1)+"-"+label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60);h.id=h.id||id;const li=document.createElement("li");if(h.tagName==="H3")li.style.marginLeft="16px";const a=document.createElement("a");a.href="#"+h.id;a.textContent=label;li.appendChild(a);list.appendChild(li);});if(list.children.length>=3)toc.hidden=false;}}const b=document.querySelector("[data-copy-link]");const s=document.querySelector("[data-copy-status]");if(!b)return;b.addEventListener("click",async()=>{const url=window.location.href;try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url);}else{const t=document.createElement("textarea");t.value=url;t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();const ok=document.execCommand("copy");t.remove();if(!ok)throw new Error("copy_failed");}s.textContent="Article link copied. You can now share it.";}catch{s.textContent="Copy was blocked. Please copy the page address from your browser bar.";}});})();</script></body></html>';
    return page(html);
  } catch {
    return page('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Research article temporarily unavailable</title><h1>Research article temporarily unavailable</h1><p>The original publishing source could not be reached. Please try again later.</p><a href="/research">Return to Research Library</a></html>',503);
  }
}