document.addEventListener('DOMContentLoaded', () => {
  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.nav');
  if (menu && nav) menu.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
  });

  // The previous in-site AI form depended on an unverified /api/ai endpoint,
  // provider credits and Turnstile. Remove that failure-prone interface.
  // This clearly labelled hand-off opens ChatGPT as an independent external service.
  const researchUrl = 'https://chatgpt.com/';
  const style = document.createElement('style');
  style.textContent = `
    .gke-research-workspace{margin:34px auto 42px;padding:clamp(24px,4vw,42px);max-width:1180px;background:#101d35;color:#fff;border:1px solid #c7a45a;border-radius:12px;box-shadow:0 14px 36px #09132620}
    .gke-research-workspace .gke-workspace-kicker{margin:0 0 10px;color:#d9bd7c;font-size:10px;font-weight:700;letter-spacing:.16em}
    .gke-research-workspace h2{margin:0 0 12px;color:#fff;font:700 clamp(24px,3vw,34px)/1.2 Georgia,serif}
    .gke-research-workspace p{max-width:760px;color:#d2d9e3;font-size:14px;line-height:1.7}
    .gke-research-workspace .gke-workspace-action{display:inline-flex;align-items:center;gap:10px;margin-top:12px;padding:13px 19px;border:1px solid #d8b96e;border-radius:5px;background:#d8b96e;color:#101d35;font-size:13px;font-weight:700;text-decoration:none}
    .gke-research-workspace .gke-workspace-action:hover{background:#ead39d}
    .gke-research-workspace .gke-workspace-disclosure{margin:16px 0 0;color:#aeb9c8;font-size:11px}
    #gke-ai-root{position:fixed;z-index:10000;right:22px;bottom:22px;font-family:Arial,sans-serif}
    .gke-ai-launcher{display:flex;align-items:center;gap:9px;padding:13px 19px;border:1px solid #d3b36e;border-radius:999px;background:#101d35;color:#fff;box-shadow:0 10px 32px #09132645;font-size:13px;font-weight:700;text-decoration:none}
    .gke-ai-launcher:hover{background:#243858}
    .gke-ai-spark{color:#e7d4a6;font-size:19px}
    @media(max-width:600px){#gke-ai-root{right:14px;bottom:14px}.gke-ai-launcher{padding:12px 15px}}
  `;
  document.head.appendChild(style);

  const main = document.querySelector('main');
  if (main && document.querySelector('.hero') && !document.querySelector('.gke-research-workspace')) {
    const section = document.createElement('section');
    section.className = 'gke-research-workspace';
    section.setAttribute('aria-labelledby', 'gke-research-workspace-title');
    section.innerHTML = `
      <p class="gke-workspace-kicker">RESEARCH AND KNOWLEDGE DISCOVERY</p>
      <h2 id="gke-research-workspace-title">Take a research question further.</h2>
      <p>Use an established external AI research workspace to explore a question, test an argument or develop a research outline. You can then consult GKE publications and primary sources to verify the evidence.</p>
      <a class="gke-workspace-action" href="${researchUrl}" target="_blank" rel="noopener noreferrer">Continue with ChatGPT <span aria-hidden="true">↗</span></a>
      <p class="gke-workspace-disclosure">ChatGPT is an independent external service, not a GKE-operated system. Its availability, account requirements, responses and data handling are governed by OpenAI. Verify important claims against original and authoritative sources.</p>
    `;
    const hero = main.querySelector('.hero');
    if (hero) hero.insertAdjacentElement('afterend', section);
    else main.insertBefore(section, main.firstChild);
  }

  const root = document.createElement('div');
  root.id = 'gke-ai-root';
  root.innerHTML = `<a class="gke-ai-launcher" href="${researchUrl}" target="_blank" rel="noopener noreferrer" aria-label="Open ChatGPT, an external research tool"><span class="gke-ai-spark" aria-hidden="true">✦</span> Open Research AI <span aria-hidden="true">↗</span></a>`;
  document.body.appendChild(root);
});
