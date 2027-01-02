const $=s=>document.querySelector(s),msg=$("#sp-message");
let schoolId="",lastCode="",latestData=null,selectedReportClass="";
function setDefaultPaymentDate(){const el=$("#sp-payment-date");if(el&&!el.value){const d=new Date();el.value=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}}
function status(t,type=""){msg.textContent=t;msg.className="sp-status "+type;}
async function api(action,data={}){const r=await fetch("/api/schoolpay",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({action,schoolId,...data})});const d=await r.json().catch(()=>({error:"Server response was not valid JSON."}));if(!r.ok)throw new Error(d.error||"Request failed.");return d;}
async function loadSchools(){const r=await fetch("/api/schoolpay",{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Sign in to your GKE account first.");const s=$("#sp-school-select");s.innerHTML='<option value="">Select your school</option>';(d.schools||[]).forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.display_name+" · "+x.verification_status;s.append(o)});status("Signed in. "+(d.schools||[]).length+" school account(s) available.","success");if(d.schools?.length){s.value=d.schools[0].id;schoolId=s.value;await refresh();}}
async function refresh(){if(!schoolId)return;const r=await fetch("/api/schoolpay?schoolId="+encodeURIComponent(schoolId),{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load school records.");latestData=d;const onboarding=$("#sp-onboarding-status");if(onboarding){const ov=d.ownerVerification||{},pa=d.paymentAccounts||[],mandate=d.serviceChargeMandate||{};const label=x=>({pending:"Awaiting verification",verified:"Verified",manual_review:"Manual review",provider_unavailable:"Provider unavailable",rejected:"Rejected"}[x]||x||"Not submitted");onboarding.innerHTML='<strong>Registration and payment setup</strong><br>Owner identity: '+esc(label(ov.verification_status))+'<br>School direct-transfer account: '+esc(label(pa.find(x=>x.account_purpose==="direct_transfer")?.verification_status))+'<br>Online settlement account: '+esc(label(pa.find(x=>x.account_purpose==="online_settlement")?.verification_status))+'<br>GKE service-charge debit account: '+esc(label(pa.find(x=>x.account_purpose==="service_charge_debit")?.verification_status))+'<br>Mandate: '+esc(mandate.mandate_status||"Not initiated")+'<p class="sp-note">Provider mandate authorisation is not active until GKE configures an approved provider and the account holder approves the provider's secure request.</p>';}
const remittanceTerm=$("#sp-gke-remittance-term");if(remittanceTerm){const keep=remittanceTerm.value;remittanceTerm.innerHTML='<option value="">Choose term</option>'+d.terms.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.academic_session+' · '+t.term_name)+'</option>').join('');if(d.terms.some(t=>t.id===keep))remittanceTerm.value=keep;}
const scheduleTerm=$("#sp-gke-schedule-term");if(scheduleTerm){const keep=scheduleTerm.value;scheduleTerm.innerHTML='<option value="">Choose term</option>'+d.terms.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.academic_session+' · '+t.term_name)+'</option>').join('');if(d.terms.some(t=>t.id===keep))scheduleTerm.value=keep;const saved=(d.serviceChargeSchedules||[]).find(x=>x.term_id===scheduleTerm.value);for(const [id,key] of [["#sp-first-month-week","first_month_week"],["#sp-second-month-week","second_month_week"],["#sp-third-month-week","third_month_week"]]){const el=$(id);if(el)el.value=saved?String(saved[key]):"";}}
const acceptanceStatus=$("#sp-gke-accept-status"),acceptBox=$("#sp-gke-owner-accept"),acceptButton=$("#sp-gke-accept-button");
if(acceptBox&&acceptButton){const saved=(d.serviceChargeSchedules||[]).find(x=>x.term_id===($("#sp-gke-schedule-term")?.value||""));acceptBox.checked=false;acceptButton.disabled=!saved||d.schoolRole!=="owner"||Boolean(saved.owner_accepted_at);if(acceptanceStatus)acceptanceStatus.textContent=saved?.owner_accepted_at?"Owner acceptance is recorded for this term. Saving a revised schedule will require acceptance again.":(saved?"The schedule is saved but awaits the registered owner's formal acceptance.":"Save the collection-week plan first.");}
const instalmentSelect=$("#sp-gke-remittance-instalment");if(instalmentSelect){const keep=instalmentSelect.value,termId=remittanceTerm?.value||"";const rows=(d.serviceChargeInstalments||[]).filter(x=>x.term_id===termId&&x.currency==="NGN");instalmentSelect.innerHTML='<option value="">Choose instalment</option>'+rows.map(x=>{const no=Number(x.instalment_number),pct=no===1?50:no===2?30:20,remaining=Math.max(0,Number(x.target_minor||0)-Number(x.verified_minor||0)-Number(x.pending_minor||0));return '<option value="'+no+'">Instalment '+no+' · '+pct+'% · target '+esc(moneyMinor(x.target_minor,x.currency))+' · remaining '+esc(moneyMinor(remaining,x.currency))+'</option>';}).join("");if(rows.some(x=>String(x.instalment_number)===keep))instalmentSelect.value=keep;}
const classPaySelect=$("#sp-gke-remittance-class");if(classPaySelect){const keep=classPaySelect.value;classPaySelect.innerHTML='<option value="">School-wide / not allocated to a class</option>'+d.classes.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.class_name+(x.campus_name?" · "+x.campus_name:""))+'</option>').join("");if(d.classes.some(x=>x.id===keep))classPaySelect.value=keep;}
const receiptHost=$("#sp-gke-remittance-history");if(receiptHost){const receipts=d.serviceChargeReceipts||[];receiptHost.innerHTML=receipts.length?'<div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Term</th><th>Instalment</th><th>Amount</th><th>Reference</th><th>Status</th><th>Submitted</th></tr></thead><tbody>'+receipts.map(r=>{const t=d.terms.find(x=>x.id===r.term_id);return '<tr><td>'+esc(t?t.academic_session+' · '+t.term_name:'Term')+'</td><td>'+(r.instalment_number?'Instalment '+r.instalment_number:'Legacy / unallocated')+'</td><td>'+esc(moneyMinor(r.amount_minor,r.currency))+'</td><td>'+esc(r.payer_reference)+'</td><td>'+esc(r.receipt_status)+'</td><td>'+esc(new Date(r.created_at).toLocaleDateString())+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="sp-muted">No GKE payment references have been submitted yet.</p>';}
const beneficiaryHost=$("#sp-gke-beneficiary-details");if(beneficiaryHost){const account=d.gkePaymentAccount;beneficiaryHost.innerHTML=account?'<strong>GKE-designated receiving account</strong><p><strong>Bank:</strong> '+esc(account.bankName)+'</p><p><strong>Account name:</strong> '+esc(account.accountName)+'</p><p><strong>Account number:</strong> <strong style="font-size:18px;letter-spacing:.06em">'+esc(account.accountNumber)+'</strong></p><p><strong>Currency:</strong> '+esc(account.currency)+'</p><p class="sp-note">Transfer only the verified GKE service-charge amount to this designated account. Enter the bank reference below. Your payment remains pending until GKE confirms cleared funds.</p>':'<strong>GKE-designated receiving account</strong><p class="sp-muted">Official GKE receiving details are not configured for display. Do not transfer to any personal, staff or substitute account. GKE will display the approved account here after it is securely configured.</p>';}const currentSchool=(d.schools||[]).find(x=>x.id===schoolId)||{};
const monthlyAgreementHost=$("#sp-gke-accept-status");
if(monthlyAgreementHost){
 const ag=d.schoolAgreement,weekLabels=["","First week (days 1–7)","Second week (days 8–14)","Third week (days 15–21)","Fourth week (days 22–28)"];
 if(ag){monthlyAgreementHost.innerHTML="<strong>Accepted payment commitment</strong><br>Selected percentage: "+esc(ag.commitment_percentage)+"%<br>Recurring monthly payment week: "+esc(weekLabels[Number(ag.monthly_payment_week)]||"Not recorded")+"<br>Authorised representative: "+esc(ag.representative_name)+"<br>Agreement reference: "+esc(ag.agreement_reference)+"<br>Accepted: "+esc(new Date(ag.accepted_at).toLocaleString())+'<p><button type="button" class="sp-btn" id="sp-download-existing-agreement">Download Signed Agreement (PDF)</button></p>';
 const existingDownload=$("#sp-download-existing-agreement");
 if(existingDownload)existingDownload.addEventListener("click",()=>downloadSchoolAgreement({schoolName:currentSchool.display_name,representativeName:ag.representative_name,commitmentPercentage:ag.commitment_percentage,monthlyPaymentWeek:ag.monthly_payment_week,agreementVersion:ag.agreement_version,agreementReference:ag.agreement_reference,acceptedAt:ag.accepted_at}));
 }else monthlyAgreementHost.textContent="No accepted SchoolPay agreement is recorded for this school.";
}
const brandName=document.getElementById("sp-brand-name"),brandSub=document.getElementById("sp-brand-subtitle"),brandLogo=document.getElementById("sp-school-logo"),logoInput=document.getElementById("sp-logo-file");
if(brandName)brandName.textContent=currentSchool.display_name||"Your school identity";
if(brandSub)brandSub.textContent=(currentSchool.state_region?currentSchool.state_region+" · ":"")+"Private school workspace · GKE SchoolPay";
if(brandLogo){const savedLogo=localStorage.getItem("gke-school-logo:"+schoolId);brandLogo.innerHTML=savedLogo?'<img alt="School logo" src="'+savedLogo+'">':'<span>'+String(currentSchool.display_name||"SC").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()+'</span>';}
if(logoInput&&!logoInput.dataset.bound){logoInput.dataset.bound="1";logoInput.addEventListener("change",()=>{const file=logoInput.files&&logoInput.files[0];if(!file)return;if(!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)||file.size>500000){status("Choose a PNG, JPG, WEBP or SVG logo under 500 KB.","error");logoInput.value="";return;}const reader=new FileReader();reader.onload=()=>{try{localStorage.setItem("gke-school-logo:"+schoolId,String(reader.result));if(brandLogo)brandLogo.innerHTML='<img alt="School logo" src="'+String(reader.result)+'">';status("School logo preview updated in this browser. It is not yet synchronised to the GKE server or other devices.","success");}catch(e){status("The logo could not be saved in this browser. Try a smaller image.","error");}};reader.readAsDataURL(file);});}
const sessionFilter=$("#sp-report-session"),termFilter=$("#sp-report-term"),offlineTerm=$("#sp-offline-term");
if(sessionFilter){const keep=sessionFilter.value;const sessions=[...new Set(d.terms.map(t=>t.academic_session))];sessionFilter.innerHTML='<option value="">All academic sessions</option>'+sessions.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');sessionFilter.value=sessions.includes(keep)?keep:"";}
if(termFilter){const keep=termFilter.value;termFilter.innerHTML='<option value="">All terms</option>'+d.terms.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.academic_session+' · '+t.term_name)+'</option>').join('');termFilter.value=d.terms.some(t=>t.id===keep)?keep:"";}
if(offlineTerm){const keep=offlineTerm.value;offlineTerm.innerHTML='<option value="">Choose the term for this payment</option>'+d.terms.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.academic_session+' · '+t.term_name)+'</option>').join('');offlineTerm.value=d.terms.some(t=>t.id===keep)?keep:"";}
const cl=$("#sp-class-select"),fc=$("#sp-fee-class"),ft=$("#sp-fee-term"),as=$("#sp-assess-student"),at=$("#sp-assess-term"),afs=$("#sp-assess-fees");for(const el of [cl,fc])el.innerHTML=el===cl?'<option value="">Choose a class (optional)</option>':'<option value="">All classes</option>';d.classes.forEach(x=>{for(const el of [cl,fc]){const o=document.createElement("option");o.value=x.id;o.textContent=x.class_name+(x.campus_name?' · '+x.campus_name:'');el.append(o)}});ft.innerHTML='<option value="">All terms / not term-specific</option>';at.innerHTML='<option value="">Choose term</option>';d.terms.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.academic_session+' · '+x.term_name;ft.append(o);at.append(o.cloneNode(true))});if(afs){afs.innerHTML="";d.fees.filter(x=>x.is_active).forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.fee_name+" · "+moneyMinor(x.amount_minor,x.currency)+" · "+x.fee_type;afs.append(o)});}as.innerHTML='<option value="">Choose student</option>';const os=$("#sp-offline-student");if(os)os.innerHTML='<option value="">Choose student</option>';d.students.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.first_name+' '+x.last_name+(x.class_name?' · '+x.class_name:'');as.append(o);if(os)os.append(o.cloneNode(true));});const st=$("#sp-student-term");st.innerHTML='<option value="">Choose a term (optional)</option>';d.terms.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.academic_session+' · '+x.term_name;st.append(o)});const schoolProfile=(d.schools||[]).find(x=>x.id===schoolId)||{};let out='<h3>School identity</h3><p><strong>School code:</strong> '+esc(schoolProfile.school_code||'')+' · <strong>Verification:</strong> '+esc(schoolProfile.verification_status||'pending')+'</p><p><strong>Official contact:</strong> '+esc(schoolProfile.contact_email||'—')+' · '+esc(schoolProfile.contact_phone||'—')+'<br><strong>Address:</strong> '+esc(schoolProfile.address||'—')+'</p><h3>Paystack settlement authorisation and verification</h3><table class="sp-list"><thead><tr><th>Bank</th><th>Account name</th><th>Masked number</th><th>Currency</th><th>GKE review</th><th>Paystack subaccount</th><th>Owner authorisation</th></tr></thead><tbody>'+(d.bankAccounts||[]).map(x=>'<tr><td>'+esc(x.bank_name)+'</td><td>'+esc(x.account_name)+'</td><td>'+esc(x.masked_account_number)+'</td><td>'+esc(x.currency)+'</td><td>'+esc(x.verification_status)+'</td><td>'+esc(x.paystack_subaccount_status||'not created')+'</td><td>'+esc(x.owner_authorized_at?'Recorded':'Not recorded')+'</td></tr>').join('')+'</tbody></table><h3>Parent reports / disputes</h3><table class="sp-list"><thead><tr><th>Student</th><th>Issue</th><th>Status</th><th>Received</th><th>Review</th></tr></thead><tbody>'+(d.disputes||[]).map(x=>'<tr><td>'+esc((x.first_name||'')+' '+(x.last_name||''))+'</td><td>'+esc(x.category)+' · '+esc(x.description)+'</td><td>'+esc(x.dispute_status)+'</td><td>'+esc(new Date(x.created_at).toLocaleDateString())+'</td><td><button type="button" class="sp-dispute-action" data-dispute="'+esc(x.id)+'" data-status="in_review">Review</button> <button type="button" class="sp-dispute-action" data-dispute="'+esc(x.id)+'" data-status="resolved">Resolve</button></td></tr>').join('')+'</tbody></table><h3>Students</h3><table class="sp-list"><thead><tr><th>Student</th><th>Class</th><th>Code ending</th><th>Status</th><th>Parent / guardian / actions</th></tr></thead><tbody>';d.students.forEach(x=>{const g=(d.guardians||[]).find(z=>z.student_id===x.id);out+='<tr><td>'+esc(x.first_name+' '+x.last_name)+'</td><td>'+esc(x.class_name||'—')+'</td><td>•••• '+esc(x.code_hint||'—')+'</td><td>'+esc(x.student_status)+'</td><td>'+(g?esc(g.guardian_name+' · '+(g.guardian_phone||g.guardian_email||'contact not supplied')+' · '+g.verification_status)+(g.verification_status==='verified'?'':' <button type="button" class="sp-verify-guardian" data-guardian="'+esc(g.id)+'">Verify relationship</button>')+' <button type="button" class="sp-edit-record" data-edit-type="guardian" data-edit-id="'+esc(g.id)+'">Edit guardian</button>':'Not recorded')+' <button type="button" class="sp-edit-record" data-edit-type="student" data-edit-id="'+esc(x.id)+'">Edit student</button></td></tr>';});out+='</tbody></table><h3 style="margin-top:25px">Classes</h3><table class="sp-list"><thead><tr><th>Class</th><th>Campus</th><th>Action</th></tr></thead><tbody>';d.classes.forEach(x=>out+='<tr><td>'+esc(x.class_name)+'</td><td>'+esc(x.campus_name||"—")+'</td><td><button type="button" class="sp-edit-record" data-edit-type="class" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table><h3 style="margin-top:25px">Academic terms</h3><table class="sp-list"><thead><tr><th>Session</th><th>Term</th><th>Starts</th><th>Ends</th><th>Resumes</th><th>Action</th></tr></thead><tbody>';d.terms.forEach(x=>out+='<tr><td>'+esc(x.academic_session)+'</td><td>'+esc(x.term_name)+'</td><td>'+esc(x.starts_on||'—')+'</td><td>'+esc(x.ends_on||'—')+'</td><td>'+esc(x.resumes_on||'—')+'</td><td><button type="button" class="sp-edit-record" data-edit-type="term" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table><h3 style="margin-top:25px">Fee items</h3><table class="sp-list"><thead><tr><th>Fee</th><th>Amount (minor units)</th><th>Currency</th><th>Term</th><th>Class</th><th>Type</th><th>Action</th></tr></thead><tbody>';d.fees.forEach(x=>out+='<tr><td>'+esc(x.fee_name)+'</td><td>'+esc(moneyMinor(x.amount_minor,x.currency))+'</td><td>'+esc(x.currency)+'</td><td>'+esc((d.terms||[]).find(t=>t.id===x.term_id)?.term_name||'All / not set')+'</td><td>'+esc((d.classes||[]).find(c=>c.id===x.class_id)?.class_name||'All classes')+'</td><td>'+esc(x.fee_type)+'</td><td><button type="button" class="sp-edit-record" data-edit-type="fee" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table><h3 style="margin-top:25px">Paystack student-payment register</h3><p class="sp-note">The parent pays the selected amount only. Paystack deducts its actual processing fee from the school subaccount. GKE’s 2% is a separate school obligation and is not added to the student account.</p><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Payment date</th><th>Student</th><th>Term</th><th>Parent payment</th><th>Paystack actual fee</th><th>School net</th><th>Fee status</th><th>Payment status</th><th>Reference</th></tr></thead><tbody>'+(d.paymentOrders||[]).map(x=>'<tr><td>'+esc(x.paid_at||x.created_at)+'</td><td>'+esc(x.first_name+" "+x.last_name)+'</td><td>'+esc((x.academic_session||"")+" · "+(x.term_name||""))+'</td><td>'+esc(moneyMinor(x.amount_minor,x.currency))+'</td><td>'+esc(x.provider_fee_status==="confirmed"?moneyMinor(x.provider_fee_minor,x.currency):"Awaiting provider fee confirmation")+'</td><td>'+esc(x.school_net_minor!==null&&x.school_net_minor!==undefined?moneyMinor(x.school_net_minor,x.currency):"Pending reconciliation")+'</td><td>'+esc(x.provider_fee_status||"pending")+'</td><td>'+esc(x.order_status)+'</td><td>'+esc(x.provider_reference)+'</td></tr>').join("")+'</tbody></table></div>';$("#sp-dashboard").innerHTML=out;renderFinancialReports();renderCashRegister();renderServiceChargeDashboard();}

function downloadSchoolAgreement(a){
 if(!a||!a.schoolName||!a.representativeName){status("The accepted agreement record is incomplete. Contact GKE support before downloading.","error");return;}
 const labels=["","First week (days 1–7)","Second week (days 8–14)","Third week (days 15–21)","Fourth week (days 22–28)"];
 const safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const accepted=new Date(a.acceptedAt).toLocaleString();
 const clauses=[
 ["1. Purpose and scope","This Agreement governs participation in GKE SchoolPay for school administration, student identification, fee assessment, payment records and reconciliation. The School retains responsibility for its education, academic and administrative decisions."],
 ["2. Registration and authority","The representative confirms authority to register and bind the School. The School must provide accurate school, owner, contact and banking information, keep it current and provide reasonable verification when requested."],
 ["3. GKE services","Subject to verification and availability, GKE provides a school dashboard, student codes, class and fee records, payment tracking, reconciliation, reports and supported payment options. Continuous or uninterrupted service is not guaranteed."],
 ["4. School responsibilities","The School must maintain accurate student and fee records, restrict account access to authorised personnel, verify transfers, record only payments actually received, protect student information and promptly report errors, suspected fraud or unauthorised access."],
 ["5. Fees and payment methods","The School determines and approves its fee assessments. Parents and students pay only assessed school fees. Where enabled, payments may be made by direct transfer to the School’s designated account or Paystack checkout. Cash and offline entries must be recorded only after actual receipt is verified."],
 ["6. GKE service charge","The School bears a 2% service charge on actual student payments received and verified. It is not added to a parent invoice or student balance. No charge is earned on an unpaid assessment. Refunds and reversals must be reflected in reconciliation."],
 ["7. Payment commitment and monthly week","The School selects one commitment percentage — 50%, 30% or 20% — and one recurring payment week each month. The selected week recurs monthly until an approved change is recorded. The selected percentage records the School’s agreed payment commitment against its GKE service-charge obligation, subject to verified reconciliation and the applicable written settlement arrangement. This selection does not authorise an automatic bank debit."],
 ["8. Settlement and reconciliation","The parties shall maintain records of verified receipts, service charges, adjustments and remittances. Payment-provider processing, settlement timing, fees, reversals and verification requirements apply. A transfer is not treated as received by GKE until cleared funds are independently verified."],
 ["9. Refunds and disputes","The School remains responsible for its fee and refund policies. The parties shall cooperate on disputed, duplicated, missing or reversed transactions and provide relevant supporting records."],
 ["10. Data protection and confidentiality","Each party shall protect personal and confidential information and use it only for legitimate service, security, payment and legal purposes. Each party shall comply with applicable Nigerian data-protection law, including the Nigeria Data Protection Act 2023 where applicable."],
 ["11. Platform use and intellectual property","GKE retains rights in its software, platform and systems. The School receives a limited, non-transferable right to use the services for authorised school administration while participating. The School must not misuse, interfere with or unlawfully copy the platform."],
 ["12. Security and suspension","GKE may restrict access where reasonably necessary to investigate fraud, unlawful activity, false records, security incidents or material breach. Where reasonably possible, GKE will notify the School and allow an opportunity to address the issue."],
 ["13. Service limitations and liability","Each party shall exercise reasonable care. Neither party is responsible for failures caused solely by external banks, payment providers or networks outside its reasonable control. Nothing excludes liability that cannot lawfully be excluded."],
 ["14. Duration and termination","This Agreement takes effect on electronic acceptance. Either party may request termination by written notice. Material breach may result in suspension or termination, with an opportunity to remedy where appropriate. Outstanding obligations and unresolved transactions survive termination."],
 ["15. Changes and dispute resolution","Material changes affecting rights or financial obligations shall be communicated and fresh acceptance obtained where required. Disputes shall first be addressed through good-faith discussions; either party may pursue remedies under the laws of the Federal Republic of Nigeria."],
 ["16. Electronic acceptance and signature","The representative’s registered name is adopted as the electronic signature. GKE records the School identity, representative, selected percentage, recurring payment week, agreement version, acceptance date and time and unique agreement reference. The accepted agreement is made available for download."],
 ["17. Entire agreement","This Agreement governs the School’s participation in SchoolPay, together with additional terms expressly accepted by both parties. An unenforceable provision does not invalidate the remaining provisions."]
 ];
 const sections=clauses.map(c=>"<h2>"+safe(c[0])+"</h2><p>"+safe(c[1])+"</p>").join("");
 const doc='<!doctype html><html><head><meta charset="utf-8"><title>GKE Signed School Agreement</title><style>body{font:12px/1.65 Arial,sans-serif;color:#202a39;margin:36px}h1,h2{font-family:Georgia,serif;color:#14243a}h1{font-size:23px}h2{font-size:15px;margin:18px 0 5px}.meta{border:1px solid #d9d6ce;padding:14px;margin:18px 0}.signature{margin-top:30px;border-top:1px solid #c7a45a;padding-top:14px}@media print{body{margin:18mm}}</style></head><body><h1>GKE SCHOOL PARTICIPATION, PLATFORM SERVICES AND PAYMENT AGREEMENT</h1><p><strong>GKE KNOWLEDGE AND INNOVATION LIMITED</strong> · RC 10098887</p><div class="meta"><p><strong>School:</strong> '+safe(a.schoolName)+'</p><p><strong>Authorised representative:</strong> '+safe(a.representativeName)+'</p><p><strong>Selected commitment:</strong> '+safe(a.commitmentPercentage)+'%</p><p><strong>Recurring monthly payment week:</strong> '+safe(labels[Number(a.monthlyPaymentWeek)]||"Not recorded")+'</p><p><strong>Agreement reference:</strong> '+safe(a.agreementReference)+'</p><p><strong>Agreement version:</strong> '+safe(a.agreementVersion)+'</p><p><strong>Accepted on:</strong> '+safe(accepted)+'</p></div>'+sections+'<div class="signature"><p><strong>Electronic signature:</strong> '+safe(a.representativeName)+'</p><p><strong>For the School:</strong> '+safe(a.schoolName)+'</p><p><strong>Accepted on:</strong> '+safe(accepted)+'</p><p><strong>Agreement reference:</strong> '+safe(a.agreementReference)+'</p><p><strong>For GKE KNOWLEDGE AND INNOVATION LIMITED</strong><br>RC Number 10098887</p></div><p>In the print dialog, select “Save as PDF” to save this accepted agreement.</p></body></html>';
 const w=window.open("","_blank");if(!w){status("Your browser blocked the agreement window. Allow pop-ups for this site and try again.","error");return;}w.document.open();w.document.write(doc);w.document.close();w.addEventListener("load",()=>w.print());
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function moneyMinor(amount,currency){try{return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(Number(amount||0)/100)}catch{return currency+" "+(Number(amount||0)/100).toFixed(2)}}

function reportRows(){
 if(!latestData)return [];
 const d=latestData,term=$("#sp-report-term")?.value||"",session=$("#sp-report-session")?.value||"";
 const allowed=new Set(d.terms.filter(t=>(!term||t.id===term)&&(!session||t.academic_session===session)).map(t=>t.id));
 return (d.ledgerSummary||[]).filter(x=>term||session?x.term_id&&allowed.has(x.term_id):true);
}
function studentMoney(studentId,rows){
 const relevant=rows.filter(x=>x.student_id===studentId),byCurrency={};
 relevant.forEach(x=>{const c=x.currency||"NGN",v=byCurrency[c]||(byCurrency[c]={assessed:0,paid:0,refunded:0,credits:0,adjustmentDebit:0,adjustmentCredit:0});
 v.assessed+=Number(x.assessed_minor||0);v.paid+=Number(x.paid_minor||0);v.refunded+=Number(x.refunded_minor||0);v.credits+=Number(x.credit_minor||0);v.adjustmentDebit+=Number(x.adjustment_debit_minor||0);v.adjustmentCredit+=Number(x.adjustment_credit_minor||0);});
 return Object.entries(byCurrency).map(([currency,v])=>({currency,...v,balance:Math.max(0,v.assessed+v.refunded+v.adjustmentDebit-v.paid-v.credits-v.adjustmentCredit)}));
}
function renderFinancialReports(){
 const host=$("#sp-financial-report");if(!host||!latestData)return;
 const d=latestData,rows=reportRows(),students=d.students||[],classes=[...(d.classes||[])];
 if(students.some(st=>!st.class_id))classes.push({id:"__unassigned__",class_name:"Unassigned",campus_name:""});
 const summaries=classes.map(c=>{
  const members=students.filter(st=>c.id==="__unassigned__"?!st.class_id:st.class_id===c.id),currencyMap={};
  members.forEach(st=>studentMoney(st.id,rows).forEach(v=>{
   const x=currencyMap[v.currency]||(currencyMap[v.currency]={assessed:0,paid:0,balance:0,fully:0,partial:0,unpaid:0});
   const paid=Math.max(0,v.paid-v.refunded);x.assessed+=v.assessed;x.paid+=paid;x.balance+=v.balance;
   if(v.assessed>0&&v.balance===0&&paid>=v.assessed)x.fully++;
   else if(paid>0&&v.balance>0)x.partial++;
   else if(v.assessed>0&&v.balance>0&&paid===0)x.unpaid++;
  }));
  return {id:c.id,name:c.class_name,campus:c.campus_name,count:members.length,active:members.filter(x=>x.student_status==="active").length,currencies:currencyMap};
 });
 const totalStudents=students.length,activeStudents=students.filter(x=>x.student_status==="active").length,totals={};
 students.forEach(st=>studentMoney(st.id,rows).forEach(v=>{const t=totals[v.currency]||(totals[v.currency]={assessed:0,paid:0,balance:0});t.assessed+=v.assessed;t.paid+=Math.max(0,v.paid-v.refunded);t.balance+=v.balance;}));
 const totalMoney=Object.entries(totals).map(([c,v])=>'<span>'+esc(moneyMinor(v.assessed,c))+' assessed · '+esc(moneyMinor(v.paid,c))+' collected · '+esc(moneyMinor(v.balance,c))+' outstanding</span>').join('<br>')||'<span>No fee ledger entries yet.</span>';
 let html='<div class="sp-grid"><div class="sp-stat"><small>REGISTERED STUDENTS</small><b>'+totalStudents+'</b><span>'+activeStudents+' active</span></div><div class="sp-stat"><small>FINANCIAL POSITION</small><b style="font-size:14px;line-height:1.7">'+totalMoney+'</b></div></div><h3>Class-by-class collection report</h3><p class="sp-note">Each class is reconciled from student assessments and recorded payments for the selected academic session and term. The outstanding column is the amount still owed to the school.</p><button type="button" class="sp-btn" id="sp-export-class-report">Download class summary (CSV for Excel)</button><table class="sp-list"><thead><tr><th>Class</th><th>Students</th><th>Expected fees</th><th>Collected</th><th>Outstanding</th><th>Fully paid</th><th>Partial</th><th>Unpaid</th><th>Details</th></tr></thead><tbody>';
 summaries.forEach(c=>{
  const vals=Object.entries(c.currencies);
  if(!vals.length){html+='<tr><td>'+esc(c.name)+'</td><td>'+c.count+'</td><td>—</td><td>—</td><td>—</td><td>0</td><td>0</td><td>0</td><td><button type="button" class="sp-dispute-action" data-report-class="'+esc(c.id)+'">View students</button></td></tr>';return;}
  vals.forEach(([currency,v])=>{html+='<tr><td>'+esc(c.name)+(c.campus?' · '+esc(c.campus):'')+'<br><small>'+esc(currency)+'</small></td><td>'+c.count+'</td><td>'+esc(moneyMinor(v.assessed,currency))+'</td><td>'+esc(moneyMinor(v.paid,currency))+'</td><td>'+esc(moneyMinor(v.balance,currency))+'</td><td>'+v.fully+'</td><td>'+v.partial+'</td><td>'+v.unpaid+'</td><td><button type="button" class="sp-dispute-action" data-report-class="'+esc(c.id)+'">View students</button></td></tr>';});
 });
 html+='</tbody></table>';
 if(selectedReportClass){
  const cls=classes.find(x=>x.id===selectedReportClass),members=students.filter(x=>selectedReportClass==="__unassigned__"?!x.class_id:x.class_id===selectedReportClass);
  html+='<h3>Students in '+esc(cls?.class_name||'selected class')+' ('+members.length+')</h3><table class="sp-list"><thead><tr><th>Student</th><th>Student code</th><th>Expected</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>';
  members.forEach(st=>{
   const values=studentMoney(st.id,rows);
   if(!values.length){html+='<tr><td>'+esc(st.first_name+' '+st.last_name)+'</td><td>•••• '+esc(st.code_hint||'—')+'</td><td>—</td><td>—</td><td>—</td><td>No fee assessment</td></tr>';return;}
   values.forEach(v=>{const paid=Math.max(0,v.paid-v.refunded),state=v.assessed>0&&v.balance===0&&paid>=v.assessed?'Fully paid':paid>0&&v.balance>0?'Partially paid':v.assessed>0&&v.balance===0?'Covered by credit / adjustment':'Unpaid';html+='<tr><td>'+esc(st.first_name+' '+st.last_name)+'</td><td>•••• '+esc(st.code_hint||'—')+'</td><td>'+esc(moneyMinor(v.assessed,v.currency))+'</td><td>'+esc(moneyMinor(paid,v.currency))+'</td><td>'+esc(moneyMinor(v.balance,v.currency))+'</td><td>'+state+'</td></tr>';});
  });
  html+='</tbody></table><button type="button" class="sp-dispute-action" data-report-class="">Close class details</button>';
 }
 host.innerHTML=html;
 const exportButton=$("#sp-export-class-report");
 if(exportButton)exportButton.addEventListener("click",()=>{
  const csvRows=[["Class","Campus","Students","Currency","Expected fees","Collected","Outstanding","Fully paid students","Partially paid students","Unpaid students"]];
  summaries.forEach(c=>Object.entries(c.currencies).forEach(([currency,v])=>csvRows.push([c.name,c.campus||"",c.count,currency,v.assessed,v.paid,v.balance,v.fully,v.partial,v.unpaid])));
  if(csvRows.length===1){status("There are no class financial figures to export for this filter.","error");return;}
  const csv=csvRows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\\uFEFF",csv],{type:"text/csv;charset=utf-8"})),link=document.createElement("a");
  link.href=url;link.download="schoolpay-class-financial-summary.csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
 });
}
function renderServiceChargeDashboard(){
 const host=$("#sp-service-charge-dashboard");if(!host||!latestData)return;
 const rows=latestData.serviceChargeLedger||[],receipts=latestData.serviceChargeReceipts||[],schedules=latestData.serviceChargeSchedules||[];
 const classMap={},termMap={};
 rows.forEach(r=>{
  const currency=r.currency||"NGN",termId=r.term_id,termLabel=(r.academic_session||"")+(r.term_name?" · "+r.term_name:"");
  const termKey=termId+"|"+currency,classId=r.class_id||"__unassigned__",classKey=classId+"|"+termKey;
  const cls=classMap[classKey]||(classMap[classKey]={classId,name:r.class_name||"Unassigned",termId,term:termLabel,currency,base:0,due:0,students:new Set()});
  cls.base+=Number(r.assessed_base_minor||0);cls.due+=Number(r.obligation_minor||0);cls.students.add(r.student_id);
 });
 Object.values(classMap).forEach(c=>{
  const key=c.termId+"|"+c.currency;
  const term=termMap[key]||(termMap[key]={termId:c.termId,label:c.term,currency:c.currency,base:0,due:0,students:new Set()});
  term.base+=c.base;term.due+=c.due;c.share=term.due?c.due/term.due:0;
  c.students.forEach(id=>term.students.add(id));
 });
 Object.values(classMap).forEach(c=>{const t=termMap[c.termId+"|"+c.currency];c.share=t&&t.due?c.due/t.due:0;});
 Object.values(termMap).forEach(t=>{
  const termReceipts=receipts.filter(r=>r.term_id===t.termId&&r.currency===t.currency&&r.charge_basis==="verified_receipts");
  t.verified=termReceipts.filter(r=>r.receipt_status==="verified").reduce((n,r)=>n+Number(r.amount_minor||0),0);
  t.pending=termReceipts.filter(r=>r.receipt_status==="pending").reduce((n,r)=>n+Number(r.amount_minor||0),0);
  t.rejected=termReceipts.filter(r=>r.receipt_status==="rejected").reduce((n,r)=>n+Number(r.amount_minor||0),0);
  t.outstanding=Math.max(0,t.due-t.verified);
  t.schedule=schedules.find(s=>s.term_id===t.termId)||null;
 });
 let out='<h3>GKE service-charge position · school-wide</h3><p class="sp-note">The GKE service charge is earned at 2% of each actual payment received and verified for a student, including partial payments. The school pays this separate obligation; it is never added to a parent or student invoice.</p>';
 if(!rows.length)out+='<p class="sp-muted">No verified student payment receipts have earned a GKE service charge yet. The balance appears only after the school records a confirmed receipt or Paystack verifies a successful payment.</p>';
 const allTerms=Object.values(termMap);
 if(allTerms.length){
  const totalsByCurrency={};
  allTerms.forEach(t=>{const v=totalsByCurrency[t.currency]||(totalsByCurrency[t.currency]={base:0,due:0,verified:0,pending:0,outstanding:0});v.base+=t.base;v.due+=t.due;v.verified+=t.verified;v.pending+=t.pending;v.outstanding+=t.outstanding;});
  out+='<div class="sp-grid">';
  Object.entries(totalsByCurrency).forEach(([currency,v])=>{
   out+='<div class="sp-stat"><small>ACTUAL STUDENT PAYMENTS RECEIVED · '+esc(currency)+'</small><b>'+esc(moneyMinor(v.base,currency))+'</b><span>GKE 2% due: '+esc(moneyMinor(v.due,currency))+' · Verified GKE payments: '+esc(moneyMinor(v.verified,currency))+' · Pending review: '+esc(moneyMinor(v.pending,currency))+' · Balance outstanding: '+esc(moneyMinor(v.outstanding,currency))+'</span></div>';
  });
  out+='</div><h3>Term-by-term GKE settlement reconciliation</h3><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Academic term</th><th>Students</th><th>Actual student payments</th><th>GKE 2% due</th><th>Verified paid</th><th>Pending review</th><th>Balance outstanding</th><th>50% / 30% / 20% plan</th></tr></thead><tbody>';
  allTerms.forEach(t=>{
   const first=Math.round(t.due*.5),second=Math.round(t.due*.3),third=t.due-first-second,s=t.schedule;
   const weeks=s?'Month 1 · Week '+s.first_month_week+' ('+moneyMinor(first,t.currency)+') / Month 2 · Week '+s.second_month_week+' ('+moneyMinor(second,t.currency)+') / Month 3 · Week '+s.third_month_week+' ('+moneyMinor(third,t.currency)+')':'50% '+moneyMinor(first,t.currency)+' / 30% '+moneyMinor(second,t.currency)+' / 20% '+moneyMinor(third,t.currency)+' · collection weeks not yet selected';
   out+='<tr><td>'+esc(t.label)+' · '+esc(t.currency)+'</td><td>'+t.students.size+'</td><td>'+esc(moneyMinor(t.base,t.currency))+'</td><td><strong>'+esc(moneyMinor(t.due,t.currency))+'</strong></td><td>'+esc(moneyMinor(t.verified,t.currency))+'</td><td>'+esc(moneyMinor(t.pending,t.currency))+'</td><td><strong>'+esc(moneyMinor(t.outstanding,t.currency))+'</strong></td><td>'+esc(weeks)+'</td></tr>';
  });
  out+='</tbody></table></div>';
  const instalments=(latestData.serviceChargeInstalments||[]).filter(x=>x.term_id&&allTerms.some(t=>t.termId===x.term_id&&t.currency===x.currency));
  if(instalments.length){
   out+='<h3>Individual 50% / 30% / 20% instalment ledger</h3><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Term</th><th>Instalment</th><th>Target</th><th>Verified paid</th><th>Pending review</th><th>Remaining</th><th>Owner acceptance</th></tr></thead><tbody>';
   instalments.forEach(i=>{const t=allTerms.find(x=>x.termId===i.term_id&&x.currency===i.currency),sch=schedules.find(x=>x.term_id===i.term_id),n=Number(i.instalment_number),pct=n===1?50:n===2?30:20,remaining=Math.max(0,Number(i.target_minor||0)-Number(i.verified_minor||0)-Number(i.pending_minor||0));out+='<tr><td>'+esc(t?.label||"Term")+'</td><td>Instalment '+n+' · '+pct+'%</td><td>'+esc(moneyMinor(i.target_minor,i.currency))+'</td><td>'+esc(moneyMinor(i.verified_minor,i.currency))+'</td><td>'+esc(moneyMinor(i.pending_minor,i.currency))+'</td><td><strong>'+esc(moneyMinor(remaining,i.currency))+'</strong></td><td>'+(sch?.owner_accepted_at?'Accepted':'Awaiting owner acceptance')+'</td></tr>';});
   out+='</tbody></table></div>';
  }
 }
 if(Object.keys(classMap).length){
  out+='<h3>Class-by-class GKE contribution and supplementary payments</h3><p class="sp-note">Each class contribution is the sum of the 2% obligations calculated for its students. A supplementary payment can be tagged to a class below; payments without a class tag remain school-wide and are not arbitrarily allocated.</p><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Class</th><th>Academic term</th><th>Students</th><th>Actual student payments</th><th>GKE 2% due</th><th>Supplementary submitted</th><th>Supplementary verified</th><th>Class balance*</th></tr></thead><tbody>';
  Object.values(classMap).sort((a,b)=>a.term.localeCompare(b.term)||a.name.localeCompare(b.name)).forEach(v=>{const cr=receipts.filter(r=>r.term_id===v.termId&&r.currency===v.currency&&r.class_id===v.classId&&r.charge_basis==="verified_receipts");const pending=cr.filter(r=>r.receipt_status==="pending").reduce((n,r)=>n+Number(r.amount_minor||0),0),verified=cr.filter(r=>r.receipt_status==="verified").reduce((n,r)=>n+Number(r.amount_minor||0),0);out+='<tr><td>'+esc(v.name)+'</td><td>'+esc(v.term)+'</td><td>'+v.students.size+'</td><td>'+esc(moneyMinor(v.base,v.currency))+'</td><td><strong>'+esc(moneyMinor(v.due,v.currency))+'</strong></td><td>'+esc(moneyMinor(pending+verified,v.currency))+'</td><td>'+esc(moneyMinor(verified,v.currency))+'</td><td>'+esc(moneyMinor(Math.max(0,v.due-verified),v.currency))+'</td></tr>';});
  out+='</tbody></table></div>';
 }
 out+='<p class="sp-note">* Class balance is indicative where school-wide, unallocated remittances exist. Only class-tagged verified receipts are shown in the class verified column. Payment status rule: only receipts independently verified by GKE reduce the outstanding balance. Pending submissions remain visible but are not treated as money received. The 50/30/20 figures are instalment targets; they do not trigger automatic debits or prove that an instalment has been paid.</p>';
 if(rows.length){
  out+='<h3>Student-level GKE calculation register</h3><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Student</th><th>Class</th><th>Academic term</th><th>Actual payment receipts</th><th>GKE 2% earned on receipts</th><th>Last last receipt recorded</th></tr></thead><tbody>';
  rows.forEach(r=>out+='<tr><td>'+esc(r.first_name+" "+r.last_name)+'</td><td>'+esc(r.class_name||"Unassigned")+'</td><td>'+esc(r.academic_session+" · "+r.term_name)+'</td><td>'+esc(moneyMinor(r.assessed_base_minor,r.currency))+'</td><td>'+esc(moneyMinor(r.obligation_minor,r.currency))+'</td><td>'+esc(r.updated_at?new Date(r.updated_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Lagos"}):"—")+'</td></tr>');
  out+='</tbody></table></div><p class="sp-note">Student-level calculations are authoritative. Class and school totals are the sums of those student-level obligations; this preserves the agreed per-student calculation basis and its rounding treatment.</p>';
 }
 host.innerHTML=out;
}
function renderCashRegister(){
 const host=$("#sp-cash-register");if(!host||!latestData)return;
 const rows=latestData.offlinePayments||[];
 if(!rows.length){host.innerHTML='<p class="sp-muted">No school-recorded payments yet. Cash, POS and verified bank entries will appear here.</p>';return;}
 const methods={cash:"Cash",pos:"POS",bank_transfer:"Bank transfer",cheque:"Cheque",other:"Other"};
 const totals={};const daily={};
 rows.forEach(x=>{
  const method=x.payment_method||"other",currency=x.currency||"NGN",amount=Number(x.credit_minor||0),key=method+"|"+currency;
  const t=totals[key]||(totals[key]={method,currency,count:0,amount:0});t.count++;t.amount+=amount;
  const dayKey=(x.payment_date||"Date not supplied")+"|"+currency,d=daily[dayKey]||(daily[dayKey]={date:x.payment_date||"Date not supplied",currency,cash:0,pos:0,bank_transfer:0,other:0,total:0,count:0});
  d[method==="cash"?"cash":method==="pos"?"pos":method==="bank_transfer"?"bank_transfer":"other"]+=amount;d.total+=amount;d.count++;
 });
 const summary=Object.values(totals).map(v=>'<div class="sp-stat"><small>'+esc(methods[v.method]||v.method)+' · '+esc(v.currency)+'</small><b>'+esc(moneyMinor(v.amount,v.currency))+'</b><span>'+v.count+' recorded payment(s)</span></div>').join("");
 const dailyRows=Object.values(daily).sort((x,y)=>y.date.localeCompare(x.date)).map(d=>'<tr><td>'+esc(d.date)+'</td><td>'+esc(d.currency)+'</td><td>'+esc(moneyMinor(d.cash,d.currency))+'</td><td>'+esc(moneyMinor(d.pos,d.currency))+'</td><td>'+esc(moneyMinor(d.bank_transfer,d.currency))+'</td><td>'+esc(moneyMinor(d.other,d.currency))+'</td><td>'+esc(moneyMinor(d.total,d.currency))+'</td><td>'+d.count+'</td></tr>').join("");
 host.innerHTML='<h3>Collections by channel</h3><div class="sp-grid">'+summary+'</div><h3>Daily collection summary</h3><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Payment date</th><th>Currency</th><th>Cash</th><th>POS</th><th>Bank transfer</th><th>Other</th><th>Total received</th><th>Entries</th></tr></thead><tbody>'+dailyRows+'</tbody></table></div><h3>Individual payment register</h3><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Payment date</th><th>System-recorded date & time</th><th>Student</th><th>Parent / payer</th><th>Channel</th><th>Amount</th><th>Receipt / reference</th><th>Recorded by</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.payment_date||"Date not supplied")+'</td><td>'+esc(x.created_at?new Date(x.created_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Lagos"}):"Timestamp unavailable")+'</td><td>'+esc(x.first_name+" "+x.last_name)+'</td><td>'+esc(x.payment_received_from||"Not recorded in older entry")+'</td><td>'+esc(methods[x.payment_method]||x.payment_method||"Not recorded")+'</td><td>'+esc(moneyMinor(x.credit_minor,x.currency))+'</td><td>'+esc(String(x.source_reference||"").replace(/^offline:/,""))+'</td><td>'+esc(x.recorded_by_name||"Authorised school staff")+'</td></tr>').join("")+'</tbody></table></div><p class="sp-note">The register displays up to 500 recent school-recorded entries. Daily totals are based on the payment date entered by staff; system timestamps show when SchoolPay saved each entry. These records are not a bank statement or proof of settlement. The owner must independently reconcile physical cash and verify bank/POS evidence.</p>';
}
function formData(f){const data=Object.fromEntries(new FormData(f).entries());if(f.id==="sp-fee-form"||f.id==="sp-offline-form"){const naira=Number(data.amountNaira),minimum=f.id==="sp-offline-form"?0.01:0;if(!Number.isFinite(naira)||naira<minimum||Math.abs(naira*100-Math.round(naira*100))>0.000001)throw new Error("Enter a valid NGN amount with no more than two decimal places.");data.amount=Math.round(naira*100);delete data.amountNaira;}if(f.id==="sp-bank-form")data.paystackAuthorisation=!!f.querySelector('[name="paystackAuthorisation"]')?.checked;if(f.id==="sp-school-form"){const params=new URLSearchParams(location.search);const code=(params.get("ref")||localStorage.getItem("gke-affiliate-referral")||"").trim().toUpperCase();if(code)data.affiliateCode=code;data.registrationConsent=!!f.querySelector('[name="registrationConsent"]')?.checked;data.agreementAcceptance=!!f.querySelector('[name="agreementAcceptance"]')?.checked;data.commitmentPercentage=Number(f.querySelector('[name="commitmentPercentage"]')?.value||0);data.monthlyPaymentWeek=Number(f.querySelector('[name="monthlyPaymentWeek"]')?.value||0);}return data;}
function setConditionalAccountFields(choiceName,alternativeId){const radios=[...document.querySelectorAll('[name="'+choiceName+'"]')],panel=document.getElementById(alternativeId);if(!panel||!radios.length)return;const update=()=>{const selected=document.querySelector('[name="'+choiceName+'"]:checked');const alternative=selected?.value==="alternative";const alwaysVisible=choiceName==="serviceDebitChoice";panel.hidden=alwaysVisible?false:!alternative;panel.toggleAttribute("hidden",alwaysVisible?false:!alternative);panel.classList.toggle("sp-hidden",alwaysVisible?false:!alternative);panel.style.setProperty("display",alwaysVisible||alternative?"grid":"none","important");panel.setAttribute("aria-hidden",String(alwaysVisible?false:!alternative));panel.querySelectorAll("input").forEach(input=>{input.disabled=alwaysVisible?false:!alternative;input.required=alternative;});};radios.forEach(r=>{r.addEventListener("change",update);});document.addEventListener("change",event=>{if(event.target?.name===choiceName)update();});update();}
setConditionalAccountFields("onlineAccountChoice","sp-online-alternative");
setConditionalAccountFields("serviceDebitChoice","sp-service-alternative");
async function bind(id,action,after){$(id).addEventListener("submit",async e=>{e.preventDefault();try{const d=await api(action,formData(e.currentTarget));status(d.message||"Saved successfully.","success");e.currentTarget.reset();if(after)await after(d);}catch(err){status(err.message,"error");}});}
$("#sp-school-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector("button[type=submit]")||form.querySelector("button");button.disabled=true;try{const result=await api("create-school",formData(form));await loadSchools();$("#sp-school-select").value=result.school.id;schoolId=result.school.id;await refresh();form.reset();const host=$("#sp-agreement-download");host.hidden=false;host.innerHTML='<h3>Agreement accepted and recorded</h3><p class="sp-note">The registered representative’s name has been recorded as the electronic signature. Download and retain this copy.</p><button type="button" class="sp-btn" id="sp-download-signed-agreement">Download Signed Agreement (PDF)</button>';$("#sp-download-signed-agreement").addEventListener("click",()=>downloadSchoolAgreement(result.agreement));status(result.message||"School registration and agreement acceptance recorded.","success");}catch(err){status(err.message,"error");}finally{button.disabled=false;}});
$("#sp-gke-instalment-form")?.addEventListener("submit",async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);try{const d=await api("save-gke-instalment-schedule",{termId:fd.get("termId"),firstMonthWeek:Number(fd.get("firstMonthWeek")),secondMonthWeek:Number(fd.get("secondMonthWeek")),thirdMonthWeek:Number(fd.get("thirdMonthWeek"))});status(d.message,"success");await refresh();}catch(err){status(err.message,"error");}});
$("#sp-gke-accept-button")?.addEventListener("click",async()=>{const termId=$("#sp-gke-schedule-term")?.value;if(!termId){status("Choose a term and save its collection-week plan first.","error");return;}if(!$("#sp-gke-owner-accept")?.checked){status("The registered school owner must tick the acceptance confirmation first.","error");return;}try{const d=await api("accept-gke-instalment-schedule",{termId,accepted:true});status(d.message,"success");await refresh();}catch(err){status(err.message,"error");}});
$("#sp-gke-schedule-term")?.addEventListener("change",()=>{if(!latestData)return;const saved=(latestData.serviceChargeSchedules||[]).find(x=>x.term_id===$("#sp-gke-schedule-term").value),box=$("#sp-gke-owner-accept"),button=$("#sp-gke-accept-button"),label=$("#sp-gke-accept-status");if(box)box.checked=false;if(button)button.disabled=!saved||latestData.schoolRole!=="owner"||Boolean(saved.owner_accepted_at);if(label)label.textContent=saved?.owner_accepted_at?"Owner acceptance is recorded for this term. Saving a revised schedule will require acceptance again.":(saved?"The schedule is saved but awaits the registered owner's formal acceptance.":"Save the collection-week plan first.");});
$("#sp-gke-remittance-term")?.addEventListener("change",()=>{if(latestData){const el=$("#sp-gke-remittance-instalment"),termId=$("#sp-gke-remittance-term").value,rows=(latestData.serviceChargeInstalments||[]).filter(x=>x.term_id===termId&&x.currency==="NGN");el.innerHTML='<option value="">Choose instalment</option>'+rows.map(x=>{const no=Number(x.instalment_number),pct=no===1?50:no===2?30:20,remaining=Math.max(0,Number(x.target_minor||0)-Number(x.verified_minor||0)-Number(x.pending_minor||0));return '<option value="'+no+'">Instalment '+no+' · '+pct+'% · target '+esc(moneyMinor(x.target_minor,x.currency))+' · remaining '+esc(moneyMinor(remaining,x.currency))+'</option>';}).join("");}});
$("#sp-gke-remittance-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,fd=new FormData(form),naira=Number(fd.get("amountNaira"));if(!Number.isFinite(naira)||naira<=0||Math.abs(naira*100-Math.round(naira*100))>0.000001){status("Enter a valid amount in naira with no more than two decimal places.","error");return;}try{const d=await api("submit-gke-remittance",{termId:fd.get("termId"),instalmentNumber:Number(fd.get("instalmentNumber")),amountMinor:Math.round(naira*100),classId:fd.get("classId")||"",currency:"NGN",payerReference:fd.get("payerReference"),paymentChannel:fd.get("paymentChannel"),evidenceNote:fd.get("evidenceNote")});status(d.message,"success");form.reset();await refresh();}catch(err){status(err.message,"error");}});

bind("#sp-generate-terms-form","generate-standard-terms",async d=>{status(d.message||"Three-term structure generated.", "success");await refresh();});
bind("#sp-term-form","create-term",refresh);
bind("#sp-class-form","create-class",refresh);
bind("#sp-fee-form","create-fee",refresh);
bind("#sp-bank-form","submit-collection-account",refresh);
bind("#sp-offline-form","record-offline-payment",async d=>{status(d.message||"School-received payment recorded.","success");setDefaultPaymentDate();await refresh();});
$("#sp-assess-form").addEventListener("submit",async e=>{e.preventDefault();try{const fd=new FormData(e.currentTarget),feeItemIds=fd.getAll("feeItemIds").filter(Boolean);const d=await api("assess-fees",{studentId:fd.get("studentId"),termId:fd.get("termId"),feeItemIds});status("Applied "+d.assessedFeeCount+" fee item(s). Existing assessments were not duplicated.","success");await refresh();}catch(err){status(err.message,"error");}});
bind("#sp-student-form","add-student",async d=>{lastCode=d.studentPaymentCode;$("#sp-code-value").textContent=lastCode;$("#sp-new-code").classList.remove("sp-hidden");await refresh();status(d.codeNotice||"Student saved. The generated code is shown once; share it privately with the parent or guardian.","success");});
$("#sp-dashboard").addEventListener("click",async e=>{
 const btn=e.target.closest(".sp-edit-record");if(!btn||!latestData)return;
 const type=btn.dataset.editType,id=btn.dataset.editId;
 const ask=(label,value)=>{const v=prompt(label,value??"");return v===null?null:v.trim();};
 let data={recordType:type,recordId:id},record;
 if(type==="student"){
  record=latestData.students.find(x=>x.id===id);if(!record)return;
  data.firstName=ask("Student first name",record.first_name);if(data.firstName===null)return;
  data.lastName=ask("Student last name",record.last_name);if(data.lastName===null)return;
  data.otherNames=ask("Other names",record.other_names);if(data.otherNames===null)return;
  data.admissionReference=ask("Admission reference (blank if none)",record.admission_reference);if(data.admissionReference===null)return;
  data.classId=ask("Class ID (blank for no class)",record.class_id||"");if(data.classId===null)return;
  data.studentStatus=ask("Status: active, transferred, graduated, withdrawn, archived",record.student_status);if(data.studentStatus===null)return;
 }else if(type==="guardian"){
  record=latestData.guardians.find(x=>x.id===id);if(!record)return;
  data.guardianName=ask("Guardian name",record.guardian_name);if(data.guardianName===null)return;
  data.guardianEmail=ask("Guardian email",record.guardian_email);if(data.guardianEmail===null)return;
  data.guardianPhone=ask("Guardian phone",record.guardian_phone);if(data.guardianPhone===null)return;
  data.relationship=ask("Relationship: parent, guardian, other_authorised_adult",record.relationship);if(data.relationship===null)return;
 }else if(type==="class"){
  record=latestData.classes.find(x=>x.id===id);if(!record)return;
  data.className=ask("Class name",record.class_name);if(data.className===null)return;
  data.campusName=ask("Campus name",record.campus_name);if(data.campusName===null)return;
 }else if(type==="term"){
  record=latestData.terms.find(x=>x.id===id);if(!record)return;
  data.academicSession=ask("Academic session",record.academic_session);if(data.academicSession===null)return;
  data.termName=ask("Term name",record.term_name);if(data.termName===null)return;
  data.resumesOn=ask("Resumption date YYYY-MM-DD",record.resumes_on);if(data.resumesOn===null)return;
 }else if(type==="fee"){
  record=latestData.fees.find(x=>x.id===id);if(!record)return;
  data.feeName=ask("Fee name",record.fee_name);if(data.feeName===null)return;
  data.category=ask("Fee category",record.fee_category);if(data.category===null)return;
  data.amount=Number(ask("Amount in minor units (NGN: naira × 100)",String(record.amount_minor)));if(!Number.isSafeInteger(data.amount))return;
  data.currency=ask("Currency",record.currency);if(data.currency===null)return;
  data.feeType=ask("Fee type: compulsory, optional, conditional",record.fee_type);if(data.feeType===null)return;
  data.termId=ask("Term ID (blank for all terms)",record.term_id||"");if(data.termId===null)return;
  data.classId=ask("Class ID (blank for all classes)",record.class_id||"");if(data.classId===null)return;
 }else return;
 if(!confirm("Save these corrections to the school record?"))return;
 btn.disabled=true;
 try{const result=await api("edit-school-record",data);status(result.message||"Record updated.","success");await refresh();}
 catch(err){status(err.message,"error");btn.disabled=false;}
});
$("#sp-dashboard").addEventListener("click",async e=>{const action=e.target.closest(".sp-dispute-action");if(!action)return;let resolutionNote="";if(action.dataset.status==="resolved"){resolutionNote=prompt("Enter the resolution note for the parent:")||"";if(resolutionNote.trim().length<10){status("A resolution note of at least 10 characters is required.","error");return;}}action.disabled=true;try{const d=await api("update-dispute",{disputeId:action.dataset.dispute,status:action.dataset.status,resolutionNote});status(d.message||"Report updated.","success");await refresh();}catch(err){status(err.message,"error");action.disabled=false;}});
$("#sp-dashboard").addEventListener("click",async e=>{const btn=e.target.closest(".sp-verify-guardian");if(!btn)return;if(!confirm("Confirm that the school has checked this parent/guardian relationship and contact details?"))return;btn.disabled=true;try{const d=await api("verify-guardian",{guardianId:btn.dataset.guardian});status(d.message||"Guardian verified.","success");await refresh();}catch(err){status(err.message,"error");btn.disabled=false;}});
$("#sp-school-select").addEventListener("change",async e=>{schoolId=e.target.value;try{await refresh();}catch(err){status(err.message,"error");}});
$("#sp-copy-code").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(lastCode);status("Student Payment Code copied. Share it privately with the verified parent or guardian.","success");}catch{status("Copy was blocked by the browser. Select and copy the displayed code manually.","error");}});
$("#sp-print-code").addEventListener("click",()=>{if(!lastCode)return;window.print();});
$("#sp-report-session")?.addEventListener("change",()=>{selectedReportClass="";renderFinancialReports();});
$("#sp-report-term")?.addEventListener("change",()=>{selectedReportClass="";renderFinancialReports();});
$("#sp-financial-report")?.addEventListener("click",e=>{const b=e.target.closest("[data-report-class]");if(!b)return;selectedReportClass=b.dataset.reportClass||"";renderFinancialReports();});
setDefaultPaymentDate();loadSchools().catch(e=>status(e.message,"error"));

function parseStudentCsv(source){
 const rows=[];let row=[],cell="",quoted=false;
 source=String(source||"").replace(/^\uFEFF/,"");
 for(let i=0;i<source.length;i++){
  const ch=source[i],next=source[i+1];
  if(quoted){if(ch==='"'&&next==='"'){cell+='"';i++;}else if(ch==='"'){quoted=false;}else cell+=ch;}
  else if(ch==='"'&&cell===""){quoted=true;}
  else if(ch===","){row.push(cell.trim());cell="";}
  else if(ch==="\n"||ch==="\r"){if(ch==="\r"&&next==="\n")i++;row.push(cell.trim());if(row.some(v=>v!==""))rows.push(row);row=[];cell="";}
  else cell+=ch;
 }
 if(quoted)throw new Error("The CSV contains an unfinished quoted field.");
 row.push(cell.trim());if(row.some(v=>v!==""))rows.push(row);
 return mapStudentRows(rows);
}
function mapStudentRows(rows){
 if(!Array.isArray(rows)||rows.length<2)throw new Error("The spreadsheet needs a header row and at least one student.");
 const key=s=>String(s||"").trim().toLowerCase().replace(/[\s-]+/g,"").replace(/_/g,"");
 const aliases={firstname:["firstname","givenname","forename"],lastname:["lastname","surname","familyname"],othernames:["othernames","middlename","othername"],admissionreference:["admissionreference","admissionnumber","admissionno","studentid"],classname:["classname","class","grade","yeargroup"],campusname:["campusname","campus","branch"],academicsession:["academicsession","session","schoolyear"],termname:["termname","term"],guardianname:["guardianname","parentname","contactname"],guardianphone:["guardianphone","parentphone","contactphone","phonenumber"],guardianemail:["guardianemail","parentemail","contactemail"],guardianrelationship:["guardianrelationship","relationship"]};
 const headers=rows.shift().map(key),index={};for(const [field,names] of Object.entries(aliases)){index[field]=headers.findIndex(h=>names.includes(h));}
 if(index.firstname<0||index.lastname<0)throw new Error("The spreadsheet must contain separate First Name and Last Name columns. You can rename the headings or use the GKE template.");
 if(rows.length>100)throw new Error("Upload no more than 100 students at a time.");
 const result=rows.filter(values=>values.some(v=>String(v??"").trim()!=="")).map(values=>{const get=k=>index[k]>=0?String(values[index[k]]??"").trim():"";return {firstName:get("firstname"),lastName:get("lastname"),otherNames:get("othernames"),admissionReference:get("admissionreference"),className:get("classname"),campusName:get("campusname"),academicSession:get("academicsession"),termName:get("termname"),guardianName:get("guardianname"),guardianPhone:get("guardianphone"),guardianEmail:get("guardianemail"),guardianRelationship:get("guardianrelationship")||"parent"};});
 if(!result.length)throw new Error("No student rows were found below the header.");
 return result;
}
async function readStudentSpreadsheet(file){
 const name=file.name.toLowerCase();
 if(name.endsWith(".csv"))return parseStudentCsv(await file.text());
 if(!/\.xlsx?$/.test(name))throw new Error("Choose an Excel .xlsx/.xls workbook or a CSV file.");
 if(!window.XLSX)throw new Error("The Excel reader could not load. Check your internet connection, reload SchoolPay, or use the CSV template.");
 const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:false});
 const first=workbook.SheetNames[0];if(!first)throw new Error("The workbook contains no worksheets.");
 const rows=XLSX.utils.sheet_to_json(workbook.Sheets[first],{header:1,defval:"",raw:false,blankrows:false});
 return mapStudentRows(rows);
}
const csvTemplate='firstName,lastName,otherNames,admissionReference,className,campusName,academicSession,termName,guardianName,guardianPhone,guardianEmail,guardianRelationship\n';
const templateLink=$("#sp-csv-template");
if(templateLink){const blob=new Blob([csvTemplate],{type:"text/csv;charset=utf-8"});templateLink.href=URL.createObjectURL(blob);templateLink.download="gke-schoolpay-student-import-template.csv";}
const bulkForm=$("#sp-bulk-form");let pendingImportRows=null;
async function submitStudentImport(rows,button,host){
 button.disabled=true;host.textContent="Creating student records and generating secure codes…";
 try{
  const result=await api("bulk-add-students",{students:rows});
  const output=(result.results||[]).map(x=>'<tr><td>'+x.row+'</td><td>'+esc(x.studentName||"—")+'</td><td>'+(x.ok?'<code>'+esc(x.studentPaymentCode)+'</code>':esc(x.error||"Not imported"))+'</td><td>'+(x.ok?"Created":"Needs correction")+'</td></tr>').join("");
  host.innerHTML='<p class="sp-status success">'+esc(result.message)+'</p><div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Spreadsheet row</th><th>Student</th><th>Generated code / reason</th><th>Result</th></tr></thead><tbody>'+output+'</tbody></table></div><p class="sp-note">Copy or securely print each generated code now. Codes are shown only in this response and are not stored in this browser. Give each code only to its verified parent or guardian.</p>';
  pendingImportRows=null;bulkForm.reset();await refresh();
 }catch(err){host.innerHTML='<p class="sp-status error">'+esc(err.message)+'</p>';status(err.message,"error");}
 finally{button.disabled=false;}
}
if(bulkForm)bulkForm.addEventListener("submit",async e=>{
 e.preventDefault();const button=bulkForm.querySelector("button[type=submit]"),file=$("#sp-bulk-file")?.files?.[0],host=$("#sp-bulk-results");
 if(!schoolId){status("Select or create a school before importing students.","error");return;}
 if(!file){status("Choose an Excel workbook or CSV file first.","error");return;}
 if(file.size>5*1024*1024){status("The spreadsheet must be smaller than 5 MB.","error");return;}
 button.disabled=true;host.textContent="Reading and validating the student spreadsheet…";
 try{
  const rows=await readStudentSpreadsheet(file);pendingImportRows=rows;
  const seen=new Set(),duplicates=new Set();rows.forEach((r,i)=>{const ref=String(r.admissionReference||"").trim().toLowerCase();if(ref){if(seen.has(ref))duplicates.add(ref);seen.add(ref);}});
  const preview=rows.slice(0,10).map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.firstName+' '+r.lastName)+'</td><td>'+esc(r.className||"Not assigned")+'</td><td>'+esc(r.admissionReference||"—")+'</td></tr>').join("");
  host.innerHTML='<p class="sp-status success">Spreadsheet read successfully. '+rows.length+' student row(s) are ready for review.</p>'+(duplicates.size?'<p class="sp-status error">Warning: duplicate admission references were detected within this file. The server will reject duplicate records; correct the spreadsheet before importing.</p>':'')+'<div style="overflow-x:auto"><table class="sp-list"><thead><tr><th>Row</th><th>Student</th><th>Class</th><th>Admission reference</th></tr></thead><tbody>'+preview+'</tbody></table></div><p class="sp-note">Preview shows the first 10 of '+rows.length+' rows. The server will still validate existing classes, terms, admission references and guardian details. No student records have been created yet.</p><button id="sp-confirm-import" class="sp-btn" type="button">Confirm and import '+rows.length+' students</button> <button id="sp-cancel-import" class="sp-btn" type="button">Cancel</button>';
  $("#sp-confirm-import").addEventListener("click",()=>{if(pendingImportRows)submitStudentImport(pendingImportRows,button,host);});
  $("#sp-cancel-import").addEventListener("click",()=>{pendingImportRows=null;host.textContent="Import cancelled. No student records were created.";button.disabled=false;});
 }catch(err){pendingImportRows=null;host.innerHTML='<p class="sp-status error">'+esc(err.message)+'</p>';status(err.message,"error");button.disabled=false;}
});

