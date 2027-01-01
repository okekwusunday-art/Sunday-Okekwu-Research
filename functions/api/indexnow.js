import { getFounder, isSameOriginRequest } from "./_security.js";
import { notifyIndexNow } from "../_indexnow.js";
const H = { "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff" };
const reply = (data,status=200) => new Response(JSON.stringify(data),{status,headers:H});
const BASE = "https://sunday-okekwu-research.pages.dev";
const STATIC = ["/","/research","/research-standards","/publications","/national-wealth-architecture","/marketplace","/platform","/about","/contact","/schoolpay-promotion","/affiliate-promotion","/business-intelligence","/affiliate","/gke-local"];
export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!isSameOriginRequest(request)) return reply({error:"Request origin rejected."},403);
  const founder = await getFounder(ctx);
  if (!founder) return reply({error:"Verified Founder access is required."},401);
  if (!env.GKE_DB) return reply({error:"GKE database is unavailable."},503);
  try {
    const urls = STATIC.map(path => BASE + path);
    const articles = await env.GKE_DB.prepare("SELECT slug,title,excerpt FROM imported_articles WHERE source_platform IN ('wordpress','wordpress.com') AND publication_status='published' AND slug IS NOT NULL AND slug != '' LIMIT 1000").all();
    const excluded = /(call[- ]for[- ]papers|call[- ]for[- ]proposals|aerc-industrial-policy-growth-africa-call|open research calls|conference|summit|event notice|registration deadline|training for|grant competition|public notice|public warning|regulatory notice|scheduled for|date passed|dates elapsed|webinar|seminar|invitation|vacancy|job opening|sanctions circular|podcast episode)/i;
    for (const row of articles.results || []) {
      if (!excluded.test([row.slug,row.title,row.excerpt].join(" "))) urls.push(BASE + "/research-archive/" + encodeURIComponent(row.slug));
    }
    const publications = await env.GKE_DB.prepare("SELECT id FROM site_publications WHERE publication_status='published' ORDER BY published_at DESC LIMIT 500").all();
    for (const row of publications.results || []) if (row.id) urls.push(BASE + "/publication.html?id=" + encodeURIComponent(row.id));
    const result = await notifyIndexNow(urls);
    return reply({ok:result.status==="accepted",...result,urlCount:new Set(urls).size,provider:"IndexNow participating search engines",notice:"IndexNow does not submit URLs to Google. Google discovery remains through the sitemap and Search Console."});
  } catch (error) {
    return reply({error:"IndexNow submission could not be completed.",detail:String(error.message||error)},502);
  }
}
export async function onRequestGet() {
  return reply({service:"IndexNow",action:"Founder-authenticated POST only",keyFile:"/indexnow-key.txt"},405);
}
