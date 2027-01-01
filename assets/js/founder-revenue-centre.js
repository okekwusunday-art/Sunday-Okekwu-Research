(()=> {
"use strict";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const number=value=>Number(value||0);
const money=(minor,currency="NGN")=>{try{return new Intl.NumberFormat("en-NG",{style:"currency",currency:String(currency||"NGN").toUpperCase(),maximumFractionDigits:2}).format(number(minor)/100);}catch{return (number(minor)/100).toFixed(2)+" "+String(currency||"");}};
const group=(rows,amountField,currencyField="currency",filter=()=>true)=>{const map=new Map();for(const row of rows||[]){if(!filter(row))continue;const c=String(row[currencyField]||"NGN").toUpperCase();map.set(c,(map.get(c)||0)+number(row[amountField]));}return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));};
const currencyLines=entries=>entries.length?entries.map(([c,n])=>'<span class="rc-currency-line">'+money(n,c)+'</span>').join(""):"<span class=\"rc-muted\">No recorded amount</span>";
async function api(url){const response=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{"accept":"application/json"}});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||"Request failed ("+response.status+").");return data;}
function card(label,value,note){return '<article class="rc-card"><p class="rc-kpi-label">'+esc(label)+'</p><div class="rc-kpi-value">'+value+'</div><p class="rc-note">'+esc(note)+'</p></article>';}
function render(data){
 const p=data.publicationSummary||{};
 const receiptSummary=data.receiptSummary||[];
 const receiptRecords=data.receipts||[];
 const verified=group(receiptSummary,"amount_minor","currency",r=>r.receipt_status==="verified");
 const pending=group(receiptSummary,"amount_minor","currency",r=>r.receipt_status==="pending");
 const rejected=group(receiptSummary,"amount_minor","currency",r=>r.receipt_status==="rejected");
 const market=(data.marketplaceOrders||[]);
 const paidMarket=market.filter(o=>["paid","processing","fulfilled"].includes(String(o.order_status||"").toLowerCase()));
 const marketFees=group(paidMarket,"platform_fee_minor");
 const schoolCommissions=data.affiliateCommissions||[];
 const payableSchool=group(schoolCommissions,"commission_minor","currency",x=>x.commission_status==="payable");
 const paidSchool=group(schoolCommissions,"commission_minor","currency",x=>x.commission_status==="paid");
 const reversedSchool=group(schoolCommissions,"commission_minor","currency",x=>x.commission_status==="reversed");
 const pubAffiliate=number(p.affiliate_payable_minor);
 const pubGross=number(p.gross_paid_minor);
 $("rcKpis").innerHTML=[
  card("GKE publication fee accrued",money(p.gke_fee_minor,"NGN"),"Paid publication orders · full aggregate from the publication ledger."),
  card("Verified SchoolPay remittances",currencyLines(verified),"Founder-verified GKE service-charge receipts only; not gross school fees."),
  card("Marketplace GKE fees",currencyLines(marketFees),"Calculated from paid/processing/fulfilled orders in the latest returned sample of up to 150."),
  card("Publication gross sales",money(pubGross,"NGN"),"Gross value of paid publication orders; most of this is allocated to publishers and affiliates, not GKE."),
  card("Publication affiliate allocation",money(pubAffiliate,"NGN"),"Recorded affiliate payable from paid publication orders; this is an obligation, not revenue."),
  card("Pending SchoolPay remittances",currencyLines(pending),"School-submitted receipts awaiting independent Founder verification.")
 ].join("");
 const receiptRows=receiptRecords.map(r=>'<div class="rc-item"><strong>'+esc(r.receipt_status||"unknown").toUpperCase()+' · '+esc(r.school_name||"School")+'</strong><p>'+money(r.amount_minor,r.currency)+' · '+esc(r.payment_channel||"channel not recorded")+'</p><p class="rc-note">Submitted: '+esc(r.created_at||"—")+' · School reference: '+esc(r.payer_reference||"—")+' · GKE bank reference: '+esc(r.gke_bank_reference||"Not recorded")+'</p></div>');
 $("rcReceipts").innerHTML=receiptRows.join("")||'<p class="rc-muted">No SchoolPay GKE service-charge receipts have been submitted.</p>';
 const affiliateHtml=[
  '<div class="rc-item"><strong>SchoolPay affiliate commissions payable</strong><p>'+currencyLines(payableSchool)+'</p><p class="rc-note">Latest returned commission records; payable status only.</p></div>',
  '<div class="rc-item"><strong>SchoolPay affiliate commissions paid</strong><p>'+currencyLines(paidSchool)+'</p></div>',
  '<div class="rc-item"><strong>SchoolPay commissions reversed</strong><p>'+currencyLines(reversedSchool)+'</p></div>',
  '<div class="rc-item"><strong>Publication affiliate allocation</strong><p>'+money(pubAffiliate,"NGN")+'</p><p class="rc-note">Aggregate from the publication-order summary.</p></div>'
 ];
 $("rcAffiliate").innerHTML=affiliateHtml.join("");
 const streams=[
  ["Digital publishing and books","Ledger available","Paid publication orders and GKE platform-fee allocation are recorded.","Complete product catalogue, verify live Paystack credentials and bank settlement; expand publication discovery." ,"ready"],
  ["SchoolPay","Financial ledger available","School fee orders are tracked separately; GKE service-charge remittances have pending/verified/rejected states.","Run a controlled school pilot and reconcile every verified receipt against the GKE bank statement.","ready"],
  ["Multi-vendor marketplace","Partially connected","Marketplace order and fee fields exist; public marketplace page still identifies seller checkout as not connected.","Complete seller listings, checkout, order fulfilment, refunds, moderation and payout controls before launch.","partial"],
  ["Affiliate network","Partially connected","Publication affiliate allocations and SchoolPay referral commissions are recorded in existing ledgers.","Complete general referral attribution, fraud review, affiliate terms and payout reconciliation.","partial"],
  ["Research intelligence reports","Publication route available","Research reports can be sold as publications where a verified product and checkout are configured; no separate institutional report billing is evidenced.","Add report product types, institutional licensing, access control and invoicing.","partial"],
  ["Institutional advertising and sponsorship","Not connected","No verified sponsorship billing or paid-placement ledger is currently exposed by the payment endpoint.","Build labelled placement inventory, contracts, billing, campaign dates and proof-of-delivery records.","off"],
  ["Professional learning and training","Not connected","No course enrolment, training checkout or attendance-to-payment ledger is currently exposed.","Build course catalogue, enrolment, delivery records, certificates and payment reconciliation.","off"],
  ["Artisan services and premium listings","Not connected","GKE Local public interface exists, but this payment endpoint does not expose live artisan registration or premium-listing receipts.","Connect artisan onboarding, one-time registration billing, optional recurring promotion and booking records.","off"]
 ];
 $("rcStreams").innerHTML=streams.map(s=>'<tr><td><strong>'+esc(s[0])+'</strong></td><td><span class="rc-status '+s[4]+'">'+esc(s[1])+'</span></td><td>'+esc(s[2])+'</td><td>'+esc(s[3])+'</td></tr>').join("");
 const marketItems=market.slice(0,20).map(o=>'<div class="rc-item"><strong>'+esc(o.buyer_name||"Marketplace buyer")+' · '+esc(o.order_status)+'</strong><p>'+money(o.gross_amount_minor,o.currency)+' gross · '+money(o.platform_fee_minor,o.currency)+' GKE fee · '+money(o.seller_amount_minor,o.currency)+' seller allocation</p><p class="rc-note">'+esc(o.payment_provider||"Provider not recorded")+' · '+esc(o.provider_reference||"No provider reference")+' · '+esc(o.created_at||"")+'</p></div>');
 $("rcMarketplace").innerHTML=marketItems.join("")||'<p class="rc-muted">No marketplace payment orders are recorded in the returned data.</p>';
 const schoolSummary=data.schoolOrderSummary||[];
 const schoolHtml=schoolSummary.map(x=>'<div class="rc-item"><strong>'+esc(x.order_status||"unknown").toUpperCase()+' · '+esc(x.currency||"")+'</strong><p>'+number(x.transactions)+' orders · '+money(x.amount_minor,x.currency)+'</p></div>');
 const settlements=data.settlementSummary||[];
 const settlementHtml=settlements.map(x=>'<div class="rc-item"><strong>School settlement · '+esc(x.settlement_status||"unknown")+' · '+esc(x.currency||"")+'</strong><p>'+number(x.settlements)+' records · '+money(x.gross_minor,x.currency)+' gross · '+money(x.net_minor,x.currency)+' net</p></div>');
 $("rcSchoolActivity").innerHTML=schoolHtml.concat(settlementHtml).join("")||'<p class="rc-muted">No school payment orders or settlement records are recorded.</p>';
 const rejectedCount=number((receiptSummary.find(r=>r.receipt_status==="rejected")||{}).receipts);
 $("rcAsOf").textContent="Updated "+(data.asOf?new Date(data.asOf).toLocaleString("en-NG"):"time unavailable")+" · "+number(p.total)+" publication orders · "+number(p.successful)+" successful · "+receiptRecords.length+" returned GKE remittance records · "+rejectedCount+" rejected.";
 $("rcError").hidden=true;
}
async function load(){
 const button=$("rcRefresh");button.disabled=true;button.textContent="Refreshing…";$("rcError").hidden=true;
 try{
  const me=await api("/api/auth?action=me");
  const allowed=!!(me.authenticated&&me.account&&Array.isArray(me.account.roles)&&me.account.roles.some(role=>["owner","administrator"].includes(role)));
  if(!allowed){location.replace("/admin.html");return;}
  const data=await api("/api/admin-payments");
  render(data);
 }catch(error){
  $("rcError").hidden=false;$("rcError").textContent="Financial records could not be loaded: "+error.message+" Sign in again through the Founder Control Centre if your secure session has expired. No estimated or sample figures are displayed.";
  $("rcKpis").innerHTML="";$("rcAsOf").textContent="Financial data unavailable.";
 }finally{button.disabled=false;button.textContent="Refresh financial records";}
}
$("rcRefresh").addEventListener("click",load);
const indexNowButton=$("rcIndexNow");
if(indexNowButton) indexNowButton.addEventListener("click",async()=>{
 indexNowButton.disabled=true;
 const original=indexNowButton.textContent;
 indexNowButton.textContent="Submitting URLs…";
 $("rcAsOf").textContent="Submitting the public GKE pages and published research URLs to IndexNow…";
 try{
  const response=await fetch("/api/indexnow",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json","accept":"application/json"},body:"{}"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw Error(data.error||"IndexNow did not accept the URL submission.");
  $("rcAsOf").textContent="IndexNow accepted "+number(data.submitted)+" GKE URLs for participating search engines. This is a crawl notification, not a guarantee of indexing. Google still requires sitemap discovery and Search Console.";
 }catch(error){
  $("rcAsOf").textContent="IndexNow submission was not completed: "+error.message;
 }finally{
  indexNowButton.disabled=false;
  indexNowButton.textContent=original;
 }
});
load();
})();