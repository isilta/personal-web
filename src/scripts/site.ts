const storage = {
  get(): string | null { try { return localStorage.getItem('theme'); } catch { return null; } },
  set(value: string): void { try { localStorage.setItem('theme', value); } catch { /* The in-memory choice still applies during this navigation. */ } },
};

let currentTheme: 'light' | 'dark' = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
let pageController: AbortController | undefined;
let clockTimer: number | undefined;

function initializePage(): void {
  pageController?.abort();
  if (clockTimer !== undefined) window.clearInterval(clockTimer);
  pageController = new AbortController();
  const { signal } = pageController;
  const root = document.documentElement;
  root.dataset.theme = currentTheme;

  const lamp = document.querySelector<HTMLButtonElement>('.lamp');
  if (lamp) {
    const updateLamp = () => {
      const dark = root.dataset.theme === 'dark';
      lamp.setAttribute('aria-label', dark ? 'Lights on' : 'Lights off');
    };
    lamp.hidden = false;
    updateLamp();
    lamp.addEventListener('click', () => {
      currentTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = currentTheme;
      storage.set(currentTheme);
      updateLamp();
    }, { signal });
  }

  const clock = document.querySelector<HTMLElement>('.clock');
  const time = clock?.querySelector<HTMLTimeElement>('.counter');
  if (clock && time) {
    const tick = () => {
      try {
        const now = new Date();
        const text = new Intl.DateTimeFormat(undefined, {
          timeZone: clock.dataset.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).format(now);
        time.replaceChildren(...[...text].map((character) => {
          if (!/\d/.test(character)) return document.createTextNode(character);
          const digit = document.createElement('b');
          digit.textContent = character;
          return digit;
        }));
        time.dateTime = text;
        time.hidden = false;
        const zone = clock.querySelector<HTMLElement>('.zone');
        if (zone) zone.textContent = new Intl.DateTimeFormat(undefined, {
          timeZone: clock.dataset.zone, timeZoneName: 'short',
        }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value ?? '';
      } catch {
        time.textContent = '';
      }
    };
    tick();
    clockTimer = window.setInterval(tick, 1000);
  }

  const copy = document.querySelector<HTMLButtonElement>('.copy-link');
  const badge = document.querySelector<HTMLAnchorElement>('.badge');
  const embed = document.querySelector<HTMLElement>('.embed');
  const textarea = embed?.querySelector<HTMLTextAreaElement>('textarea');
  if (copy && badge && embed && textarea) {
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[character] ?? character));
    const name = escapeHtml(badge.querySelector('.stamp b')?.textContent?.trim() ?? '');
    const stamp = escapeHtml(badge.querySelector('.stamp small')?.textContent?.trim() ?? '');
    textarea.value = `<a href="${escapeHtml(badge.href)}" style="display:inline-grid;place-items:center;width:88px;height:40px;border:2px double currentColor;border-radius:48% 44% 51% 47%;color:inherit;text-decoration:none;transform:rotate(-5deg)"><span style="display:grid;text-align:center"><b style="font:17px cursive">${name}</b><small style="font:9px monospace;letter-spacing:.14em">${stamp}</small></span></a>`;
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        copy.textContent = 'Copied!';
      } catch {
        embed.hidden = false;
        textarea.focus();
        textarea.select();
        copy.textContent = 'Select and copy';
      }
    }, { signal });
  }

  for (const portrait of document.querySelectorAll<HTMLImageElement>('.face img')) {
    portrait.addEventListener('error', () => { portrait.hidden = true; }, { signal });
    if (portrait.complete && portrait.naturalWidth === 0) portrait.hidden = true;
  }

  for (const reel of document.querySelectorAll<HTMLElement>('[data-carousel]')) {
    const slides = [...reel.querySelectorAll<HTMLElement>('.slide')];
    const buttons = [...reel.querySelectorAll<HTMLButtonElement>('.pips button')];
    const pips = reel.querySelector<HTMLElement>('.pips');
    const previous = reel.querySelector<HTMLButtonElement>('.prev');
    const next = reel.querySelector<HTMLButtonElement>('.next');
    if (slides.length < 2) continue;
    let selected = 0;
    const show = (index: number) => {
      selected = (index + slides.length) % slides.length;
      slides.forEach((slide, position) => {
        const active = position === selected;
        slide.hidden = !active;
        slide.inert = !active;
      });
      buttons.forEach((button, position) => button.setAttribute('aria-pressed', String(position === selected)));
    };
    if (previous && next) {
      previous.hidden = false;
      next.hidden = false;
      previous.addEventListener('click', () => show(selected - 1), { signal });
      next.addEventListener('click', () => show(selected + 1), { signal });
    }
    if (pips) pips.hidden = false;
    buttons.forEach((button, index) => {
      button.hidden = false;
      button.addEventListener('click', () => show(index), { signal });
    });
    reel.addEventListener('keydown', (event) => {
      const target = event.target;
      if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const moveFocus = target instanceof HTMLElement && Boolean(target.closest('.slide,.pips'));
      event.preventDefault();
      show(selected + (event.key === 'ArrowRight' ? 1 : -1));
      if (moveFocus) buttons[selected]?.focus();
    }, { signal });
    show(0);
    reel.dataset.enhanced = 'true';
  }

  for (const list of document.querySelectorAll<HTMLElement>('[data-publication-filters]')) {
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button[data-filter]')];
    const items = [...document.querySelectorAll<HTMLElement>('[data-publication-type]')];
    if (buttons.length && items.length) list.hidden = false;
    for (const button of buttons) button.addEventListener('click', () => {
      const filter = button.dataset.filter;
      buttons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
      items.forEach((item) => { item.hidden = filter !== 'all' && item.dataset.publicationType !== filter; });
    }, { signal });
  }
}

function preserveThemeForSwap(event: Event): void {
  const swap = event as Event & { newDocument?: Document };
  if (swap.newDocument) swap.newDocument.documentElement.dataset.theme = currentTheme;
  pageController?.abort();
  pageController = undefined;
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer);
    clockTimer = undefined;
  }
}

document.addEventListener('astro:before-swap', preserveThemeForSwap);
document.addEventListener('astro:page-load', initializePage);
initializePage();
