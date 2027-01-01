const H={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=300","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:H});
const clean=(v,n)=>String(v??"").trim().slice(0,n);
const fail=(message,status=400)=>reply({error:message},status);

export async function onRequestGet({request}){
  const u=new URL(request.url);
  const provider=clean(u.searchParams.get("provider"),20).toLowerCase();
  const retrievedAt=new Date().toISOString();
  try{
    if(provider==="worldbank"){
      const country=clean(u.searchParams.get("country")||"NGA",3).toUpperCase();
      const indicator=clean(u.searchParams.get("indicator"),40).toUpperCase();
      const from=clean(u.searchParams.get("from"),4),to=clean(u.searchParams.get("to"),4);
      if(!/^[A-Z]{2,3}$/.test(country))return fail("Country must be a two- or three-letter ISO code.");
      if(!/^[A-Z0-9.]{2,40}$/.test(indicator))return fail("A valid World Bank indicator code is required.");
      if((from&&!/^\d{4}$/.test(from))||(to&&!/^\d{4}$/.test(to)))return fail("Years must use four digits.");
      const period=from?(to?from+":"+to:from):(to?to:"");
      const target=new URL("https://api.worldbank.org/v2/country/"+encodeURIComponent(country)+"/indicator/"+encodeURIComponent(indicator));
      target.searchParams.set("format","json");target.searchParams.set("per_page","100");
      if(period)target.searchParams.set("date",period);
      const upstream=await fetch(target,{headers:{"accept":"application/json","user-agent":"GKE-Research-Data-Connector/1.0 (+https://sunday-okekwu-research.pages.dev)"}});
      if(!upstream.ok)return fail("World Bank returned HTTP "+upstream.status+".",502);
      const payload=await upstream.json();
      if(!Array.isArray(payload)||!Array.isArray(payload[1]))return fail("World Bank returned an unrecognised response. Check the country and indicator code.",502);
      const meta=payload[0]||{},observations=payload[1].map(x=>({country:x.country?.value,countryCode:x.countryiso3code||x.country?.id,indicator:x.indicator?.value,indicatorCode:x.indicator?.id,year:x.date,value:x.value,unit:x.unit,observationStatus:x.obs_status,decimalPlaces:x.decimal,sourceNote:x.indicator?.sourceNote,sourceOrganization:x.indicator?.sourceOrganization}));
      return reply({provider:"World Bank Indicators API v2",source:"https://api.worldbank.org/v2",sourceUrl:target.href,retrievedAt,metadata:{page:Number(meta.page||1),pages:Number(meta.pages||1),total:Number(meta.total||0),country,indicator,period:period||"all available years"},observations,methodNote:"Values are reproduced from the World Bank API. Check indicator definition, source note, units, observation status, revision date and missing-value treatment before analysis or publication.",attribution:"Source: World Bank, World Development Indicators / relevant World Bank database. Retrieved through the GKE Research Data Connector."});
    }
    if(provider==="crossref"){
      const query=clean(u.searchParams.get("query"),240);
      const doi=clean(u.searchParams.get("doi"),180).replace(/^https?:\/\/(dx\.)?doi\.org\//i,"");
      if(!query&&!doi)return fail("Supply a bibliographic query or DOI.");
      const target=new URL(doi?"https://api.crossref.org/works/"+encodeURIComponent(doi):"https://api.crossref.org/works");
      if(query){target.searchParams.set("query.bibliographic",query);target.searchParams.set("rows","20");target.searchParams.set("select","DOI,title,author,published,created,container-title,publisher,type,URL,volume,issue,page,abstract,license,relation,update-policy");}
      const upstream=await fetch(target,{headers:{"accept":"application/json","user-agent":"GKE-Research-Metadata/1.0 (https://sunday-okekwu-research.pages.dev)"}});
      if(!upstream.ok)return fail("Crossref returned HTTP "+upstream.status+".",502);
      const payload=await upstream.json(),message=payload.message||{};
      const raw=doi?[message]:message.items||[];
      const records=raw.map(x=>({doi:x.DOI||null,title:Array.isArray(x.title)?x.title[0]:x.title||null,authors:(x.author||[]).map(a=>({given:a.given||"",family:a.family||"",orcid:a.ORCID||null,affiliation:a.affiliation||[]})),published:x.published?.['date-parts']?.[0]||x.created?.['date-parts']?.[0]||null,containerTitle:Array.isArray(x['container-title'])?x['container-title'][0]:null,publisher:x.publisher||null,type:x.type||null,url:x.URL||null,volume:x.volume||null,issue:x.issue||null,page:x.page||null,abstract:x.abstract||null,license:x.license||[],updatedBy:x['update-to']||[]}));
      return reply({provider:"Crossref REST API",source:"https://api.crossref.org",sourceUrl:target.href,retrievedAt,total:doi?records.length:Number(message['total-results']||records.length),records,methodNote:"Crossref metadata is deposited by publishers and trusted sources; it may be incomplete, delayed or incorrect. Verify the publisher's version of record and DOI resolution before citing.",attribution:"Bibliographic metadata retrieved from Crossref REST API. No Crossref membership or DOI registration is implied."});
    }
    return fail("Supported providers are worldbank and crossref.");
  }catch{return fail("The external research data provider could not be reached or returned invalid data.",502);}
}
