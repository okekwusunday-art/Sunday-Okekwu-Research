document.addEventListener('DOMContentLoaded', () => {
  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.nav');
  if (menu && nav) menu.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });

  // Keep research discovery on this website. The assistant calls the site's
  // same-origin /api/ai endpoint and never redirects visitors to another AI site.
  const root = document.createElement('div');
  root.id = 'gke-ai-root';
  root.innerHTML = `
    <section class="gke-ai-panel" id="gke-ai-panel" aria-label="Research assistant">
      <header class="gke-ai-head">
        <div><span class="gke-ai-kicker">GLOBAL KNOWLEDGE EXCHANGE</span><strong>Ask the Research Assistant</strong><small>Ask about research, economics, finance, public policy, technology and other subjects. Answers appear here.</small></div>
        <button class="gke-ai-close" type="button" aria-label="Close assistant">×</button>
      </header>
      <form class="gke-ai-form" id="gke-ai-form">
        <label class="gke-ai-label" for="gke-ai-question">What would you like to understand?</label>
        <textarea id="gke-ai-question" maxlength="3000" placeholder="Enter your research question..." required></textarea>
        <div class="gke-ai-suggestions"><span>Suggested questions</span>
          <button type="button">Why do resource-rich countries import goods they can produce?</button>
          <button type="button">How should a household structure long-term financial protection?</button>
          <button type="button">What determines whether investment creates real wealth?</button>
        </div>
        <div id="gke-turnstile"></div>
        <small class="gke-turnstile-status" id="gke-turnstile-status">Loading the security check…</small>
        <div class="gke-ai-actions"><button class="gke-ai-primary" id="gke-ai-submit" type="submit" disabled>Send question</button><button class="gke-ai-secondary" id="gke-ai-clear" type="button">Clear</button></div>
      </form>
      <div class="gke-ai-answer" id="gke-ai-answer" hidden aria-live="polite"></div>
      <p class="gke-ai-note">Research assistance is informational. Important legal, medical and financial decisions require verification against authoritative sources and qualified advice. Questions are processed by the site's configured AI service; no external AI page is opened.</p>
    </section>
    <button class="gke-ai-launcher" id="gke-ai-launcher" type="button"><span class="gke-ai-spark">✦</span> Ask Research AI</button>`;
  document.body.appendChild(root);

  const panel = root.querySelector('#gke-ai-panel');
  const launcher = root.querySelector('#gke-ai-launcher');
  const close = root.querySelector('.gke-ai-close');
  const form = root.querySelector('#gke-ai-form');
  const question = root.querySelector('#gke-ai-question');
  const submit = root.querySelector('#gke-ai-submit');
  const answer = root.querySelector('#gke-ai-answer');
  const status = root.querySelector('#gke-turnstile-status');
  let turnstileToken = '';
  let turnstileWidget = null;
  let turnstileKey = '';
  let archiveSearchMode = false;

  const showPanel = () => { panel.hidden = false; launcher.setAttribute('aria-expanded', 'true'); question.focus(); };
  const hidePanel = () => { panel.hidden = true; launcher.setAttribute('aria-expanded', 'false'); };
  // Keep the question field visible on first visit; the launcher remains available when closed.
  launcher.setAttribute('aria-expanded', 'true');
  launcher.addEventListener('click', () => panel.hidden ? showPanel() : hidePanel());
  close.addEventListener('click', hidePanel);
  root.querySelector('#gke-ai-clear').addEventListener('click', () => {
    question.value = ''; answer.hidden = true; answer.replaceChildren(); question.focus();
  });
  root.querySelectorAll('.gke-ai-suggestions button').forEach(button => {
    button.addEventListener('click', () => { question.value = button.textContent.trim(); question.focus(); });
  });

  function loadTurnstile(key) {
    if (!key) {
      status.textContent = 'The site security check is not configured yet. The administrator must add the Cloudflare Turnstile site key.';
      return;
    }
    turnstileKey = key;
    const render = () => {
      if (!window.turnstile || turnstileWidget !== null) return;
      turnstileWidget = window.turnstile.render('#gke-turnstile', {
        sitekey: turnstileKey,
        callback: token => { turnstileToken = token; submit.disabled = false; status.textContent = 'Security check complete.'; },
        'expired-callback': () => { turnstileToken = ''; submit.disabled = true; status.textContent = 'Security check expired. Please complete it again.'; },
        'error-callback': () => { turnstileToken = ''; submit.disabled = true; status.textContent = 'Security check unavailable. Refresh the page and try again.'; }
      });
    };
    if (window.turnstile) render();
    else {
      if (!document.querySelector('script[data-gke-turnstile]')) {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true; script.defer = true; script.dataset.gkeTurnstile = 'true';
        script.onload = render;
        document.head.appendChild(script);
      } else {
        const wait = setInterval(() => { if (window.turnstile) { clearInterval(wait); render(); } }, 250);
        setTimeout(() => clearInterval(wait), 10000);
      }
    }
  }

  fetch('/api/ai', { method: 'GET', cache: 'no-store', credentials: 'same-origin', headers: { 'accept': 'application/json', 'cache-control': 'no-cache' } })
    .then(response => response.ok ? response.json() : Promise.reject(new Error('AI setup could not be checked.')))
    .then(data => {
      if (!data.aiConfigured) {
        archiveSearchMode = true;
        submit.disabled = false;
        submit.textContent = 'Search GKE archive';
        status.textContent = 'AI answers are not configured yet. You can still search the published GKE research archive.';
        return;
      }
      if (data.turnstileRequired && data.turnstileSiteKey) {
        loadTurnstile(data.turnstileSiteKey);
      } else {
        submit.disabled = false;
        const providers = Array.isArray(data.providers) && data.providers.length ? data.providers.join(' + ') : 'Configured AI provider';
        status.textContent = 'Advanced Research AI is ready. Available: ' + providers + '. Responses combine GKE publications, scholarly records and provider web research.';
      }
    })
    .catch(() => {
      submit.disabled = true;
      status.textContent = "The Research Assistant setup could not be checked. The site's /api/ai service must be available.";
    });

  function renderAnswer(data) {
    answer.replaceChildren();
    const label = document.createElement('div'); label.className = 'gke-answer-label'; label.textContent = 'RESEARCH ASSISTANT RESPONSE' + (data.provider ? ' · ' + data.provider : '');
    const body = document.createElement('div'); body.className = 'gke-answer-text'; body.textContent = data.answer || 'No answer was returned.';
    answer.append(label, body);
    if (Array.isArray(data.citations) && data.citations.length) {
      const heading = document.createElement('div'); heading.className = 'gke-answer-label'; heading.textContent = 'SOURCES';
      const list = document.createElement('ul'); list.className = 'gke-answer-sources';
      data.citations.forEach(item => {
        if (!item || typeof item.url !== 'string' || !/^https:\/\//i.test(item.url)) return;
        const li = document.createElement('li'); const link = document.createElement('a');
        link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.textContent = item.title || item.url; li.appendChild(link); list.appendChild(li);
      });
      answer.append(heading, list);
    }
    answer.hidden = false;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = question.value.trim();
    if (!text) return;
    if (archiveSearchMode) {
      submit.disabled = true; submit.textContent = 'Searching…';
      answer.hidden = false; answer.replaceChildren();
      const loading = document.createElement('p'); loading.textContent = 'Searching published GKE research…'; answer.appendChild(loading);
      try {
        const response = await fetch('/api/research-search?q=' + encodeURIComponent(text), { headers: { 'accept': 'application/json' } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Archive search could not be completed.');
        answer.replaceChildren();
        const heading = document.createElement('div'); heading.className = 'gke-answer-label'; heading.textContent = data.count ? 'MATCHING GKE PUBLICATIONS (' + data.count + ')' : 'NO MATCHING PUBLICATIONS'; answer.appendChild(heading);
        if (!data.count) { const p = document.createElement('p'); p.textContent = 'No published article matched those terms. Try a different phrase or browse the full Research Library.'; answer.appendChild(p); }
        (data.items || []).forEach(item => { const article = document.createElement('article'); article.className = 'gke-archive-search-result'; const title = document.createElement('a'); title.href = item.url; title.textContent = item.title; const date = document.createElement('small'); date.textContent = item.date || 'GKE Research Library'; const excerpt = document.createElement('p'); excerpt.textContent = item.excerpt || 'Open the publication to read the full research.'; article.append(title, date, excerpt); answer.appendChild(article); });
        const note = document.createElement('p'); note.textContent = 'These are matches from published GKE material, not an AI-generated answer. Full AI research responses will become available when the administrator configures the AI service.'; answer.appendChild(note);
      } catch (error) { answer.replaceChildren(); const p = document.createElement('p'); p.className = 'gke-answer-error'; p.textContent = error.message; answer.appendChild(p); }
      finally { submit.disabled = false; submit.textContent = 'Search GKE archive'; }
      return;
    }
    if (turnstileKey && !turnstileToken) { status.textContent = 'Complete the security check before asking.'; return; }
    submit.disabled = true; submit.textContent = 'Researching…';
    answer.hidden = false; answer.replaceChildren();
    const loading = document.createElement('p'); loading.className = 'gke-answer-loading'; loading.textContent = 'Checking the question and preparing a sourced response…'; answer.appendChild(loading);
    try {
      const response = await fetch('/api/ai', {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'accept': 'application/json', 'cache-control': 'no-cache' },
        body: JSON.stringify({ question: text, turnstileToken: turnstileToken || undefined })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The assistant could not complete this request.');
      renderAnswer(data);
      if (window.turnstile && turnstileWidget !== null) {
        window.turnstile.reset(turnstileWidget); turnstileToken = '';
        submit.disabled = true; status.textContent = 'Complete the security check for your next question.';
      }
    } catch (error) {
      answer.replaceChildren();
      const message = document.createElement('p'); message.className = 'gke-answer-error';
      message.textContent = error.message || 'The assistant is temporarily unavailable. Please try again.';
      answer.appendChild(message);
    } finally { submit.textContent = 'Send question'; submit.disabled = Boolean(turnstileKey && !turnstileToken); }
  });

  // Add an inline discovery entry point on the homepage as well as the floating assistant.
  const main = document.querySelector('main');
  if (main && document.querySelector('.hero') && !document.querySelector('.gke-discovery-search')) {
    const section = document.createElement('section');
    section.className = 'gke-discovery-search';
    section.innerHTML = `<div class="gke-discovery-inner"><p class="eyebrow">IN-PAGE RESEARCH DISCOVERY</p><h2>What are you looking to understand?</h2><p>Search the research assistant without leaving this website. Ask about the Centre's work or a wider subject.</p><form class="gke-search-input-wrap" id="gke-home-search"><span>⌕</span><input id="gke-home-query" type="search" maxlength="3000" placeholder="Ask a question or search a research topic…" aria-label="Ask a research question" required><button type="submit">Ask Research AI <span>→</span></button></form><div class="gke-search-shortcuts"><span>Explore:</span><button type="button">Household financial configuration</button><button type="button">African industrialisation</button><button type="button">Investment and wealth creation</button></div></div>`;
    const firstSection = main.querySelector('section');
    if (firstSection) main.insertBefore(section, firstSection.nextSibling); else main.appendChild(section);
    const homeForm = section.querySelector('#gke-home-search');
    const homeInput = section.querySelector('#gke-home-query');
    section.querySelectorAll('.gke-search-shortcuts button').forEach(button => button.addEventListener('click', () => { homeInput.value = button.textContent; homeInput.focus(); }));
    homeForm.addEventListener('submit', event => {
      event.preventDefault(); question.value = homeInput.value.trim(); showPanel();
      if (turnstileKey && !turnstileToken) status.textContent = 'Complete the security check, then submit your question.';
    });
  }
});
