// Header status helpers shared by index.html and retro.html (also loadable in node for tests).
// Every function that reasons about the schedule takes an optional trailing `holidays` array of ISO dates (US market holidays).
(function(root){
  const DAILY_HOUR=23, OVN_HOUR=13, DAY=86400000;           // routine slots, UTC, trading days
  const pad=(n)=>String(n).padStart(2,'0');
  const isoUTC=(d)=>d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());
  const weekday=(d)=>{const w=d.getUTCDay();return w>=1&&w<=5;};
  // A trading day is a UTC weekday whose ISO date is not a listed market holiday.
  const trading=(d,holidays)=>weekday(d)&&!(Array.isArray(holidays)&&holidays.includes(isoUTC(d)));
  const slotOn=(d,h)=>new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),h));
  const lastSlot=(now,h,holidays)=>{let s=slotOn(now,h); if(s>now) s=new Date(s.getTime()-DAY); while(!trading(s,holidays)) s=new Date(s.getTime()-DAY); return s;};
  const nextSlot=(now,h,holidays)=>{let s=slotOn(now,h); if(s<=now) s=new Date(s.getTime()+DAY); while(!trading(s,holidays)) s=new Date(s.getTime()+DAY); return s;};
  const fmtDate=(iso)=>new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
  const esc=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const localDay=(d,now)=>{                                  // today, tomorrow or a weekday name, in the viewer's zone
    const k=(x)=>x.toLocaleDateString('en-US',{year:'numeric',month:'2-digit',day:'2-digit'});
    if(k(d)===k(now)) return 'today';
    if(k(d)===k(new Date(now.getTime()+DAY))) return 'tomorrow';
    return d.toLocaleDateString('en-US',{weekday:'long'});
  };
  const localTime=(d)=>d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  // The close a row covers. A pre-close "open" row carries the previous close in close_date.
  const covers=(latest)=>latest.close_date||latest.date;

  // What the latest row covers, and whether the next scoring is due, running or late.
  // Freshness is judged by the close the row covers, not by the row's own date.
  function daily(latest, now, holidays){
    const slot=lastSlot(now,DAILY_HOUR,holidays), expected=isoUTC(slot);
    const through=covers(latest);
    const scored = through>=expected;
    const out={through, pre: latest.as_of==='open', expected};
    if(scored){ const n=nextSlot(now,DAILY_HOUR,holidays); out.state='ok'; out.next=n; out.nextLabel=localDay(n,now)+', '+localTime(n); }
    else { const late=(now-slot)/60000; out.state = late<75 ? 'running' : 'late'; out.lateMinutes=Math.round(late); }
    return out;
  }
  // The morning overnight watch: today's heartbeat, else today's overnight event, else a missing report.
  // Nothing is expected on a weekend or a market holiday.
  function overnight(latest, status, events, now, holidays){
    if(!trading(now,holidays)) return null;
    const today=isoUTC(now);
    if(latest && covers(latest)>=today) return null;                         // the day is scored
    const due=slotOn(now,OVN_HOUR);
    if(now<due) return null;
    const o=status&&status.overnight;
    if(o && o.date===today) return {state:o.result==='alert'?'alert':'quiet', time:o.last_run_utc?new Date(o.last_run_utc):null, note:o.note||''};
    const ev=(Array.isArray(events)?events:[]).filter(e=>e&&e.type==='overnight'&&e.date===today);
    if(ev.length){ const t=String(ev[ev.length-1].t||''); return {state:'alert', time:null, note:t.length>150?t.slice(0,147).replace(/\s+\S*$/,'')+'…':t}; }
    if((now-due)/60000>45) return {state:'missing', time:null, note:'has not reported today'};
    return null;
  }
  const throughHTML=(latest)=> latest.as_of==='open'
    ? `Pre-close reading <b>${esc(fmtDate(latest.date))}</b>`
    : `Scored through <b>${esc(fmtDate(covers(latest)))}</b> close`;
  function headerHTML(latest, nRuns, now, holidays){
    const d=daily(latest, now, holidays);
    const second = d.state==='ok' ? `Next scoring ${esc(d.nextLabel)}`
      : d.state==='running' ? `<span class="run">Scoring the ${esc(fmtDate(d.expected))} close now</span>`
      : `<span class="late">${esc(fmtDate(d.expected))} scoring is late</span>`;
    return `${throughHTML(latest)} &middot; ${second} &middot; ${esc(Number(nRuns)||0)} trading days`;
  }
  function stripHTML(latest, status, events, now, holidays){
    const o=overnight(latest,status,events,now,holidays);
    if(!o) return null;
    if(o.state==='missing') return {cls:'missing', html:`<span class="dot"></span><b>Overnight watch ${esc(o.note)}</b>`};
    const when=(o.time&&!isNaN(o.time))?esc(localTime(o.time)):'this morning';
    return {cls:o.state, html:`<span class="dot"></span><b>Overnight watch ${when}</b><span>${esc(o.note)}</span>`};
  }
  const api={daily,overnight,headerHTML,stripHTML,throughHTML,fmtDate};
  if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.AIBW=api;
})(typeof window!=='undefined'?window:globalThis);
