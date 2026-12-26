const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:H});
export async function onRequestGet({request,env}){
 if(!env.GKE_DB)return json({error:"GKE database unavailable."},503);
 const u=new URL(request.url),amount=Number(u.searchParams.get("amountNaira"));
 const minor=Math.round(amount*100);
 if(!Number.isSafeInteger(minor)||minor<=0||minor>100000000000)return json({error:"Provide a valid NGN sale amount."},400);
 try{
  const tier=await env.GKE_DB.prepare("SELECT minimum_amount_minor,commission_percent FROM gke_marketplace_commission_tiers WHERE currency='NGN' AND active=1 AND minimum_amount_minor<=? ORDER BY minimum_amount_minor DESC LIMIT 1").bind(minor).first();
  if(!tier)return json({error:"No active GKE Marketplace commission tier is configured."},503);
  const percent=Number(tier.commission_percent),fee=Math.round(minor*percent/100);
  return json({ok:true,currency:"NGN",grossAmountMinor:minor,commissionPercent:percent,commissionMinor:fee,sellerBeforeOtherDeductionsMinor:minor-fee,rateMethod:"single_rate_applied_to_entire_completed_sale",tierMinimumMinor:Number(tier.minimum_amount_minor),note:"Indicative calculation only. Commission is actually earned and posted only after a completed, verified marketplace order. Paystack fees, refunds and affiliate allocations are separate."});
 }catch{return json({error:"Marketplace commission tiers are not installed. Apply migration 0016."},503);}
}
