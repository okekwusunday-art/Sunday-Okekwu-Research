const $=s=>document.querySelector(s),form=$("#pp-lookup"),status=$("#pp-status");
let currentStudentCode="",nextLedgerOffset=0;
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function money(minor,currency){try{return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(Number(minor||0)/100);}catch{return currency+" "+(Number(minor||0)/100).toFixed(2);}}
function table(headers,rows,empty){if(!rows.length)return '<div class="pp-empty">'+esc(empty)+'</div>';return '<table class="pp-table"><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.join("")+'</tbody></table>';}
function date(v){if(!v)return "—";const d=new Date(v+"T00:00:00");return Number.isNaN(d.getTime())?v:d.toLocaleDateString();}
function showStatus(message,type=""){status.textContent=message;status.className="pp-status "+type;}
async function loadStatement(code,callbackReference=""){
 const response=await fetch("/api/schoolpay-parent",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({studentPaymentCode:code,ledgerOffset:0})});
 const data=await response.json().catch(()=>({error:"The server returned an invalid response."}));
 if(!response.ok)throw new Error(data.error||"Student statement could not be opened.");
 render(data);
 if(callbackReference){
  const verification=await fetch("/api/paystack?action=verify&reference="+encodeURIComponent(callbackReference),{credentials:"same-origin",cache:"no-store"});
  const result=await verification.json().catch(()=>({error:"Payment verification returned an invalid response."}));
  if(!verification.ok)throw new Error(result.error||"Paystack has not confirmed this payment yet.");
  sessionStorage.removeItem("gke_schoolpay_student_code");
  history.replaceState(null,"",location.pathname);
  const refreshed=await fetch("/api/schoolpay-parent",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({studentPaymentCode:code,ledgerOffset:0})});
  const latest=await refreshed.json().catch(()=>({error:"The updated statement could not be loaded."}));
  if(refreshed.ok)render(latest);
  showStatus("Paystack payment verified and posted to the student's account. The school bears the actual Paystack processing fee; GKE's 2% is recorded separately.","success");
 }else showStatus("Access verified. This statement belongs to the student linked to your verified guardian account.","success");
}
form.addEventListener("submit",async e=>{e.preventDefault();const btn=form.querySelector("button");btn.disabled=true;btn.textContent="Checking access…";$("#pp-result").classList.add("pp-hidden");showStatus("Checking your GKE account and the school's guardian verification record…");try{currentStudentCode=$("#pp-code").value.trim().toUpperCase();await loadStatement(currentStudentCode);}catch(err){showStatus(err.message,"error");}finally{btn.disabled=false;btn.textContent="View student statement";}});
function ledgerRow(x){const when=x.payment_date||x.created_at,method=String(x.payment_method||"").replace(/_/g," ");return '<tr><td>'+esc(when?new Date(when).toLocaleDateString():"—")+'</td><td>'+esc(x.description)+'</td><td>'+esc(String(x.source_type||"").replace(/_/g," "))+'</td><td>'+esc(x.payment_received_from||"—")+'</td><td>'+esc(method||"—")+'</td><td>'+esc(String(x.source_reference||"").replace(/^offline:/,"")||"—")+'</td><td>'+esc(money(x.debit_minor,x.currency))+'</td><td>'+esc(money(x.credit_minor,x.currency))+'</td></tr>';}
function render(d){
 const directPanel=$("#pp-direct-transfer"),directDetails=$("#pp-direct-transfer-details"),direct=d.directTransferAccount;
 if(directPanel&&directDetails){directPanel.classList.toggle("pp-hidden",!direct);directDetails.innerHTML=direct?'<strong>Bank:</strong> '+esc(direct.bankName)+'<br><strong>Account name:</strong> '+esc(direct.accountName)+'<br><strong>Account number:</strong> <span style="font-size:18px;font-weight:800">'+esc(direct.accountNumber)+'</span><br><strong>Currency:</strong> '+esc(direct.currency)+'<br><strong>Payment reference:</strong> <span style="font-size:18px;font-weight:800">'+esc(direct.studentPaymentReference)+'</span><p>After transferring, keep your bank receipt. The school will verify the funds and record the payment in the student account. A transfer is not treated as confirmed until the school reconciles it.</p>':'The school’s direct-transfer account is not yet verified or available.';}

 $("#pp-result").classList.remove("pp-hidden");
 $("#pp-school").textContent=d.school.name+" · "+d.school.schoolCode;
 $("#pp-student").textContent=[d.student.firstName,d.student.otherNames,d.student.lastName].filter(Boolean).join(" ");
 $("#pp-class").textContent=[d.student.className,d.student.campusName,d.student.status].filter(Boolean).join(" · ");
 const currencies=Object.entries(d.totals||{});
 $("#pp-metrics").innerHTML=currencies.length?currencies.map(([currency,v])=>'<div class="pp-metric"><span>ASSESSED FEES</span><strong>'+esc(money(v.assessedMinor,currency))+'</strong></div><div class="pp-metric"><span>PAYMENTS / CREDITS</span><strong>'+esc(money(v.paidAndCreditedMinor,currency))+'</strong></div><div class="pp-metric"><span>OUTSTANDING BALANCE</span><strong>'+esc(money(v.balanceMinor,currency))+'</strong></div>'+(Number(v.creditBalanceMinor||0)>0?'<div class="pp-metric"><span>ACCOUNT CREDIT</span><strong>'+esc(money(v.creditBalanceMinor,currency))+'</strong></div>':'')).join(""):'<div class="pp-empty">No financial entries have been recorded for this student yet.</div>';
 $("#pp-terms").innerHTML=table(["Academic session","Term","Opens","Closes","Resumes"],(d.terms||[]).map(x=>'<tr><td>'+esc(x.academic_session)+'</td><td>'+esc(x.term_name)+'</td><td>'+esc(date(x.starts_on))+'</td><td>'+esc(date(x.ends_on))+'</td><td>'+esc(date(x.resumes_on))+'</td></tr>'),"No academic terms have been published by the school.");
 const paymentPanel=$("#pp-payment"),paymentForm=$("#pp-payment-form"),termSelect=$("#pp-payment-term"),amountInput=$("#pp-payment-amount"),limit=$("#pp-payment-limit");
 if(paymentPanel&&paymentForm){
  const balances=(d.termBalances||[]).filter(x=>x.currency==="NGN"&&Number(x.balance_minor)>0);
  paymentPanel.classList.toggle("pp-hidden",d.collectionStatus!=="enabled"||!balances.length);
  termSelect.innerHTML='<option value="">Choose term</option>'+balances.map(x=>'<option value="'+esc(x.term_id)+'" data-balance="'+Number(x.balance_minor)+'">'+esc(x.academic_session+' · '+x.term_name+' · '+money(x.balance_minor,'NGN')+' outstanding')+'</option>').join("");
  if(balances.length){termSelect.value=balances[0].term_id;amountInput.max=(Number(balances[0].balance_minor)/100).toFixed(2);limit.textContent="Outstanding for selected term: "+money(balances[0].balance_minor,'NGN')+". Your payment cannot exceed this balance.";}
  else limit.textContent=d.collectionStatus==="enabled"?"No NGN term balance is available for online payment.":"Online checkout is not yet enabled by the school.";
  termSelect.onchange=()=>{const selected=balances.find(x=>x.term_id===termSelect.value);if(selected){amountInput.max=(Number(selected.balance_minor)/100).toFixed(2);limit.textContent="Outstanding for selected term: "+money(selected.balance_minor,'NGN')+". Your payment cannot exceed this balance.";}};
 }

 $("#pp-assessments").innerHTML=table(["Fee item","Academic term","Amount","Recorded"],(d.assessments||[]).map(x=>'<tr><td>'+esc(x.description)+'</td><td>'+esc([x.academic_session,x.term_name].filter(Boolean).join(" · ")||"General")+'</td><td>'+esc(money(x.amount_minor,x.currency))+'</td><td>'+esc(new Date(x.created_at).toLocaleDateString())+'</td></tr>'),"No fee assessments have been recorded.");
 $("#pp-ledger").innerHTML=table(["Payment date","Description","Record type","Payer","Method","Receipt / reference","Debit","Credit"],(d.ledger||[]).map(ledgerRow),"No account activity has been recorded.");nextLedgerOffset=(Number(d.ledgerOffset)||0)+(d.ledger||[]).length;const more=$("#pp-load-more");if(more)more.hidden=!d.ledgerHasMore;
}

