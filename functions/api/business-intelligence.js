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
  const u=new URL(request.url),scope=u.searchParams.get("scope")==="admin"?"admin":"public",q=clean(u.searchParams.get("q"),100).toLowerCase(),country=clean(u.searchParams.get("country"),3).toUpperCase(),sector=clean(u.searchParams.get("sector"),100);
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
   const sourceRow=await env.GKE_DB.prepare("SELECT id,entity_id,verification_status FROM gke_business_sources WHERE id=?").bind(source).first();
   if(!sourceRow||sourceRow.entity_id!==entity||sourceRow.verification_status!=="verified")return json({error:"A source must be verified before its financial figures can be submitted."},400);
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
