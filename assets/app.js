(async function(){
  const $ = (id)=>document.getElementById(id);
  const set = (id,html)=>{ const el=$(id); if(el) el.innerHTML=html; };
  // Every data-derived value that reaches innerHTML goes through esc(), num()/fmt() or safeUrl()+esc().
  const esc = (s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only http(s) links and the repository's own briefs/ and docs/ pages may become an href; anything else renders no link.
  const safeUrl = (u)=> (typeof u==='string' && (/^https?:\/\//i.test(u) || /^(briefs|docs)\//.test(u))) ? u : '';
  const link = (u,label,lead=' ')=>{ const s=safeUrl(u); return s ? `${lead}<a href="${esc(s)}">${label}</a>` : ''; };
  const toNum = (v)=> (v===null||v===undefined||v==='') ? NaN : Number(v);
  const num = (v)=>{ const n=toNum(v); return Number.isFinite(n) ? String(n) : '—'; };
  const fmt = (v,d=1,suf='')=>{ const n=toNum(v); return Number.isFinite(n) ? n.toFixed(d)+suf : '—'; };
  const obj = (x)=> (x&&typeof x==='object'&&!Array.isArray(x)) ? x : {};
  const list = (x)=> Array.isArray(x) ? x.filter(i=>i&&typeof i==='object') : [];
  const chip = (c)=> c==='R' ? `<span class="chip r">Red</span>` : c==='Y' ? `<span class="chip y">Yellow</span>` : c==='G' ? `<span class="chip g">Green</span>`
    : c==='N' ? `<span class="chip n">Not scored</span>` : `<span class="chip n">n/a</span>`;
  const fmtWith = (opts)=>(iso)=>{ const d=new Date(iso+'T12:00:00Z'); return isNaN(d) ? String(iso??'') : d.toLocaleDateString('en-US',{...opts,timeZone:'UTC'}); };
  const fmtDate = fmtWith({weekday:'short',month:'short',day:'numeric'});
  const fmtShort = fmtWith({month:'short',day:'numeric'});
  const getJSON = (u)=>fetch(u,{cache:'no-cache'}).then(r=>{ if(!r.ok) throw new Error(u+' '+r.status); return r.json(); });
  const stop = (html,live)=>{ set('now-body',html); set('live',live); };

  // BASELINE REFERENCE (static HTML fragment shipped with the page, not data; loads whatever happens to the data below)
  (async()=>{ let html='<p class="small">Reference unavailable.</p>';
    try{ const r=await fetch('assets/reference.html',{cache:'no-cache'}); if(r.ok) html=await r.text(); }catch(e){}
    set('baseline-body',html); })();

  let runs, events, fw;
  try{ [runs, events, fw] = await Promise.all(['data/runs.json','data/events.json','data/framework.json'].map(getJSON)); }
  catch(e){ stop(`<div class="err">Could not load data: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return; }
  runs = Array.isArray(runs) ? runs.filter(r=>r&&typeof r==='object'&&typeof r.date==='string') : [];
  if(!runs.length){ stop('<p>No scored days yet.</p>', 'No scored days yet'); return; }
  events = list(events); fw = obj(fw);
  runs.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  const latest = runs[runs.length-1], prev = runs.length>1?runs[runs.length-2]:null, base = runs[0];
  const holidays = Array.isArray(fw.market_holidays) ? fw.market_holidays : [];
  let status=null; try{ status=await getJSON('data/status.json'); }catch(e){}

  // Overnight strip and event log are rebuilt by the two-minute timer, so they live in functions.
  // Both write to the page only when their content changed, so a timer tick does not disturb a reader's selection or focus.
  let stripKey=null, logKey=null;
  const showStrip = (s)=>{ const el=$('strip'); if(!el) return; const key=s?s.cls+'|'+s.html:''; if(key===stripKey) return; stripKey=key;
    if(s){ el.className='strip '+s.cls; el.innerHTML=s.html; el.hidden=false; } else { el.hidden=true; el.innerHTML=''; } };
  const LOG_N=30; let logAll=false;
  const MARK='<span class="mark" style="margin-left:0;margin-right:6px">';
  const eventHTML = (e)=>`<li><span class="d">${esc(e.date)}</span><div><span class="kind ${esc(e.type)}">${esc(e.type)}</span>${e.tier?`${MARK}${esc(e.tier)}</span>`:''}${e.basis==='snippet'?`${MARK}lead, not opened</span>`:''}${esc(e.t)}${link(e.url,'source')}${e.tag?`<div class="small">${esc(e.tag)}</div>`:''}${Array.isArray(e.signals)&&e.signals.length?`<div class="small">Signals: ${e.signals.map(x=>esc(x)).join(', ')}</div>`:''}</div></li>`;
  const buildLog = ()=>{   // newest date first; within a date the entry added last comes first
    const ev=events.map((e,i)=>[e,i]).sort((a,b)=>{ const x=String(a[0].date??''), y=String(b[0].date??''); return x<y?1:x>y?-1:b[1]-a[1]; }).map(p=>p[0]);
    return {html: ev.slice(0, logAll?ev.length:LOG_N).map(eventHTML).join(''), more: !logAll && ev.length>LOG_N};
  };
  const showLog = (l)=>{ if(l.html!==logKey){ set('log',l.html); logKey=l.html; } const b=$('log-more'); if(b) b.hidden=!l.more; };

  // Build every block first and write to the page only once all of them succeeded, so a bad row cannot leave it half-rendered.
  let H;
  try{
    const stages = list(fw.stages), pillars = list(fw.pillars);
    const stageName = (n)=>{ const s=stages.find(x=>toNum(x.n)===n); return s ? s.name : ('Stage '+num(n)); };
    const sigOf = (row,id)=>{ const all=obj(row&&row.signals); const s=Object.prototype.hasOwnProperty.call(all,id)?all[id]:null; return (s&&typeof s==='object') ? s : null; };

    // NOW
    const stage = toNum(latest.stage);
    const ampClass = latest.amplifier==='HIGH'?'r':latest.amplifier==='MEDIUM'?'y':'g';
    const stageClass = stage>=4?'r':stage>=1?'y':stage>=0?'g':'';
    const sigs = obj(latest.signals);
    const nAE = latest.signals ? Object.keys(sigs).filter(k=>/^[A-E]\d/.test(k)).length : 25;
    const circClass = latest.circularity==='BREAKING'?'r':latest.circularity==='HIGH'?'y':latest.circularity?'g':'';
    const changed = list(latest.changed);
    const changedHtml = changed.length
      ? `<ul class="changed">${changed.map(c=>`<li><b>${esc(c.signal)}</b> ${chip(c.from)} &rarr; ${chip(c.to)} &middot; ${esc(c.why)}</li>`).join('')}</ul>`
      : `<p class="small" style="margin-top:8px">No signal changed color in the latest run.</p>`;
    // How each of today's readings was obtained; shown once the rows carry a "basis".
    let coverage='';
    const sigList = Object.values(sigs).filter(s=>s&&typeof s==='object');
    if(sigList.some(s=>s.basis)){
      const n={opened:0,carried:0,snippet:0,none:0,other:0};
      sigList.forEach(s=>{ n[(s.c==='N'||s.basis==='none') ? 'none' : (s.basis==='opened'||s.basis==='carried'||s.basis==='snippet') ? s.basis : 'other']++; });
      const parts=[[n.opened,'read at source'],[n.carried,'carried'],[n.snippet,n.snippet===1?'unopened lead':'unopened leads'],[n.none,'not scored'],[n.other,'with no basis recorded']];
      coverage=`<p class="small" style="margin-top:8px">Coverage today: ${parts.filter(p=>p[0]>0).map(p=>p[0]+' '+p[1]).join(', ')}.</p>`;
    }
    const top = list(latest.top);
    const nowHtml = `
    <p class="lead">Stage ${num(latest.stage)} of 5: ${esc(latest.stage_label||stageName(stage))}.</p>
    ${latest.credit_stress?`<p class="small" style="margin-top:-6px"><span class="chip r">Credit stress</span> in the leveraged layer: a credit signal is red, but not broadly, freshly or verifiably enough for Stage 5.</p>`:''}
    <div class="now-grid">
      <div class="kpi"><div class="k">Stage</div><div class="v ${stageClass}">${num(latest.stage)}</div><div class="s">${esc(stageName(stage))}</div></div>
      <div class="kpi"><div class="k">Signals, A to E</div><div class="v"><span class="r">${num(latest.reds)}</span> <span style="color:var(--muted);font-size:18px">red</span> <span class="y">${num(latest.yellows)}</span> <span style="color:var(--muted);font-size:18px">yellow</span></div><div class="s">${num(latest.greens)} green of ${nAE}</div></div>
      <div class="kpi"><div class="k">Macro amplifier</div><div class="v ${ampClass}" style="font-size:24px;padding-top:6px">${esc(latest.amplifier||'—')}</div><div class="s">${esc(latest.amplifier_note||'Pillar F: rates, bond volatility, term premium, inflation, Fed path')}</div></div>
      <div class="kpi"><div class="k">Circularity</div><div class="v ${circClass}" style="font-size:24px;padding-top:6px">${esc(latest.circularity||'—')}</div><div class="s">${esc(latest.circularity_note||'Pillar G: insider funding share, loop cash gap, filing fingerprints, growth outside the loop')}</div></div>
      <div class="kpi"><div class="k">As of</div><div class="v" style="font-size:22px;padding-top:8px">${esc(fmtDate(latest.date))}</div><div class="s">${latest.as_of==='close'?'US close':esc(latest.as_of||'')}${link(latest.run_url,'run',' &middot; ')}${link(latest.brief,'brief',' &middot; ')}</div></div>
    </div>
    ${coverage}
    <p style="margin-top:12px;max-width:80ch">${esc(latest.read||'')}</p>
    <div class="eyebrow" style="margin-top:14px">Changed since previous run</div>
    ${changedHtml}
    ${top.length?`<div class="eyebrow" style="margin-top:14px">Top developments</div><ul class="changed">${top.map(t=>`<li><span class="mark ${t.kind==='HARD'?'hot':''}" style="margin-left:0;margin-right:6px">${esc(t.kind)}</span>${esc(t.t)}${link(t.url,'source')}</li>`).join('')}</ul>`:''}
  `;

    // SPARKLINES
    const spark = (key, label, fmtFn)=>{
      const pts = runs.map(r=>{ const v=toNum(obj(r.market)[key]); return Number.isFinite(v)?v:null; });
      const vals = pts.filter(v=>v!==null);
      if(!vals.length) return '';
      const W=240,H=48,P=4; const min=Math.min(...vals), max=Math.max(...vals); const span=(max-min)||1;
      const x=(i)=>P+(runs.length===1?W/2:(i*(W-2*P)/(runs.length-1)));
      const y=(v)=>P+(H-2*P)*(1-(v-min)/span);
      let d='', first=true, circles='';
      pts.forEach((v,i)=>{ if(v===null) return; d+=(first?'M':'L')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; first=false; });
      const li=pts.length-1; const lastV=pts[li];
      if(lastV!==null) circles=`<circle cx="${x(li).toFixed(1)}" cy="${y(lastV).toFixed(1)}" r="3.5" fill="var(--accent)"/>`;
      return `<div class="spark"><div class="k">${esc(label)}</div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)} trend"><path d="${d.trim()}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${circles}</svg><div class="last">${fmtFn(lastV)} <span style="color:var(--muted)">&middot; range ${fmtFn(min)} to ${fmtFn(max)}</span></div></div>`;
    };
    const sparks = [
      spark('sox_dd','SOX drawdown from high',v=>fmt(v,1,'%')),
      spark('nvda_dd','Nvidia drawdown from high',v=>fmt(v,1,'%')),
      spark('tnx','10-year yield',v=>fmt(v,2,'%')),
      spark('hy_oas','High-yield OAS',v=>fmt(v,0,' bp')),
    ].join('');

    // TREND TABLE, newest first. A marker row sits between the last run before a rule change and the first run on or after it.
    const COLS = ['Date','Stage','Red','Yellow','Amplifier','Circularity','SOX dd','NVDA dd','10y','HY OAS','VIX','MOVE','Changed / driver'];
    const rules = list(fw.rule_changes).filter(x=>typeof x.date==='string').map((x,i)=>({date:x.date,t:x.t,i})).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:b.i-a.i);
    const ruleRow = (x)=>`<tr class="rulechange"><td colspan="${COLS.length}">Rules changed ${esc(fmtDate(x.date))}${x.t?': '+esc(x.t):''}</td></tr>`;
    let trendRows='', k=0;
    for(const r of [...runs].reverse()){
      while(k<rules.length && rules[k].date>r.date) trendRows += ruleRow(rules[k++]);
      const m=obj(r.market), ch=list(r.changed);
      const lead = (Array.isArray(r.top)&&r.top[0]&&typeof r.top[0].t==='string') ? r.top[0].t : '';
      const note = ch.length ? ch.map(c=>`${esc(c.signal)} ${esc(c.from)}&rarr;${esc(c.to)}`).join(', ') : esc(lead.slice(0,90))+(lead.length>90?'&hellip;':'');
      trendRows += `<tr><td>${esc(fmtDate(r.date))}</td><td>${num(r.stage)}</td><td style="color:var(--r)">${num(r.reds)}</td><td style="color:var(--y)">${num(r.yellows)}</td><td class="amp">${esc(r.amplifier||'—')}</td><td class="amp">${esc(r.circularity||'—')}</td><td>${fmt(m.sox_dd,1,'%')}</td><td>${fmt(m.nvda_dd,1,'%')}</td><td>${fmt(m.tnx,2,'%')}</td><td>${fmt(m.hy_oas,0)}</td><td>${fmt(m.vix,1)}</td><td>${fmt(m.move,0)}</td><td class="note">${note}</td></tr>`;
    }
    while(k<rules.length) trendRows += ruleRow(rules[k++]);
    const trend = `<thead><tr>${COLS.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${trendRows}</tbody>`;

    // SCOREBOARD
    let sb='<thead><tr><th>#</th><th>Signal</th><th>Reading</th><th>Status</th><th>Thresholds</th></tr></thead><tbody>';
    for(const p of pillars){
      sb += `<tr class="pillar"><th colspan="5">${esc(p.id)} &middot; ${esc(p.name)}. ${esc(p.role)}</th></tr>`;
      for(const s of list(p.signals)){
        const cur = sigOf(latest,s.id), was = sigOf(base,s.id), pv = sigOf(prev,s.id);
        let marks='';
        if(cur && cur.basis==='carried') marks += `<span class="mark">carried</span>`;
        if(cur && cur.basis==='snippet') marks += `<span class="mark">lead, not opened</span>`;
        if(was && cur && was.c!==cur.c) marks += `<span class="mark hot">vs baseline ${esc(was.c)}&rarr;${esc(cur.c)}</span>`;
        if(pv && cur && pv.c!==cur.c) marks += `<span class="mark hot">vs prev ${esc(pv.c)}&rarr;${esc(cur.c)}</span>`;
        const asOf = (cur && cur.as_of) ? `<div class="small">as of ${esc(fmtShort(cur.as_of))}</div>` : '';
        sb += `<tr><td class="id">${esc(s.id)}</td><td>${esc(s.name)}</td><td class="val">${esc(cur&&cur.v||'—')}${asOf}</td><td>${cur?chip(cur.c):'<span class="chip n">n/a</span>'}${marks}</td><td class="note">Green ${esc(s.g)} &middot; Yellow ${esc(s.y)} &middot; Red ${esc(s.r)}</td></tr>`;
      }
    }
    const score = sb+'</tbody>';

    // CALENDAR
    const cal = list(fw.calendar).map(c=>`<li><span class="d">${esc(c.when)}</span><div>${esc(c.what)}</div></li>`).join('');

    // TRACKERS
    const TR = [
      {key:'aibubble_watch', name:'aibubble.watch', url:'https://aibubble.watch/en-US/ai-bubble-monitor', fmt:v=>fmt(v,0), what:'Composite 0 to 100 from five sub-indicators including narrative heat'},
      {key:'aibubblemonitor', name:'aibubblemonitor.com', url:'https://aibubblemonitor.com/', fmt:v=>fmt(v,0), what:'Composite 0 to 100: valuation, momentum, concentration, systemic risk'},
      {key:'boomorbubble', name:'Exponential View', url:'https://boomorbubble.ai/', fmt:v=>num(v)+'/5', what:'Red gauges of five; two reds mean trouble, three imminent trouble'},
      {key:'polymarket_burst', name:'Polymarket', url:'https://polymarket.com/event/ai-bubble-burst-by', fmt:v=>fmt(v,v<10?1:0,'%'), what:'Price of "AI bubble burst in 2026?" resolving yes'}
    ];
    const trackers = TR.map(t=>{
      const series = runs.map(r=>{ const v=toNum(obj(obj(r.trackers)[t.key]).v); return Number.isFinite(v)?v:null; });   // finite numbers only
      const idxs = series.map((v,i)=>v===null?-1:i).filter(i=>i>=0);
      const head = `<span class="k"><a href="${esc(t.url)}">${esc(t.name)}</a></span>`;
      if(!idxs.length) return `<div class="tile">${head}<span class="v num">—</span><span class="l">${esc(t.what)}. No reading recorded yet.</span></div>`;
      const li=idxs[idxs.length-1], fi=idxs[0]; const cur=runs[li].trackers[t.key];
      const vals=idxs.map(i=>series[i]); const min=Math.min(...vals), max=Math.max(...vals), span=(max-min)||1;
      const W=240,H=36,P=3; const x=(i)=>P+(runs.length===1?W/2:i*(W-2*P)/(runs.length-1)); const y=(v)=>P+(H-2*P)*(1-(v-min)/span);
      let d='', firstPt=true; series.forEach((v,i)=>{ if(v===null) return; d+=(firstPt?'M':'L')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; firstPt=false; });
      const extra = (t.key==='polymarket_burst'&&cur.v2027!=null)?` By mid-2027: ${fmt(cur.v2027,1,'%')}.`:'';
      const asof = fmtDate(cur.date||runs[li].date);
      const baseNote = fi!==li ? ` &middot; Sep 15 baseline ${t.fmt(series[fi])}` : '';
      return `<div class="tile">${head}<span class="v num">${t.fmt(series[li])}</span><span class="l">${cur.label?`<b>${esc(cur.label)}.</b> `:''}${esc(t.what)}.${extra}</span><svg class="tspark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t.name)} trend"><path d="${d.trim()}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg><span class="l">As of ${esc(asof)}${cur.carried?' &middot; <span class="mark">carried</span>':''}${baseNote}</span></div>`;
    }).join('');

    // FRAMEWORK REFERENCE
    let fb = fw.method_note ? `<p>${esc(fw.method_note)}</p>` : '';
    fb += `<h3>Stages and the dot-com template</h3><div class="tblwrap"><table class="stagetbl"><thead><tr><th>Stage</th><th>Rule</th><th>Dot-com analogue</th></tr></thead><tbody>${stages.map(s=>`<tr><td><b>${num(s.n)} &middot; ${esc(s.name)}</b></td><td>${esc(s.rule)}</td><td>${esc(s.dotcom||'')}</td></tr>`).join('')}</tbody></table></div>`;
    if(fw.amplifier) fb += `<h3>Macro amplifier</h3><p>${esc(fw.amplifier.rule)}</p>`;
    if(fw.circularity) fb += `<h3>Circularity</h3><p>${esc(fw.circularity.rule)}</p>`;
    if(fw.scoring) fb += `<h3>Scoring notes</h3><p>${esc(fw.scoring.rule)}</p>`;
    if(fw.evidence && fw.evidence.rule) fb += `<h3>Evidence rule</h3><p>${esc(fw.evidence.rule)}</p>`;
    fb += `<h3>Source register</h3><div class="tblwrap"><table><thead><tr><th>Tier</th><th>What</th><th>May it change a color?</th><th>Examples</th></tr></thead><tbody>${list(fw.source_tiers).map(t=>`<tr><td class="id">${esc(t.tier)}</td><td>${esc(t.name)}</td><td>${esc(t.can)}</td><td class="note">${esc(t.examples)}</td></tr>`).join('')}</tbody></table></div>`;
    // newest first; of two entries with the same date, the one added later comes first
    const changes = list(fw.changelog).map((c,i)=>[c,i]).sort((a,b)=> String(b[0].date||'').localeCompare(String(a[0].date||'')) || b[1]-a[1]).map(x=>x[0]);
    fb += `<h3>Changelog</h3><ul class="log">${changes.map(c=>`<li><span class="d">${esc(c.date)}</span><div>${esc(c.t)}</div></li>`).join('')}</ul>`;
    fb += `<p class="small" style="margin-top:14px">Full definitions: <a href="docs/ai-bubble-signal-framework.md">framework document</a> &middot; <a href="docs/routine-prompt.md">the routine's prompt</a>.</p>`;

    const t0 = new Date();
    H = {now: nowHtml, sparks, trend, score, cal, trackers, framework: fb, log: buildLog(),
         live: AIBW.headerHTML(latest, runs.length, t0, holidays), strip: AIBW.stripHTML(latest, status, events, t0, holidays)};
  }catch(e){
    stop(`<div class="err">Could not render the dashboard: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return;
  }
  set('live',H.live); showStrip(H.strip);
  set('now-body',H.now); set('sparks',H.sparks); set('trend',H.trend); set('score',H.score);
  showLog(H.log); { const b=$('log-more'); if(b) b.onclick=()=>{ logAll=true; showLog(buildLog()); }; }
  set('cal',H.cal); set('trackers',H.trackers); set('framework-body',H.framework);

  // Every two minutes: refresh the header from the heartbeat (data/status.json, a few hundred bytes). The event log is read again only when
  // the heartbeat shows a new overnight report, and the full history only when it names a row this page does not show; then the page reloads.
  const pollMem = {ovn: AIBW.ovnKey(status)};
  setInterval(async()=>{
    const now=new Date();
    try{ set('live', AIBW.headerHTML(latest, runs.length, now, holidays)); }catch(e){}
    try{ const s=await getJSON('data/status.json'); if(s && typeof s==='object') status=s; }catch(e){}
    let want={rows:false, events:false};
    try{ want=AIBW.plan(pollMem, status, latest, AIBW.daily(latest, now, holidays).state!=='ok'); }catch(e){}
    try{
      if(want.events){ const ev=await getJSON('data/events.json'); if(Array.isArray(ev)){ events=list(ev); showLog(buildLog()); } }
      showStrip(AIBW.stripHTML(latest, status, events, now, holidays));
    }catch(e){}
    try{
      if(want.rows){
        const rows=list(await getJSON('data/runs.json')).filter(x=>typeof x.date==='string');
        if(rows.length){ const last=rows.reduce((m,x)=>x.date>m.date?x:m, rows[0]);
          if(last.date>latest.date || (last.date===latest.date && (last.as_of!==latest.as_of || (last.close_date||'')!==(latest.close_date||'')))) location.reload(); }
      }
    }catch(e){}
  }, 120000);
})();
