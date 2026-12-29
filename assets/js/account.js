(()=>{
const $=id=>document.getElementById(id);
async function send(action,data){
 const r=await fetch("/api/auth?action="+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(j.error||"Request failed.");
 return j;
}
$("loginForm").addEventListener("submit",async e=>{
 e.preventDefault();const button=e.currentTarget.querySelector("button");button.disabled=true;$("loginStatus").textContent="Please wait…";
 try{
  const result=await send("login",Object.fromEntries(new FormData(e.currentTarget)));
  const roles=result.account?.roles||[];
  location.href=roles.some(x=>["owner","administrator"].includes(x))?"admin.html":roles.includes("institution")?"schoolpay.html":roles.includes("publisher")?"publisher.html":roles.includes("affiliate")?"affiliate-dashboard.html":"account.html?status="+encodeURIComponent(result.account?.status||"");
 }catch(err){$("loginStatus").textContent=err.message;button.disabled=false;}
});
let phoneChallengeId="",verifiedPhone="";
const phone=$("registerForm").elements.phoneE164;
const sendButton=$("sendPhoneCode"),verifyButton=$("verifyPhoneCode"),submitButton=$("registerSubmit");
function resetPhoneVerification(){
 phoneChallengeId="";verifiedPhone="";submitButton.disabled=true;submitButton.textContent="Verify mobile number first";
 $("phoneStatus").textContent="";$("phoneOtp").value="";
}
phone.addEventListener("input",resetPhoneVerification);
sendButton.addEventListener("click",async()=>{
 sendButton.disabled=true;$("phoneStatus").textContent="Sending SMS…";
 try{
  const result=await send("phone-send-otp",{phoneE164:phone.value.trim()});
  phoneChallengeId=result.challengeId;verifiedPhone="";$("phoneStatus").textContent=result.message;
 }catch(err){$("phoneStatus").textContent=err.message;}
 finally{sendButton.disabled=false;}
});
verifyButton.addEventListener("click",async()=>{
 if(!phoneChallengeId){$("phoneStatus").textContent="Request an SMS verification code first.";return;}
 verifyButton.disabled=true;$("phoneStatus").textContent="Checking code…";
 try{
  const result=await send("phone-verify-otp",{challengeId:phoneChallengeId,otp:$("phoneOtp").value.trim()});
  verifiedPhone=result.phoneE164;submitButton.disabled=false;submitButton.textContent="Activate my affiliate account";$("phoneStatus").textContent=result.message;
 }catch(err){$("phoneStatus").textContent=err.message;}
 finally{verifyButton.disabled=false;}
});
$("registerForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!phoneChallengeId||verifiedPhone!==phone.value.trim()){ $("registerStatus").textContent="Verify your mobile number before submitting the application.";return; }
 const button=submitButton;button.disabled=true;$("registerStatus").textContent="Submitting application…";
 try{
  const data=Object.fromEntries(new FormData(e.currentTarget));data.phoneChallengeId=phoneChallengeId;
  const result=await send("register",data);
  if(result.role==="affiliate"){location.href="affiliate-dashboard.html?welcome=1";return;}
  $("registerStatus").textContent=(result.message||"Your application has been received.")+(result.referralCode?"\n\nYour permanent affiliate code: "+result.referralCode+"\nSchool referral link: "+result.schoolReferralLink:"");
  e.currentTarget.reset();resetPhoneVerification();
 }catch(err){$("registerStatus").textContent=err.message;button.disabled=false;}
});
fetch("/api/auth?action=me").then(r=>r.json()).then(x=>{if(x.authenticated)$("loginStatus").textContent="You are signed in as "+x.account.email+" ("+x.account.status+").";}).catch(()=>{});
})();