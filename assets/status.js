// Header status helpers shared by index.html and retro.html (also loadable in node for tests).
// Every function that reasons about the schedule takes an optional trailing `holidays` array of ISO dates (US market holidays).
(function(root){
  const DAILY_HOUR=23, OVN_NY_HOUR=8, DAY=86400000;         // the daily check runs at 23:00 UTC, the overnight watch at 8:00 in New York, on trading days
  const pad=(n)=>String(n).padStart(2,'0');
  const isoUTC=(d)=>d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate());
  const weekday=(d)=>{const w=d.getUTCDay();return w>=1&&w<=5;};
  // A trading day is a UTC weekday whose ISO date is not a listed market holiday.
  const trading=(d,holidays)=>weekday(d)&&!(Array.isArray(holidays)&&holidays.includes(isoUTC(d)));
  const slotOn=(d,h)=>new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),h));
  // h o'clock in New York on the UTC date of d, as a UTC time: for 8:00 that is 13:00 UTC in winter and 12:00 UTC in summer.
  const nySlot=(d,h)=>{
    try{
      const part=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',hour12:false}).formatToParts(slotOn(d,12)).find(p=>p.type==='hour');
      const ny=Number(part&&part.value);
      if(Number.isFinite(ny)&&ny>=6&&ny<=9) return slotOn(d,h+12-ny);
    }catch(e){}
    return slotOn(d,h+5);
  };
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
    const o=status&&status.overnight;                                        // a report for today shows as soon as it exists
    if(o && o.date===today) return {state:o.result==='alert'?'alert':'quiet', time:o.last_run_utc?new Date(o.last_run_utc):null, note:o.note||''};
    const ev=(Array.isArray(events)?events:[]).filter(e=>e&&e.type==='overnight'&&e.date===today);
    if(ev.length){ const t=String(ev[ev.length-1].t||''); return {state:'alert', time:null, note:t.length>150?t.slice(0,147).replace(/\s+\S*$/,'')+'…':t}; }
    const due=nySlot(now,OVN_NY_HOUR);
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
  // The two-minute refresh reads only the heartbeat (data/status.json, a few hundred bytes) and downloads more when the heartbeat says there is more.
  // ovnKey names the overnight report a page already holds; plan says what this tick should fetch. `mem` carries counters from tick to tick.
  const ovnKey=(status)=>{ const o=status&&status.overnight; return (o&&typeof o==='object') ? [o.last_run_utc,o.date,o.result].map(x=>String(x??'')).join('|') : ''; };
  function plan(mem, status, latest, due){
    mem.tick=(mem.tick||0)+1;
    const key=ovnKey(status);
    if(mem.ovn===undefined) mem.ovn=key;
    else if(key!==mem.ovn){ mem.ovn=key; mem.evLeft=5; }                   // a new overnight report: read the events now and for ten minutes, in case a cached copy lags
    const events=(mem.evLeft||0)>0; if(events) mem.evLeft--;
    const d=status&&status.daily, beat=!!(d&&typeof d==='object'&&typeof d.row_date==='string');
    const ahead = beat && !!latest && typeof latest.date==='string' && (d.row_date>latest.date || (d.row_date===latest.date &&
      ((typeof d.as_of==='string' && d.as_of!==(latest.as_of||'')) || (typeof d.scored_through==='string' && d.scored_through!==covers(latest)))));
    let rows=false;
    if(ahead){ mem.rowTries=(mem.rowTries||0)+1; rows = mem.rowTries<=15 || mem.tick%5===0; }   // the heartbeat names a row this page does not show
    else { mem.rowTries=0; rows = !beat && !!due && mem.tick%5===0; }                          // no heartbeat to go by: look every ten minutes while a scoring is due
    return {rows, events};
  }
  // The stress flags beside the stage: a red that is real but too narrow, or too old, to move the stage.
  const STRESS=[
    ['credit_stress','Credit stress',['C1','C4','C5'],'in the leveraged layer: a credit signal is red, but not broadly, freshly or verifiably enough for Stage 5.'],
    ['revenue_stress','Revenue stress',['D1','D3','B3','G2','G3','G4'],'one revenue signal is red. Stage 3 needs two.'],
    ['capex_stress','Capex stress',['B2','B4'],'a pause or a supply-chain signal is red. Stage 4 needs a hyperscaler cutting its guidance, a pause together with falling supply-chain orders, or pauses at two top-tier companies inside 20 trading days.'],
  ];
  const fmtDay=(iso)=>new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  function stressHTML(row){
    const sig=(row&&row.signals&&typeof row.signals==='object')?row.signals:{};
    return STRESS.filter(f=>row&&row[f[0]]===true).map(f=>{
      const reds=f[2].map(k=>sig[k]).filter(s=>s&&s.c==='R');
      const old=reds.length>0&&reds.every(s=>s.stale===true);
      const since=old?reds.map(s=>String(s.as_of||'')).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop():null;
      const note=old?` Unconfirmed${since?' since '+esc(fmtDay(since)):''}: the reading is past its age limit.`:'';
      const named=(f[0]==='capex_stress'&&Array.isArray(row.pauses))?row.pauses.filter(p=>p&&typeof p.company==='string'&&p.company.trim()).slice(0,6).map(p=>esc(p.company.trim())):[];
      const counted=named.length?` Pauses counted now: ${named.join(', ')}.`:'';
      return `<p class="small" style="margin-top:-6px"><span class="chip r">${f[1]}</span> ${f[3]}${counted}${note}</p>`;
    }).join('');
  }

  const api={daily,overnight,headerHTML,stripHTML,throughHTML,fmtDate,plan,ovnKey,stressHTML};
  if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.AIBW=api;
})(typeof window!=='undefined'?window:globalThis);
