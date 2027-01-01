import { getFounder, isSameOriginRequest } from "./_security.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const clean=(v,n=500)=>String(v??"").trim().slice(0,n);
const id=()=>crypto.randomUUID();
const allowedSources=new Set(["company_filing","investor_relations","regulator","stock_exchange","court_registry","government_agency","audited_report","company_announcement","credible_media","other"]);
const allowedMetrics=new Set(["revenue","gross_profit","operating_profit","net_income","total_assets","total_liabilities","cash_and_equivalents","operating_cash_flow","capital_expenditure","total_debt","net_debt","dividend","employees","going_concern","auditor_opinion","debt_default","restructuring","insolvency","business_closure","expansion","other"]);
const audit=async(env,actor,action,type,entity,details={})=>env.GKE_DB.prepare("INSERT INTO gke_business_intelligence_audit(id,actor_account_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(id(),actor.id,action,type,entity,JSON.stringify(details)).run();
export async function onRequest({request,env}){
 if(!env.GKE_DB)return json({error:"Business intelligence database is not available."},503);
 if(request.method==="GET"){
  const u=new URL(request.url),provider=clean(u.searchParams.get("provider"),20).toLowerCase();
  if(provider==="sec"){
   const query=clean(u.searchParams.get("q"),100),cik=clean(u.searchParams.get("cik"),10).replace(/\\D/g,"").padStart(10,"0");
   try{
    const headers={"accept":"application/json","user-agent":"GKE Knowledge and Innovation Limited (https://sunday-okekwu-research.pages.dev/contact.html)"};
    if(cik&&cik!=="0000000000"){
     const target="https://data.sec.gov/api/xbrl/companyfacts/CIK"+cik+".json";
     const upstream=await fetch(target,{headers});if(!upstream.ok)return json({error:"SEC company facts returned HTTP "+upstream.status+"."},502);
     const facts=await upstream.json(),taxonomy=facts.facts?.["us-gaap"]||{},definitions=[
      ["Revenue",["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet"]],
      ["Operating income",["OperatingIncomeLoss"]],
      ["Net income / loss",["NetIncomeLoss","ProfitLoss"]],
      ["Total assets",["Assets"]],
      ["Total liabilities",["Liabilities"]],
      ["Cash and cash equivalents",["CashAndCashEquivalentsAtCarryingValue"]],
      ["Operating cash flow",["NetCashProvidedByUsedInOperatingActivities"]]
     ];
     const metrics=definitions.map(([label,tags])=>{for(const tag of tags){const fact=taxonomy[tag];if(!fact)continue;const units=fact.units||{},unitKey=Object.keys(units).find(k=>k==="USD")||Object.keys(units)[0];if(!unitKey)continue;const observations=(units[unitKey]||[]).filter(x=>["10-K","10-Q","20-F","40-F","6-K"].includes(x.form)).sort((a,b)=>(b.filed||"").localeCompare(a.filed||"")).slice(0,8).map(x=>({value:x.val,unit:unitKey,periodEnd:x.end,periodStart:x.start||null,filed:x.filed,form:x.form,fiscalYear:x.fy,fiscalPeriod:x.fp,accession:x.accn,frame:x.frame||null}));return {label,tag,unit:unitKey,observations};}return {label,tag:null,observations:[]};});
     return json({provider:"U.S. Securities and Exchange Commission EDGAR Company Facts",company:facts.entityName,cik:facts.cik,taxonomies:Object.keys(facts.facts||{}),retrievedAt:new Date().toISOString(),sourceUrl:target,filingSearchUrl:"https://www.sec.gov/edgar/search/",metrics,methodNote:"Primary-source XBRL facts submitted to the SEC by the registrant. Values may be amended or restated. The API does not establish that a filing is audited unless the underlying filing says so. Check the form, accession number, period, units and original filing before interpretation."});
    }
    if(query.length<2)return json({error:"Enter at least two characters of a U.S. company name or ticker."},400);
    const upstream=await fetch("https://www.sec.gov/files/company_tickers.json",{headers});if(!upstream.ok)return json({error:"SEC company directory returned HTTP "+upstream.status+"."},502);
    const directory=await upstream.json(),needle=query.toLowerCase(),matches=Object.values(directory).filter(x=>String(x.title||"").toLowerCase().includes(needle)||String(x.ticker||"").toLowerCase()===needle).slice(0,20).map(x=>({name:x.title,ticker:x.ticker,cik:String(x.cik_str).padStart(10,"0"),companyFactsUrl:"/api/business-intelligence?provider=sec&cik="+String(x.cik_str).padStart(10,"0"),secSearchUrl:"https://www.sec.gov/edgar/search/#/q="+encodeURIComponent(x.title)}));
    return json({provider:"U.S. SEC EDGAR company directory",retrievedAt:new Date().toISOString(),query,count:matches.length,matches,coverageNote:"This live machine-readable connector currently covers SEC registrants, not every private or public company worldwide."});
   }catch{return json({error:"SEC EDGAR could not be reached. Try again later or open the SEC company search directly."},502);}
  }
  if(provider==="companies-house"){
   const key=env.COMPANIES_HOUSE_API_KEY;
   if(!key)return json({error:"The UK Companies House connector is installed but not activated. Add the Companies House API key as a Cloudflare Pages Production secret named COMPANIES_HOUSE_API_KEY."},503);
   const companyNumber=clean(u.searchParams.get("company_number"),16).replace(/[^A-Za-z0-9]/g,"");
   const query=clean(u.searchParams.get("q"),100);
   if(!companyNumber&&query.length<2)return json({error:"Enter a UK company name or company number."},400);
   try{
    const auth="Basic "+btoa(key+":");
    const endpoint=companyNumber?"https://api.company-information.service.gov.uk/company/"+encodeURIComponent(companyNumber):"https://api.company-information.service.gov.uk/search/companies?q="+encodeURIComponent(query)+"&items_per_page=15";
    const response=await fetch(endpoint,{headers:{authorization:auth,accept:"application/json"}});
    if(!response.ok)return json({error:"Companies House returned HTTP "+response.status+". Check the API key and try again."},response.status===404?404:502);
    const data=await response.json();
    if(companyNumber){
     const filingResponse=await fetch("https://api.company-information.service.gov.uk/company/"+encodeURIComponent(companyNumber)+"/filing-history?items_per_page=12",{headers:{authorization:auth,accept:"application/json"}});
     const filings=filingResponse.ok?await filingResponse.json():null;
     return json({provider:"UK Companies House official company register",retrievedAt:new Date().toISOString(),company:data,filings:filings?.items||[],sourceUrl:"https://find-and-update.company-information.service.gov.uk/company/"+encodeURIComponent(companyNumber),methodNote:"Official UK registry data. Filing history and company status are not an independent audit or a real-time assessment of solvency. Open each original filing and inspect the accounts and filing type."});
    }
    return json({provider:"UK Companies House official company register",retrievedAt:new Date().toISOString(),query,count:data.items?.length||0,matches:(data.items||[]).map(x=>({name:x.title,companyNumber:x.company_number,status:x.company_status,companyType:x.company_type,incorporatedOn:x.date_of_creation,registeredOffice:x.address_snippet,companyUrl:"/api/business-intelligence?provider=companies-house&company_number="+encodeURIComponent(x.company_number),sourceUrl:"https://find-and-update.company-information.service.gov.uk/company/"+encodeURIComponent(x.company_number)}))});
   }catch{return json({error:"Companies House could not be reached. Retry later."},502);}
  }
  if(provider==="ngx"){
   const kind=clean(u.searchParams.get("kind"),20).toLowerCase()||"disclosures";
   try{
    if(kind==="compliance"){
     const target="https://ngxgroup.com/exchange/trade/investor-protection-education/x-compliance-report/";
     const response=await fetch(target,{headers:{"accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","user-agent":"Mozilla/5.0 (compatible; GKEResearchBot/1.0; +https://sunday-okekwu-research.pages.dev/)","referer":"https://ngxgroup.com/"}});if(!response.ok)return json({error:"NGX X-Compliance page returned HTTP "+response.status+"."},502);
     const html=await response.text(),links=[];const re=/<a\b[^>]*href=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi;let m;
     while((m=re.exec(html))!==null){const href=m[1].startsWith("http")?m[1]:new URL(m[1],target).toString(),title=m[2].replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&#8217;|&#x2019;/g,"’").replace(/\s+/g," ").trim();if(/ngxgroup\.com|doclib\.ngxgroup\.com/i.test(href))links.push({title:title||"NGX X-Compliance document",url:href,sourceType:"stock_exchange"});}
     return json({provider:"Nigerian Exchange (NGX) X-Compliance",retrievedAt:new Date().toISOString(),sourceUrl:target,count:links.length,documents:links,methodNote:"Official NGX compliance publication. The Exchange states that it does not guarantee accuracy or completeness. Preserve the original PDF and publication date; treat filing status and enforcement entries as exchange-reported information, not GKE's independent legal conclusion."});
    }
    const query=clean(u.searchParams.get("q"),160).toLowerCase();
    if(query.length<2)return json({error:"Enter at least two characters of an NGX-listed company or disclosure title."},400);
    const target="https://ngxgroup.com/exchange/data/corporate-disclosures/";
    const response=await fetch(target,{headers:{"accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","user-agent":"Mozilla/5.0 (compatible; GKEResearchBot/1.0; +https://sunday-okekwu-research.pages.dev/)","referer":"https://ngxgroup.com/"}});if(!response.ok)return json({error:"NGX corporate disclosures returned HTTP "+response.status+"."},502);
    const html=await response.text(),rows=[],tr=/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;let m;
    const decode=s=>s.replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&#8217;|&#x2019;/g,"’").replace(/&nbsp;/g," ").replace(/&#\d+;/g," ").replace(/\s+/g," ").trim();
    while((m=tr.exec(html))!==null){
     const row=m[1],anchors=[...row.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
     if(anchors.length<2)continue;
     const company=decode(anchors[0][2]),companyUrl=new URL(anchors[0][1],target).toString(),documentTitle=decode(anchors[1][2]),documentUrl=new URL(anchors[1][1],target).toString();
     if(!/doclib\.ngxgroup\.com|\.pdf(?:$|\?)/i.test(documentUrl))continue;
     const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)],submitted=cells.length?decode(cells[cells.length-1][1]):"";
     if((company+" "+documentTitle).toLowerCase().includes(query))rows.push({company,companyUrl,documentTitle,documentUrl,submittedAt:submitted,sourceType:"stock_exchange"});
    }
    return json({provider:"Nigerian Exchange (NGX) official Corporate Disclosures",retrievedAt:new Date().toISOString(),query,sourceUrl:target,count:rows.length,records:rows.slice(0,100),coverageNote:"Live records retrieved from the public NGX Corporate Disclosures page. The source page currently exposes a finite rendered table, so this is not a complete historical archive or a guaranteed real-time API. Verify the issuer and original PDF before recording any financial fact.",methodNote:"NGX hosts issuer-submitted announcements and reports. Hosting by an exchange does not mean the Exchange has independently audited or endorsed every statement in the document."});
   }catch(error){return json({error:"NGX retrieval failed: "+clean(error?.message||"upstream error",220)},502);}
  }
  if(provider==="gdelt"){
   const query=clean(u.searchParams.get("q"),180),timespan=clean(u.searchParams.get("timespan"),8);
   if(query.length<2)return json({error:"Enter a company, industry, country or business development to search."},400);
   if(!["1d","7d","30d","3m"].includes(timespan))return json({error:"Choose a supported period: 1d, 7d, 30d or 3m."},400);
   try{
    const target=new URL("https://api.gdeltproject.org/api/v2/doc/doc");
    target.searchParams.set("query",query);target.searchParams.set("mode","ArtList");target.searchParams.set("format","json");target.searchParams.set("maxrecords","30");target.searchParams.set("timespan",timespan);target.searchParams.set("sort","DateDesc");
    const response=await fetch(target.toString(),{headers:{accept:"application/json"}});
    if(!response.ok)return json({error:response.status===429?"The global news index is temporarily rate-limiting requests. Please try again shortly.":"Global news index returned HTTP "+response.status+"."},response.status===429?503:502);
    const data=await response.json(),articles=(data.articles||[]).filter(x=>x.url&&/^https?:\/\//i.test(x.url)).map(x=>({title:clean(x.title,500),url:x.url,domain:clean(x.domain,160),publishedAt:x.seendate||null,language:clean(x.language,20),sourceCountry:clean(x.sourcecountry,80),sourceType:"secondary_media"}));
    return json({provider:"GDELT Project DOC 2.0 global news monitoring",retrievedAt:new Date().toISOString(),query,timespan,count:articles.length,articles,methodNote:"These are secondary media articles indexed by GDELT, not verified company disclosures. GDELT coverage is broad but not exhaustive, and article inclusion is not proof that a reported event or financial allegation is true. Verify material claims against the named company, exchange, regulator or court source before publication."});
   }catch{return json({error:"The global news index could not be reached. Retry later."},502);}
  }
  const scope=u.searchParams.get("scope")==="admin"?"admin":"public",q=clean(u.searchParams.get("q"),100).toLowerCase(),country=clean(u.searchParams.get("country"),3).toUpperCase(),sector=clean(u.searchParams.get("sector"),100);
  if(scope==="admin"){
   const actor=await getFounder({request,env});if(!actor)return json({error:"Verified Founder sign-in required."},401);
   const [companies,sources,reports]=await Promise.all([
    env.GKE_DB.prepare("SELECT * FROM gke_business_entities ORDER BY created_at DESC LIMIT 300").all(),
    env.GKE_DB.prepare("SELECT s.*,e.legal_name FROM gke_business_sources s JOIN gke_business_entities e ON e.id=s.entity_id ORDER BY s.created_at DESC LIMIT 300").all(),
    env.GKE_DB.prepare("SELECT r.*,e.legal_name,s.publisher_name,s.document_title,s.source_url,s.verification_status FROM gke_business_financial_reports r JOIN gke_business_entities e ON e.id=r.entity_id JOIN gke_business_sources s ON s.id=r.source_id WHERE r.report_status='pending_review' ORDER BY r.created_at ASC LIMIT 200").all()
   ]);
   return json({companies:companies.results||[],pendingSources:(sources.results||[]).filter(x=>x.verification_status==='pending'),verifiedSources:(sources.results||[]).filter(x=>x.verification_status==='verified'),pendingReports:reports.results||[],asOf:new Date().toISOString()});
  }
  const clauses=["r.report_status='published'","s.verification_status='verified'"],args=[];
  if(q){clauses.push("(lower(e.legal_name) LIKE ? OR lower(e.trading_name) LIKE ? OR lower(r.metric_label) LIKE ? OR lower(s.document_title) LIKE ?)");args.push("%"+q+"%","%"+q+"%","%"+q+"%","%"+q+"%");}
  if(country){clauses.push("e.country_code=?");args.push(country);}
  if(sector){clauses.push("e.industry_sector=?");args.push(sector);}
  const rows=await env.GKE_DB.prepare("SELECT r.id,r.report_type,r.metric_code,r.metric_label,r.period_start,r.period_end,r.published_at,r.value_numeric,r.value_text,r.currency_code,r.unit_label,r.scale_label,r.accounting_basis,r.audit_status,r.comparison_period,r.source_page,r.analyst_note,r.published_at_gke,e.legal_name,e.trading_name,e.country_code,e.jurisdiction,e.industry_sector,e.exchange_ticker,s.publisher_name,s.document_title,s.source_url,s.document_reference,s.published_at AS source_published_at,s.retrieved_at FROM gke_business_financial_reports r JOIN gke_business_entities e ON e.id=r.entity_id JOIN gke_business_sources s ON s.id=r.source_id WHERE "+clauses.join(" AND ")+" ORDER BY COALESCE(r.period_end,r.published_at_gke) DESC LIMIT 100").bind(...args).all();
  return json({platform:"GKE Global Business & Financial Intelligence",asOf:new Date().toISOString(),count:(rows.results||[]).length,records:rows.results||[],methodology:"Public records are limited to reports whose underlying source has been verified and whose record has been published by GKE. Values are transcribed from the cited source; GKE does not audit the company or independently certify the company's accounts. Read the source document and reporting basis before drawing conclusions."});
 }
 if(request.method!=="POST")return json({error:"Method not allowed."},405);
 if(!isSameOriginRequest(request))return json({error:"Request origin rejected."},403);
 const actor=await getFounder({request,env});if(!actor)return json({error:"Verified Founder sign-in required."},401);
 let b;try{b=await request.json()}catch{return json({error:"Invalid JSON."},400)}
 try{
  if(b.action==="company_create"){
   const name=clean(b.legalName,240),country=clean(b.countryCode,3).toUpperCase(),website=clean(b.websiteUrl,500);
   if(name.length<2||!/^[A-Z]{2,3}$/.test(country))return json({error:"Enter a legal business name and valid 2- or 3-letter country code."},400);
   if(website&&!/^https:\/\//i.test(website))return json({error:"Company website must use HTTPS."},400);
   const key=id();await env.GKE_DB.prepare("INSERT INTO gke_business_entities(id,legal_name,trading_name,country_code,jurisdiction,industry_sector,exchange_ticker,lei,website_url,created_by_account_id) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(key,name,clean(b.tradingName,240),country,clean(b.jurisdiction,160),clean(b.industrySector,120),clean(b.exchangeTicker,40),clean(b.lei,40),website,actor.id).run();
   await audit(env,actor,"company_created","company",key,{legalName:name,countryCode:country});return json({ok:true,id:key});
  }
  if(b.action==="source_create"){
   const entity=clean(b.entityId,80),type=clean(b.sourceType,40),url=clean(b.sourceUrl,1000),publisher=clean(b.publisherName,240),title=clean(b.documentTitle,400);
   if(!allowedSources.has(type)||!/^https:\/\//i.test(url)||!publisher||!title)return json({error:"Select a source type and provide the publisher, document title and HTTPS source URL."},400);
   const exists=await env.GKE_DB.prepare("SELECT id FROM gke_business_entities WHERE id=?").bind(entity).first();if(!exists)return json({error:"Business not found."},404);
   const key=id();await env.GKE_DB.prepare("INSERT INTO gke_business_sources(id,entity_id,source_type,publisher_name,document_title,source_url,document_reference,published_at,evidence_note,created_by_account_id) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(key,entity,type,publisher,title,url,clean(b.documentReference,200),clean(b.publishedAt,40),clean(b.evidenceNote,2000),actor.id).run();
   await audit(env,actor,"source_submitted","source",key,{entityId:entity,sourceType:type,url});return json({ok:true,id:key});
  }
  if(b.action==="source_review"){
   const sourceId=clean(b.sourceId,80),decision=clean(b.decision,20);if(!["verified","rejected"].includes(decision))return json({error:"Invalid source decision."},400);
   const result=await env.GKE_DB.prepare("UPDATE gke_business_sources SET verification_status=?,verified_by_account_id=?,verified_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND verification_status='pending'").bind(decision,actor.id,sourceId).run();
   if(!result.meta?.changes)return json({error:"Pending source not found or already reviewed."},404);
   await audit(env,actor,"source_"+decision,"source",sourceId,{decision,reviewNote:clean(b.reviewNote,1500)});return json({ok:true});
  }
  if(b.action==="report_create"){
   const entity=clean(b.entityId,80),source=clean(b.sourceId,80),metric=clean(b.metricCode,50),label=clean(b.metricLabel,160),type=clean(b.reportType,40),value=(b.valueNumeric===""||b.valueNumeric===null||b.valueNumeric===undefined)?null:Number(b.valueNumeric);
   if(!allowedMetrics.has(metric)||!["annual","interim","quarterly","monthly","regulatory_filing","event_disclosure","other"].includes(type)||!label)return json({error:"Select a valid report type and financial metric."},400);
   if(value!==null&&!Number.isFinite(value))return json({error:"Numeric value must be a valid number."},400);
   const sourceRow=await env.GKE_DB.prepare("SELECT id,entity_id,source_type,verification_status FROM gke_business_sources WHERE id=?").bind(source).first();
   if(!sourceRow||sourceRow.entity_id!==entity||sourceRow.verification_status!=="verified")return json({error:"A source must be verified before its financial figures can be submitted."},400);
   if(["credible_media","other"].includes(sourceRow.source_type))return json({error:"Secondary media and unclassified sources cannot support a GKE financial fact record. Register the original company filing, regulator, exchange or government document instead. Media coverage must remain separately labelled as secondary reporting."},400);
   const key=id();await env.GKE_DB.prepare("INSERT INTO gke_business_financial_reports(id,entity_id,source_id,report_type,metric_code,metric_label,period_start,period_end,published_at,value_numeric,value_text,currency_code,unit_label,scale_label,accounting_basis,audit_status,comparison_period,source_page,analyst_note,created_by_account_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(key,entity,source,type,metric,label,clean(b.periodStart,20),clean(b.periodEnd,20),clean(b.sourcePublishedAt,40),value,clean(b.valueText,300),clean(b.currencyCode,3).toUpperCase(),clean(b.unitLabel,60),clean(b.scaleLabel,30),clean(b.accountingBasis,120),["audited","reviewed","unaudited","not_stated","not_applicable"].includes(b.auditStatus)?b.auditStatus:"not_stated",clean(b.comparisonPeriod,80),clean(b.sourcePage,80),clean(b.analystNote,2500),actor.id).run();
   await audit(env,actor,"financial_record_submitted","report",key,{entityId:entity,sourceId:source,metricCode:metric});return json({ok:true,id:key});
  }
  if(b.action==="report_publish"){
   const reportId=clean(b.reportId,80),row=await env.GKE_DB.prepare("SELECT r.id,s.verification_status FROM gke_business_financial_reports r JOIN gke_business_sources s ON s.id=r.source_id WHERE r.id=? AND r.report_status='pending_review'").bind(reportId).first();
   if(!row||row.verification_status!=="verified")return json({error:"The report must have a verified source and be awaiting review."},400);
   const result=await env.GKE_DB.prepare("UPDATE gke_business_financial_reports SET report_status='published',reviewed_by_account_id=?,reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),published_at_gke=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND report_status='pending_review'").bind(actor.id,reportId).run();
   if(!result.meta?.changes)return json({error:"Report could not be published."},409);
   await audit(env,actor,"report_published","report",reportId,{sourceVerified:true});return json({ok:true});
  }
  return json({error:"Unknown business-intelligence action."},404);
 }catch(error){return json({error:"Business intelligence operation failed. Check required fields and database migration 0032.",detail:clean(error?.message,300)},503);}
}