const moreButton=$("#pp-load-more");
if(moreButton)moreButton.addEventListener("click",async()=>{
 moreButton.disabled=true;moreButton.textContent="Loading older entries…";
 try{
  const response=await fetch("/api/schoolpay-parent",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({studentPaymentCode:currentStudentCode,ledgerOffset:nextLedgerOffset})});
  const data=await response.json().catch(()=>({error:"The server returned an invalid response."}));
  if(!response.ok)throw new Error(data.error||"Older entries could not be loaded.");
  const body=$("#pp-ledger table tbody");
  (data.ledger||[]).forEach(row=>body.insertAdjacentHTML("beforeend",ledgerRow(row)));
  nextLedgerOffset+= (data.ledger||[]).length;
  moreButton.hidden=!data.ledgerHasMore;
 }catch(error){showStatus(error.message,"error");}
 finally{moreButton.disabled=false;moreButton.textContent="Load older entries";}
});

const printButton=$("#pp-print");if(printButton)printButton.addEventListener("click",()=>window.print());

const disputeForm=$("#pp-dispute");
if(disputeForm)disputeForm.addEventListener("submit",async e=>{
 e.preventDefault();
 const button=disputeForm.querySelector("button"),target=$("#pp-dispute-status");
 button.disabled=true;button.textContent="Sending report…";target.textContent="";
 try{
  const payload=Object.fromEntries(new FormData(disputeForm).entries());
  payload.action="raise-dispute";payload.studentPaymentCode=$("#pp-code").value.trim().toUpperCase();
  const response=await fetch("/api/schoolpay-parent",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({error:"The server returned an invalid response."}));
  if(!response.ok)throw new Error(data.error||"Report could not be sent.");
  target.textContent=data.message+" Reference: "+data.disputeReference;disputeForm.reset();
 }catch(err){target.textContent=err.message;}
 finally{button.disabled=false;button.textContent="Send report to school";}
});