/* Live registration validation: local checks only; external verification remains authoritative. */
(function(){
 const form=document.querySelector("#sp-school-form"),panel=document.querySelector("#sp-registration-checklist");
 if(!form||!panel)return;
 const required=["legalName","displayName","phone","ownerFullName","ownerPhone","ownerNin","schoolBankName","schoolBankCode","schoolAccountName","schoolAccountNumber","commitmentPercentage","monthlyPaymentWeek"];
 function validField(name){
  const el=form.elements[name];if(!el)return false;
  if(name==="phone"||name==="ownerPhone")return /^\+?[0-9 ()-]{7,24}$/.test(el.value.trim());
  if(name==="ownerNin")return /^[0-9]{11}$/.test(el.value.trim());
  if(name==="schoolAccountNumber")return /^[0-9]{10}$/.test(el.value.trim());
  return el.checkValidity()&&el.value.trim().length>0;
 }
 function update(){
  let passed=0;
  required.forEach(name=>{const ok=validField(name),row=panel.querySelector('[data-check="'+name+'"]');if(!row)return;row.classList.toggle("is-valid",ok);row.classList.toggle("is-invalid",!!form.elements[name].value&&!ok);row.querySelector(".sp-check-icon").textContent=ok?"✓":(form.elements[name].value?"!":"○");if(ok)passed++;});
  const registrationConsent=form.elements.registrationConsent?.checked===true,agreementConsent=form.elements.agreementAcceptance?.checked===true,consent=registrationConsent&&agreementConsent,consentRow=panel.querySelector('[data-check="registrationConsent"]'),agreementRow=panel.querySelector('[data-check="agreementAcceptance"]');
  if(consentRow){consentRow.classList.toggle("is-valid",registrationConsent);consentRow.querySelector(".sp-check-icon").textContent=registrationConsent?"✓":"○";}
  if(agreementRow){agreementRow.classList.toggle("is-valid",agreementConsent);agreementRow.querySelector(".sp-check-icon").textContent=agreementConsent?"✓":"○";}
  const summary=document.querySelector("#sp-registration-completion"),complete=passed===required.length&&consent;
  summary.textContent=complete?"✓ Required details and owner consent are complete. External verification is still required.":passed+" of "+required.length+" required details passed; "+(consent?"owner consent supplied.":"final owner consent is still required.");
  summary.className=complete?"sp-registration-complete":"sp-registration-pending";
 }
 form.addEventListener("input",update);form.addEventListener("change",update);update();
})();
