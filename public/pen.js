// Named initializer so the optional single-file preview can reuse the same script.
function enableInk() {
  const root = document.documentElement
  const get = selector => document.querySelector(selector)
  const all = selector => [...document.querySelectorAll(selector)]
  const lamp = get('.lamp')
  const key = 'isil-ink-light'
  function night(isNight) {
    root.classList.toggle('night',isNight)
    lamp.title = isNight ? 'Lights on' : 'Lights off'
  }
  let dark = enableInk.mode ?? (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)
  try {
    const saved = localStorage.getItem(key)
    if(saved) dark = saved === 'night'
  } catch {}
  night(dark)
  lamp.hidden = false
  lamp.onclick = () => {
    const value = !root.classList.contains('night')
    enableInk.mode = value
    night(value)
    try { localStorage.setItem(key,value?'night':'day') } catch {}
  }
  const clock = get('.counter')
  if (typeof Intl!=='undefined' && Intl.DateTimeFormat.prototype.formatToParts) {
    const format = new Intl.DateTimeFormat('en-GB',{timeZone:get('.clock').dataset.zone,hourCycle:'h23',
      hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'})
    function tick(){
      const parts = format.formatToParts(new Date())
      const time = parts.slice(0,5).map(x=>x.value).join('')
      clock.innerHTML = time.replace(/\d/g,d=>'<b>'+d+'</b>')
      clock.dateTime = time
      get('.zone').textContent = parts[parts.length-1].value
      clock.hidden = false
    }
    tick()
    clearInterval(enableInk.clock)
    enableInk.clock = setInterval(tick,1000)
  }
  const slides = all('.slide'), pips = all('.pips button')
  if(slides.length>1){
    let current = 0
    function show(i){
      current = (i+slides.length)%slides.length
      slides.forEach((s,j)=>{s.hidden=j!==current})
      pips.forEach((p,j)=>p.setAttribute('aria-pressed',String(j===current)))
    }
    all('.prev,.next,.pips').forEach(el=>{el.hidden=false})
    pips.forEach((dot,i)=>{dot.onclick=()=>show(i)})
    get('.prev').onclick = ()=>show(current-1)
    get('.next').onclick = ()=>show(current+1)
    get('.reel').onkeydown = event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return
      event.preventDefault()
      show(current+(event.key==='ArrowRight'?1:-1))
      if(pips.includes(event.target)||event.target.closest('.slide'))pips[current].focus()
    }
  }
  const filters=all('[data-filter]')
  if(filters.length){
    get('.filters').hidden=false
    filters.forEach(button=>button.onclick=()=>{
      filters.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
      all('[data-status]').forEach(row=>{row.hidden=button.dataset.filter!=='All'&&row.dataset.status!==button.dataset.filter})
    })
  }
  const copy = get('.copy-link')
  copy.hidden=false
  copy.onclick = async ()=>{
    const badge = get('.badge')
    const stamp = badge.querySelector('.stamp').cloneNode(true)
    stamp.style.cssText='display:inline-grid;box-sizing:border-box;align-content:center;justify-items:center;width:88px;height:31px;border:3px double;font:11px/1.15 monospace;color:inherit'
    const link = badge.cloneNode(false)
    link.append(stamp)
    try {
      await navigator.clipboard.writeText(link.outerHTML)
      copy.textContent='Copied!'
    } catch {
      const field = get('.embed textarea')
      get('.embed').hidden=false
      field.value=link.outerHTML
      field.focus()
      field.select()
      copy.textContent='Select code'
    }
    setTimeout(()=>copy.textContent='Copy HTML',2500)
  }
}
enableInk()