const paymentForm=$("#pp-payment-form");
if(paymentForm)paymentForm.addEventListener("submit",async e=>{
 e.preventDefault();const button=paymentForm.querySelector("button"),target=$("#pp-payment-status"),termId=$("#pp-payment-term").value,naira=Number($("#pp-payment-amount").value);
 if(!termId||!Number.isFinite(naira)||naira<=0||Math.abs(naira*100-Math.round(naira*100))>0.000001){target.textContent="Choose a term and enter a valid amount with no more than two decimal places.";return;}
 button.disabled=true;button.textContent="Preparing secure checkout…";target.textContent="";
 try{
  const amountMinor=Math.round(naira*100);
  if(amountMinor>Number($("#pp-payment-amount").max)*100+0.01)throw Error("The amount exceeds the outstanding balance for this term.");
  const response=await fetch("/api/paystack?action=initialize",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({type:"schoolpay",studentPaymentCode:currentStudentCode,termId,amountMinor,currency:"NGN"})});
  const data=await response.json().catch(()=>({error:"The payment service returned an invalid response."}));
  if(!response.ok)throw Error(data.error||"Secure checkout could not be started.");
  sessionStorage.setItem("gke_schoolpay_student_code",currentStudentCode);
  target.textContent="Opening Paystack secure checkout. Your parent checkout amount is unchanged.";
  location.assign(data.authorizationUrl);
 }catch(error){target.textContent=error.message;button.disabled=false;button.textContent="Continue to secure Paystack checkout";}
});
const callbackParams=new URLSearchParams(location.search),callbackReference=callbackParams.get("reference"),savedStudentCode=sessionStorage.getItem("gke_schoolpay_student_code");
if(callbackParams.get("schoolpay_return")==="1"&&callbackReference&&savedStudentCode){
 currentStudentCode=savedStudentCode;$("#pp-code").value=savedStudentCode;
 const button=form.querySelector("button");button.disabled=true;showStatus("Paystack returned your transaction. Verifying the payment with the provider…");
 loadStatement(savedStudentCode,callbackReference).catch(error=>showStatus(error.message,"error")).finally(()=>{button.disabled=false;});
}
function parentPortalConnectivity(){const online=navigator.onLine;const lookup=form?.querySelector("button[type=submit]");const dispute=disputeForm?.querySelector("button[type=submit]");if(lookup)lookup.disabled=!online;if(dispute)dispute.disabled=!online;if(!online)showStatus("You are offline. Parent authentication, statement access and account reports require a live connection.","error");else if(status.textContent.startsWith("You are offline."))showStatus("Connection restored. You can now request the current student statement.");}
addEventListener("online",parentPortalConnectivity);addEventListener("offline",parentPortalConnectivity);parentPortalConnectivity();
