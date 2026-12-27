const safeStore = { get: () => { try { return localStorage.getItem('theme'); } catch { return null; } }, set: (value: string) => { try { localStorage.setItem('theme', value); } catch { /* Private browsing can disable storage; the page still works. */ } } };
const root = document.documentElement;
const lamp = document.querySelector<HTMLButtonElement>('.lamp');
const storedTheme = safeStore.get();
root.dataset.theme = storedTheme === 'dark' || storedTheme === 'light' ? storedTheme : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
if (lamp) {
  lamp.hidden = false;
  const syncLamp = () => { const dark = root.dataset.theme === 'dark'; lamp.setAttribute('aria-label', dark ? 'Lights on' : 'Lights off'); };
  syncLamp();
  lamp.addEventListener('click', () => { const dark = root.dataset.theme !== 'dark'; root.dataset.theme = dark ? 'dark' : 'light'; safeStore.set(dark ? 'dark' : 'light'); syncLamp(); });
}
const clock = document.querySelector<HTMLElement>('.clock');
const time = clock?.querySelector<HTMLTimeElement>('.counter');
if (clock && time) {
  const tick = () => { try { const now = new Date(); const text = new Intl.DateTimeFormat(undefined,{timeZone:clock.dataset.zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now); time.replaceChildren(...[...text].map(char => { if (/\d/.test(char)) { const digit=document.createElement('b'); digit.textContent=char; return digit; } return document.createTextNode(char); })); time.dateTime=text; time.hidden = false; const zone=clock.querySelector('.zone'); if(zone) zone.textContent = new Intl.DateTimeFormat(undefined,{timeZone:clock.dataset.zone,timeZoneName:'short'}).formatToParts(now).find(part=>part.type==='timeZoneName')?.value ?? ''; } catch { time.textContent = ''; } };
  tick(); window.setInterval(tick,1000);
}
const copy = document.querySelector<HTMLButtonElement>('.copy-link');
const badge = document.querySelector<HTMLAnchorElement>('.badge');
const embed = document.querySelector<HTMLElement>('.embed');
const textarea = embed?.querySelector<HTMLTextAreaElement>('textarea');
if (copy && badge && embed && textarea) {
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char] ?? char));
  const badgeName = escapeHtml(badge.querySelector('.stamp b')?.textContent?.trim() ?? '');
  const badgeStamp = escapeHtml(badge.querySelector('.stamp small')?.textContent?.trim() ?? '');
  textarea.value = `<a href="${escapeHtml(badge.href)}" style="display:inline-grid;place-items:center;width:88px;height:40px;border:2px double currentColor;border-radius:48% 44% 51% 47%;color:inherit;text-decoration:none;transform:rotate(-5deg)"><span style="display:grid;text-align:center"><b style="font:17px cursive">${badgeName}</b><small style="font:9px monospace;letter-spacing:.14em">${badgeStamp}</small></span></a>`;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(textarea.value); copy.textContent = 'Copied!'; }
    catch { embed.hidden = false; textarea.focus(); textarea.select(); copy.textContent = 'Select and copy'; }
  });
}
for (const portrait of document.querySelectorAll<HTMLImageElement>('.face img')) {
  portrait.addEventListener('error', () => { portrait.hidden = true; });
  if (portrait.complete && portrait.naturalWidth === 0) portrait.hidden = true;
}
for (const reel of document.querySelectorAll<HTMLElement>('[data-carousel]')) {
  const slides = [...reel.querySelectorAll<HTMLElement>('.slide')];
  const buttons = [...reel.querySelectorAll<HTMLButtonElement>('.pips button')];
  const pips = reel.querySelector<HTMLElement>('.pips');
  const prev = reel.querySelector<HTMLButtonElement>('.prev'); const next = reel.querySelector<HTMLButtonElement>('.next');
  if (slides.length < 2) continue;
  let selected = 0;
  const show = (index: number) => { selected = (index + slides.length) % slides.length; slides.forEach((slide,i)=>{const active=i===selected;slide.hidden=!active;slide.inert=!active;}); buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===selected))); };
  if (prev && next) { prev.hidden=false; next.hidden=false; prev.addEventListener('click',()=>show(selected-1)); next.addEventListener('click',()=>show(selected+1)); }
  if (pips) pips.hidden = false;
  buttons.forEach((button,index)=>{button.hidden=false;button.addEventListener('click',()=>show(index));});
  reel.addEventListener('keydown', event => {
    const target = event.target;
    if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const moveFocus = target instanceof HTMLElement && Boolean(target.closest('.slide,.pips'));
    event.preventDefault();
    show(selected + (event.key === 'ArrowRight' ? 1 : -1));
    if (moveFocus) buttons[selected]?.focus();
  });
  show(0);
  reel.dataset.enhanced = 'true';
}
for (const list of document.querySelectorAll<HTMLElement>('[data-publication-filters]')) {
  const buttons=[...list.querySelectorAll<HTMLButtonElement>('button[data-filter]')]; const items=[...document.querySelectorAll<HTMLElement>('[data-publication-type]')];
  if (buttons.length && items.length) list.hidden = false;
  for(const button of buttons)button.addEventListener('click',()=>{const filter=button.dataset.filter;buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));items.forEach(item=>{item.hidden=filter!=='all'&&item.dataset.publicationType!==filter;});});
}
