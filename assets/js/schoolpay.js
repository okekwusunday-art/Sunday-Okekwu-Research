const $=s=>document.querySelector(s),msg=$("#sp-message");
let schoolId="",lastCode="",latestData=null;
function status(t,type=""){msg.textContent=t;msg.className="sp-status "+type;}
async function api(action,data={}){const r=await fetch("/api/schoolpay",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",body:JSON.stringify({action,schoolId,...data})});const d=await r.json().catch(()=>({error:"Server response was not valid JSON."}));if(!r.ok)throw new Error(d.error||"Request failed.");return d;}
async function loadSchools(){const r=await fetch("/api/schoolpay",{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Sign in to your GKE account first.");const s=$("#sp-school-select");s.innerHTML='<option value="">Select your school</option>';(d.schools||[]).forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.display_name+" · "+x.verification_status;s.append(o)});status("Signed in. "+(d.schools||[]).length+" school account(s) available.","success");if(d.schools?.length){s.value=d.schools[0].id;schoolId=s.value;await refresh();}}
async function refresh(){if(!schoolId)return;const r=await fetch("/api/schoolpay?schoolId="+encodeURIComponent(schoolId),{credentials:"same-origin"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load school records.");latestData=d;const cl=$("#sp-class-select"),fc=$("#sp-fee-class"),ft=$("#sp-fee-term"),as=$("#sp-assess-student"),at=$("#sp-assess-term");for(const el of [cl,fc])el.innerHTML=el===cl?'<option value="">Choose a class (optional)</option>':'<option value="">All classes</option>';d.classes.forEach(x=>{for(const el of [cl,fc]){const o=document.createElement("option");o.value=x.id;o.textContent=x.class_name+(x.campus_name?' · '+x.campus_name:'');el.append(o)}});ft.innerHTML='<option value="">All terms / not term-specific</option>';at.innerHTML='<option value="">Choose term</option>';d.terms.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.academic_session+' · '+x.term_name;ft.append(o);at.append(o.cloneNode(true))});as.innerHTML='<option value="">Choose student</option>';const os=$("#sp-offline-student");if(os)os.innerHTML='<option value="">Choose student</option>';d.students.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.first_name+' '+x.last_name+(x.class_name?' · '+x.class_name:'');as.append(o);if(os)os.append(o.cloneNode(true));});const st=$("#sp-student-term");st.innerHTML='<option value="">Choose a term (optional)</option>';d.terms.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.academic_session+' · '+x.term_name;st.append(o)});let out='<h3>School identity</h3><p><strong>School code:</strong> '+esc((d.schools||[]).find(x=>x.id===schoolId)?.school_code||'')+' · <strong>Verification:</strong> '+esc((d.schools||[]).find(x=>x.id===schoolId)?.verification_status||'pending')+'</p><h3>Collection account submissions</h3><table class="sp-list"><thead><tr><th>Bank</th><th>Account name</th><th>Masked number</th><th>Currency</th><th>Verification</th></tr></thead><tbody>'+(d.bankAccounts||[]).map(x=>'<tr><td>'+esc(x.bank_name)+'</td><td>'+esc(x.account_name)+'</td><td>'+esc(x.masked_account_number)+'</td><td>'+esc(x.currency)+'</td><td>'+esc(x.verification_status)+'</td></tr>').join('')+'</tbody></table><h3>Parent reports / disputes</h3><table class="sp-list"><thead><tr><th>Student</th><th>Issue</th><th>Status</th><th>Received</th><th>Review</th></tr></thead><tbody>'+(d.disputes||[]).map(x=>'<tr><td>'+esc((x.first_name||'')+' '+(x.last_name||''))+'</td><td>'+esc(x.category)+' · '+esc(x.description)+'</td><td>'+esc(x.dispute_status)+'</td><td>'+esc(new Date(x.created_at).toLocaleDateString())+'</td><td><button type="button" class="sp-dispute-action" data-dispute="'+esc(x.id)+'" data-status="in_review">Review</button> <button type="button" class="sp-dispute-action" data-dispute="'+esc(x.id)+'" data-status="resolved">Resolve</button></td></tr>').join('')+'</tbody></table><h3>Students</h3><table class="sp-list"><thead><tr><th>Student</th><th>Class</th><th>Code ending</th><th>Status</th><th>Parent / guardian / actions</th></tr></thead><tbody>';d.students.forEach(x=>{const g=(d.guardians||[]).find(z=>z.student_id===x.id);out+='<tr><td>'+esc(x.first_name+' '+x.last_name)+'</td><td>'+esc(x.class_name||'—')+'</td><td>•••• '+esc(x.code_hint||'—')+'</td><td>'+esc(x.student_status)+'</td><td>'+(g?esc(g.guardian_name+' · '+(g.guardian_phone||g.guardian_email||'contact not supplied')+' · '+g.verification_status)+(g.verification_status==='verified'?'':' <button type="button" class="sp-verify-guardian" data-guardian="'+esc(g.id)+'">Verify relationship</button>')+' <button type="button" class="sp-edit-record" data-edit-type="guardian" data-edit-id="'+esc(g.id)+'">Edit guardian</button>':'Not recorded')+' <button type="button" class="sp-edit-record" data-edit-type="student" data-edit-id="'+esc(x.id)+'">Edit student</button></td></tr>';});out+='</tbody></table><h3 style="margin-top:25px">Classes</h3><table class="sp-list"><thead><tr><th>Class</th><th>Campus</th><th>Action</th></tr></thead><tbody>';d.classes.forEach(x=>out+='<tr><td>'+esc(x.class_name)+'</td><td>'+esc(x.campus_name||"—")+'</td><td><button type="button" class="sp-edit-record" data-edit-type="class" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table><h3 style="margin-top:25px">Academic terms</h3><table class="sp-list"><thead><tr><th>Session</th><th>Term</th><th>Starts</th><th>Ends</th><th>Resumes</th><th>Action</th></tr></thead><tbody>';d.terms.forEach(x=>out+='<tr><td>'+esc(x.academic_session)+'</td><td>'+esc(x.term_name)+'</td><td>'+esc(x.starts_on||'—')+'</td><td>'+esc(x.ends_on||'—')+'</td><td>'+esc(x.resumes_on||'—')+'</td><td><button type="button" class="sp-edit-record" data-edit-type="term" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table><h3 style="margin-top:25px">Fee items</h3><table class="sp-list"><thead><tr><th>Fee</th><th>Amount (minor units)</th><th>Currency</th><th>Term</th><th>Class</th><th>Type</th><th>Action</th></tr></thead><tbody>';d.fees.forEach(x=>out+='<tr><td>'+esc(x.fee_name)+'</td><td>'+esc(moneyMinor(x.amount_minor,x.currency))+'</td><td>'+esc(x.currency)+'</td><td>'+esc((d.terms||[]).find(t=>t.id===x.term_id)?.term_name||'All / not set')+'</td><td>'+esc((d.classes||[]).find(c=>c.id===x.class_id)?.class_name||'All classes')+'</td><td>'+esc(x.fee_type)+'</td><td><button type="button" class="sp-edit-record" data-edit-type="fee" data-edit-id="'+esc(x.id)+'">Edit</button></td></tr>');out+='</tbody></table>';$("#sp-dashboard").innerHTML=out;}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function moneyMinor(amount,currency){try{return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(Number(amount||0)/100)}catch{return currency+" "+(Number(amount||0)/100).toFixed(2)}}
function formData(f){return Object.fromEntries(new FormData(f).entries());}
async function bind(id,action,after){$(id).addEventListener("submit",async e=>{e.preventDefault();try{const d=await api(action,formData(e.currentTarget));status(d.message||"Saved successfully.","success");e.currentTarget.reset();if(after)await after(d);}catch(err){status(err.message,"error");}});}
bind("#sp-school-form","create-school",async d=>{await loadSchools();$("#sp-school-select").value=d.school.id;schoolId=d.school.id;await refresh();});
bind("#sp-term-form","create-term",refresh);
bind("#sp-class-form","create-class",refresh);
bind("#sp-fee-form","create-fee",refresh);
bind("#sp-bank-form","submit-collection-account",refresh);
bind("#sp-offline-form","record-offline-payment",async d=>{status(d.message||"Offline payment recorded.","success");await refresh();});
bind("#sp-assess-form","assess-fees",async d=>{status("Applied "+d.assessedFeeCount+" compulsory fee item(s) to the selected student. No payment deadline has been created.","success");await refresh();});
bind("#sp-student-form","add-student",async d=>{lastCode=d.studentPaymentCode;$("#sp-code-value").textContent=lastCode;$("#sp-new-code").classList.remove("sp-hidden");await refresh();});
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
  data.startsOn=ask("Start date YYYY-MM-DD",record.starts_on);if(data.startsOn===null)return;
  data.endsOn=ask("End date YYYY-MM-DD",record.ends_on);if(data.endsOn===null)return;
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
loadSchools().catch(e=>status(e.message,"error"));
