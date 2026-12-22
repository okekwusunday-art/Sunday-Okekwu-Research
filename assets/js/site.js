document.addEventListener('DOMContentLoaded',()=>{
  const menu=document.querySelector('.menu-toggle'),nav=document.querySelector('.nav');
  if(menu&&nav)menu.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open));});
  if(document.getElementById('gke-ai-root'))return;
  const root=document.createElement('div');root.id='gke-ai-root';
  root.innerHTML=`
    <button class="gke-ai-launcher" type="button" aria-label="Open Ask AI assistant"><span class="gke-ai-spark">✦</span><span>Ask AI</span></button>
    <section class="gke-ai-panel" aria-label="Global Knowledge Exchange AI Search" hidden>
      <header class="gke-ai-head"><div><span class="gke-ai-kicker">GLOBAL KNOWLEDGE EXCHANGE</span><strong>Ask AI anything</strong><small>Research beyond this website. Explore ideas, evidence and sources.</small></div><button class="gke-ai-close" type="button" aria-label="Close AI assistant">×</button></header>
      <form class="gke-ai-form">
        <label class="gke-ai-label" for="gke-ai-question">What would you like to understand?</label>
        <textarea id="gke-ai-question" rows="3" placeholder="Ask about economics, science, business, history, finance, technology or any subject..." required></textarea>
        <div class="gke-ai-suggestions" aria-live="polite"><span>Try asking</span><button type="button">Why do resource-rich countries import what they can produce?</button><button type="button">Explain how AI is changing global research.</button><button type="button">What are the latest developments in African industrialisation?</button></div>
        <div class="gke-ai-actions"><button class="gke-ai-primary" type="submit">✦ Ask AI</button><button class="gke-ai-secondary gke-web-search" type="button">Search the web</button></div>
      </form>
      <div class="gke-ai-providers"><span>Choose an AI research service</span><div><button type="button" data-provider="perplexity">Perplexity</button><button type="button" data-provider="chatgpt">ChatGPT</button><button type="button" data-provider="claude">Claude</button></div></div>
      <p class="gke-ai-note">AI services open securely in their own websites. This first search connection does not require you to share an API key. Answers and account terms are controlled by the selected provider.</p>
    </section>`;
  document.body.appendChild(root);
  const panel=root.querySelector('.gke-ai-panel'),launch=root.querySelector('.gke-ai-launcher'),close=root.querySelector('.gke-ai-close'),field=root.querySelector('#gke-ai-question');
  const open=()=>{panel.hidden=false;launch.setAttribute('aria-expanded','true');field.focus();};
  const shut=()=>{panel.hidden=true;launch.setAttribute('aria-expanded','false');};
  launch.addEventListener('click',()=>panel.hidden?open():shut());close.addEventListener('click',shut);
  root.querySelectorAll('.gke-ai-suggestions button').forEach(b=>b.addEventListener('click',()=>{field.value=b.textContent;field.focus();}));
  const destinations={perplexity:q=>'https://www.perplexity.ai/search?q='+encodeURIComponent(q),chatgpt:q=>'https://chatgpt.com/?q='+encodeURIComponent(q),claude:q=>'https://claude.ai/new?q='+encodeURIComponent(q)};
  const go=(provider,q)=>{if(!q.trim()){field.focus();return;}window.open(destinations[provider](q.trim()),'_blank','noopener,noreferrer');};
  root.querySelector('.gke-ai-form').addEventListener('submit',e=>{e.preventDefault();go('perplexity',field.value);});
  root.querySelector('.gke-web-search').addEventListener('click',()=>{if(field.value.trim())window.open('https://www.google.com/search?q='+encodeURIComponent(field.value.trim()),'_blank','noopener,noreferrer');else field.focus();});
  root.querySelectorAll('[data-provider]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.provider,field.value)));

  const homeForm=document.getElementById('gke-global-search'),homeField=document.getElementById('gke-global-question');
  if(homeForm&&homeField){homeForm.addEventListener('submit',e=>{e.preventDefault();open();field.value=homeField.value;});
    document.querySelectorAll('[data-gke-search]').forEach(b=>b.addEventListener('click',()=>{const q=homeField.value.trim();if(!q){homeField.focus();return;}if(b.dataset.gkeSearch==='library')window.open('https://www.google.com/search?q='+encodeURIComponent('site:okekwusunday-art.github.io/Sunday-Okekwu-Research '+q),'_blank','noopener,noreferrer');else if(b.dataset.gkeSearch==='web')window.open('https://www.google.com/search?q='+encodeURIComponent(q),'_blank','noopener,noreferrer');else go('perplexity',q);}));
  }
  field.addEventListener('keydown',e=>{if(e.key==='Escape')shut();});
});