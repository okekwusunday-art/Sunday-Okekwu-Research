document.addEventListener('DOMContentLoaded', () => {
  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.nav');
  if (menu && nav) menu.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });

  const style = document.createElement('style');
  style.textContent = `
    .gke-research-workspace{margin:34px auto 42px;padding:clamp(24px,4vw,42px);max-width:1180px;background:#101d35;color:#fff;border:1px solid #c7a45a;border-radius:12px;box-shadow:0 14px 36px #09132620}
    .gke-research-workspace .gke-workspace-kicker{margin:0 0 10px;color:#d9bd7c;font-size:10px;font-weight:700;letter-spacing:.16em}
    .gke-research-workspace h2{margin:0 0 12px;color:#fff;font:700 clamp(24px,3vw,34px)/1.2 Georgia,serif}
    .gke-research-workspace p{max-width:760px;color:#d2d9e3;font-size:14px;line-height:1.7}
    .gke-research-workspace .gke-copy-context{display:inline-flex;align-items:center;margin:12px 10px 0 0;padding:13px 19px;border:1px solid #d8b96e;border-radius:5px;background:transparent;color:#f0dfb8;font-size:13px;font-weight:700;cursor:pointer}
    .gke-research-workspace .gke-copy-context:hover{background:#243858}
    .gke-research-workspace .gke-copy-status{display:block;min-height:16px;margin-top:8px;color:#d9bd7c;font-size:11px}
    .gke-research-workspace .gke-workspace-disclosure{margin:16px 0 0;color:#aeb9c8;font-size:11px}
    #gke-ai-root{position:fixed;z-index:10000;right:22px;bottom:22px;font-family:Arial,sans-serif}
    .gke-ai-launcher{display:flex;align-items:center;gap:9px;padding:13px 19px;border:1px solid #d3b36e;border-radius:999px;background:#101d35;color:#fff;box-shadow:0 10px 32px #09132645;font-size:13px;font-weight:700;cursor:pointer}
    .gke-ai-launcher:hover{background:#243858}
    .gke-ai-spark{color:#e7d4a6;font-size:19px}
    .gke-ai-panel{position:absolute;right:0;bottom:62px;width:min(440px,calc(100vw - 28px));max-height:min(76vh,760px);overflow:auto;background:#fbfaf7;color:#17243a;border:1px solid #c7a45a;border-radius:12px;box-shadow:0 18px 60px #09132655;padding:20px}
    .gke-ai-panel[hidden]{display:none}
    .gke-ai-panel h2{margin:0 0 6px;color:#101d35;font:700 23px/1.2 Georgia,serif}
    .gke-ai-panel .gke-ai-intro{margin:0 0 14px;color:#586474;font-size:12px;line-height:1.6}
    .gke-ai-panel label{display:block;margin:0 0 7px;font-size:12px;font-weight:700;color:#26364d}
    .gke-ai-panel textarea{box-sizing:border-box;width:100%;min-height:104px;resize:vertical;padding:11px;border:1px solid #cbd1d8;border-radius:6px;background:#fff;color:#17243a;font:13px/1.55 Arial,sans-serif}
    .gke-ai-panel textarea:focus{outline:2px solid #c7a45a;outline-offset:1px}
    .gke-ai-panel .gke-ai-submit{margin-top:10px;padding:11px 16px;border:0;border-radius:5px;background:#101d35;color:#fff;font-size:12px;font-weight:700;cursor:pointer}
    .gke-ai-panel .gke-ai-submit:disabled{opacity:.55;cursor:wait}
    .gke-ai-panel .gke-ai-status{min-height:18px;margin:9px 0;color:#795e2d;font-size:11px}
    .gke-ai-panel .gke-ai-answer{white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#fff;border:1px solid #e0e3e7;border-radius:7px;color:#263246;font-size:12px;line-height:1.75}
    .gke-ai-panel .gke-ai-answer:empty{display:none}
    .gke-ai-panel .gke-ai-sources{margin-top:14px}
    .gke-ai-panel .gke-ai-sources h3{margin:0 0 8px;color:#101d35;font:700 15px Georgia,serif}
    .gke-ai-panel .gke-ai-source{display:block;margin:7px 0;padding:10px 11px;background:#f1eee6;border-left:3px solid #b89a5a;color:#263246;text-decoration:none;font-size:11px;line-height:1.5}
    .gke-ai-panel .gke-ai-source:hover{text-decoration:underline}
    .gke-ai-panel .gke-ai-meta{margin:9px 0 0;color:#6b7480;font-size:10px;line-height:1.5}
    @media(max-width:600px){#gke-ai-root{right:14px;bottom:14px}.gke-ai-launcher{padding:12px 15px}.gke-ai-panel{right:-2px;bottom:58px;padding:16px}}
  `;
  document.head.appendChild(style);

  const main = document.querySelector('main');
  if (main && document.querySelector('.hero') && !document.querySelector('.gke-research-workspace')) {
    const section = document.createElement('section');
    section.className = 'gke-research-workspace';
    section.setAttribute('aria-labelledby', 'gke-research-workspace-title');
    section.innerHTML = `
      <p class="gke-workspace-kicker">GKE RESEARCH INTELLIGENCE</p>
      <h2 id="gke-research-workspace-title">Start with GKE research. Extend it with independent evidence.</h2>
      <p>Ask a research question. The assistant searches published GKE articles first, then retrieves relevant external scholarly records. It separates the Centre's own publications from independent evidence and provides direct links for further reading.</p>
      <button class="gke-copy-context" type="button" id="gke-copy-context">Copy GKE research instructions</button>
      <span class="gke-copy-status" id="gke-copy-status" role="status" aria-live="polite"></span>
      <p class="gke-workspace-disclosure">Research assistance is generated from retrieved source material; it is not a substitute for reading the cited works. GKE publications are not automatically peer-reviewed. External scholarly search availability and AI usage are subject to service limits.</p>
    `;
    const hero = main.querySelector('.hero');
    if (hero) hero.insertAdjacentElement('afterend', section);
    else main.insertBefore(section, main.firstChild);
  }

  const copyButton = document.getElementById('gke-copy-context');
  if (copyButton) copyButton.addEventListener('click', async () => {
    const status = document.getElementById('gke-copy-status');
    copyButton.disabled = true;
    if (status) status.textContent = 'Preparing the GKE knowledge brief…';
    try {
      const response = await fetch('/knowledge/gke-core-knowledge-brief.md', { cache: 'no-store' });
      if (!response.ok) throw new Error('Knowledge brief could not be loaded.');
      await navigator.clipboard.writeText(await response.text());
      if (status) status.textContent = 'Copied. Paste these instructions into your own research workspace.';
    } catch {
      if (status) status.textContent = 'Copy was unavailable. The GKE research instructions can be copied from the website repository.';
    } finally {
      copyButton.disabled = false;
    }
  });

  const root = document.createElement('div');
  root.id = 'gke-ai-root';
  root.innerHTML = `
    <section class="gke-ai-panel" id="gke-ai-panel" aria-label="GKE research assistant" hidden>
      <h2>GKE Research Assistant</h2>
      <p class="gke-ai-intro">GKE publications are searched first. External scholarly research is then used to test, extend or challenge the Centre's analysis. Sources are listed below each answer.</p>
      <form id="gke-ai-form">
        <label for="gke-ai-question">Your research question</label>
        <textarea id="gke-ai-question" maxlength="3000" required placeholder="Ask a focused question about economics, finance, insurance, wealth creation, public policy or African development."></textarea>
        <button class="gke-ai-submit" id="gke-ai-submit" type="submit">Research this question</button>
      </form>
      <p class="gke-ai-status" id="gke-ai-status" role="status" aria-live="polite"></p>
      <div class="gke-ai-answer" id="gke-ai-answer"></div>
      <div class="gke-ai-sources" id="gke-ai-sources"></div>
      <p class="gke-ai-meta" id="gke-ai-meta"></p>
    </section>
    <button class="gke-ai-launcher" id="gke-ai-launcher" type="button" aria-expanded="false" aria-controls="gke-ai-panel"><span class="gke-ai-spark" aria-hidden="true">✦</span> Ask GKE Research AI</button>
  `;
  document.body.appendChild(root);

  const launcher = root.querySelector('#gke-ai-launcher');
  const panel = root.querySelector('#gke-ai-panel');
  const form = root.querySelector('#gke-ai-form');
  const questionField = root.querySelector('#gke-ai-question');
  const submit = root.querySelector('#gke-ai-submit');
  const status = root.querySelector('#gke-ai-status');
  const answer = root.querySelector('#gke-ai-answer');
  const sources = root.querySelector('#gke-ai-sources');
  const meta = root.querySelector('#gke-ai-meta');

  launcher.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) questionField.focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = questionField.value.trim();
    if (question.length < 2) {
      status.textContent = 'Please enter a research question.';
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Researching…';
    status.textContent = 'Searching GKE publications first, then external scholarly research…';
    answer.textContent = '';
    sources.replaceChildren();
    meta.textContent = '';
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json' },
        body: JSON.stringify({ question })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The research service could not complete this question.');
      answer.textContent = data.answer || 'No answer was returned.';
      const list = Array.isArray(data.citations) ? data.citations : [];
      if (list.length) {
        const heading = document.createElement('h3');
        heading.textContent = 'Sources and further reading';
        sources.append(heading);
        list.forEach(source => {
          if (!source || typeof source.url !== 'string') return;
          let parsed;
          try { parsed = new URL(source.url, window.location.origin); } catch { return; }
          if (parsed.protocol !== 'https:' && parsed.origin !== window.location.origin) return;
          const link = document.createElement('a');
          link.className = 'gke-ai-source';
          link.href = parsed.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = String(source.title || 'Open source');
          const isGke = /^G\\d+/.test(link.textContent);
          link.setAttribute('aria-label', (isGke ? 'GKE publication: ' : 'External research source: ') + link.textContent);
          sources.append(link);
        });
      }
      meta.textContent = 'AI provider: ' + (data.provider || 'not specified') +
        ' · GKE publications retrieved: ' + Number(data.archiveSourcesUsed || 0) +
        ' · External scholarly records retrieved: ' + Number(data.scholarlySourcesUsed || 0) +
        (Number(data.webSourcesUsed || 0) ? ' · Additional web sources: ' + Number(data.webSourcesUsed) : '') +
        '. External scholarly retrieval is not a substitute for checking the full publication.';
      status.textContent = 'Research response completed. Check the source links before relying on the analysis.';
    } catch (error) {
      status.textContent = error.message || 'The research service is temporarily unavailable.';
    } finally {
      submit.disabled = false;
      submit.textContent = 'Research this question';
    }
  });
});
