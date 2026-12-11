// New layout (on trial). Reads the same data files as the classic page, plus two optional side files
// (data/next/events-extra.json and data/next/reads.json). Every enrichment falls back to the plain entry.
(async function(){
  const $ = (id)=>document.getElementById(id);
  const esc = (s)=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const chip = (c)=> c==='N' ? `<span class="chip n">Not scored</span>` : `<span class="chip ${c==='R'?'r':c==='Y'?'y':'g'}">${c==='R'?'Red':c==='Y'?'Yellow':'Green'}</span>`;
  const fmt = (v,d=1,suf='')=> (v===null||v===undefined||isNaN(v)) ? '—' : (Number(v).toFixed(d)+suf);
  const num = (v,d=0)=> (v===null||v===undefined||isNaN(v)) ? '—' : Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
  const fmtDate = (iso)=>{const d=new Date(iso+'T12:00:00Z');return d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});};
  const monDay = (iso)=>new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const DATA='../data/';
  const get=(u)=>fetch(u,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(u+' '+r.status);return r.json();});
  const opt=(u)=>fetch(u,{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}));
  let runs, events, fw;
  try{ [runs, events, fw] = await Promise.all([get(DATA+'runs.json'),get(DATA+'events.json'),get(DATA+'framework.json')]); }
  catch(e){ $('now-body').innerHTML=`<div class="err">Could not load data: ${esc(e.message)}</div>`; return; }
  const [evx, rdx] = await Promise.all([opt(DATA+'next/events-extra.json'), opt(DATA+'next/reads.json')]);
  runs.sort((a,b)=>a.date<b.date?-1:1);
  const latest = runs[runs.length-1], prev = runs.length>1?runs[runs.length-2]:null, base = runs[0];
  const stageName = (n)=>{const s=fw.stages.find(x=>x.n===n);return s?s.name:('Stage '+n);};
  const stageCls = (n)=> n>=4?'r':n>=1?'y':'g';

  // status line and overnight strip, shared with the classic page
  let status=null; try{const r=await fetch(DATA+'status.json',{cache:'no-store'}); if(r.ok) status=await r.json();}catch(e){}
  $('live').innerHTML = AIBW.headerHTML(latest, runs.length, new Date());
  const strip = AIBW.stripHTML(latest, status, events, new Date());
  if(strip){ const el=$('strip'); el.className='strip '+strip.cls; el.innerHTML=strip.html; el.hidden=false; }
  setInterval(async()=>{
    const now=new Date(); $('live').innerHTML = AIBW.headerHTML(latest, runs.length, now);
    if(AIBW.daily(latest, now).state!=='ok'){
      try{ const rows=await get(DATA+'runs.json'); const last=rows.reduce((m,x)=>x.date>m.date?x:m, rows[0]);
        if(last.date>latest.date || (last.date===latest.date && last.as_of!==latest.as_of)) location.reload(); }catch(e){}
    }
  }, 120000);

  // ---------- THE DAY READER ----------
  let di = runs.length-1;
  const partsOf = (r)=> r.read_parts || rdx[r.date] || null;
  // split prose into sentences, without breaking after a title or an abbreviation such as "Mr." or "vs."
  const ABBR = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Gov|Sen|Rep|Inc|Corp|Co|Ltd|vs|No|St|Jr|Sr|approx|est|U\.S|e\.g|i\.e|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.$/;
  const sentences = (t)=>String(t||'').split(/(?<=[.!?])\s+(?=[A-Z"'(])/).filter(Boolean)
    .reduce((a,s)=>{ if(a.length && ABBR.test(a[a.length-1])) a[a.length-1]+=' '+s; else a.push(s); return a; },[]);
  const signed = (v,d,suf)=> (v>=0?'+':'−')+Math.abs(v).toFixed(d)+suf;
  const TAPE = [
    {k:'spx',  l:'S&P 500',       f:v=>num(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%')},
    {k:'ndx',  l:'Nasdaq 100',    f:v=>num(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%')},
    {k:'sox',  l:'Chip index (SOX)',    f:v=>num(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%'), dd:'sox_dd'},
    {k:'nvda', l:'Nvidia',        f:v=>'$'+num(v,2),  d:(v,p)=>signed((v/p-1)*100,1,'%'), dd:'nvda_dd'},
    {k:'tnx',  l:'10-year yield', f:v=>fmt(v,2,'%'),  d:(v,p)=>signed((v-p)*100,0,' bp')},
    {k:'hy_oas',l:'High-yield spread', f:v=>fmt(v,0,' bp'), d:(v,p)=>signed(v-p,0,' bp')},
    {k:'vix',  l:'VIX',           f:v=>fmt(v,1),      d:(v,p)=>signed(v-p,1,'')},
    {k:'move', l:'MOVE',          f:v=>fmt(v,0),      d:(v,p)=>signed(v-p,0,'')}
  ];
  function tapeHTML(r, p){
    const m=r.market||{}, pm=(p&&p.market)||{};
    const cells = TAPE.filter(t=>m[t.k]!=null).map(t=>{
      const v=Number(m[t.k]), pv=pm[t.k]!=null?Number(pm[t.k]):null;
      let c = (pv!==null&&pv!==0) ? t.d(v,pv)+' on the day' : '';
      if(t.dd && m[t.dd]!=null) c = (pv!==null&&pv!==0 ? t.d(v,pv)+' · ' : '') + fmt(m[t.dd],1,'%')+' from high';
      return `<div><div class="k">${esc(t.l)}</div><div class="v">${t.f(v)}</div><div class="c">${esc(c)||'&nbsp;'}</div></div>`;
    }).join('');
    return cells ? `<div class="tape" aria-label="Market numbers at this close">${cells}</div>` : '';
  }
  function renderDay(){
    const r=runs[di], p=di>0?runs[di-1]:null, isLatest=di===runs.length-1;
    const ampClass = r.amplifier==='HIGH'?'r':r.amplifier==='MEDIUM'?'y':'g';
    const circClass = r.circularity==='BREAKING'?'r':r.circularity==='HIGH'?'y':r.circularity?'g':'';
    const nAE = r.signals ? Object.keys(r.signals).filter(k=>/^[A-E]\d/.test(k)).length : 24;
    const parts = partsOf(r);
    const label = String(r.stage_label||stageName(r.stage)).replace(/\s*\(Stage \d\)/i,'').replace(/[.\s]+$/,''), shortLabel = label.length<=110;
    // long pillar notes read better as rows under the read than squeezed into the tiles
    const ampLong = (r.amplifier_note||'').length>90, circLong = (r.circularity_note||'').length>90;
    // A part is either plain prose or a list of labelled points [{k,t}]. Both render as a list, so no part is a wall of text:
    // labelled points put the label in a left column that reads as an outline; plain prose is shown one sentence per line.
    const ptsOf = (v)=> Array.isArray(v) ? v.filter(x=>x&&x.t) : sentences(v).map(x=>({k:'',t:x}));
    const part = (title, v, cls, empty)=>{
      const pts = ptsOf(v);
      if(!pts.length && !empty) return '';
      const labelled = pts.some(x=>x.k);
      return `<section class="part ${cls||''}"><h3 class="ph">${title}</h3>${
        pts.length ? `<ul class="pts${labelled?'':' plain'}">${pts.map(x=>`<li>${labelled?`<b>${esc(x.k||'')}</b>`:''}<span>${esc(x.t)}</span></li>`).join('')}</ul>`
                   : `<p class="none">${empty}</p>`}</section>`;
    };
    const notes = (ampLong?part('Macro amplifier, in full',r.amplifier_note):'') + (circLong?part('Circularity, in full',r.circularity_note):'');
    let readHtml;
    if(parts && (ptsOf(parts.happened).length||ptsOf(parts.changes).length||ptsOf(parts.net).length)){
      readHtml = `${parts.headline?`<p class="headline">${esc(parts.headline)}</p>`:''}
        <div class="read">
          ${part('What happened',parts.happened)}
          ${part('What it changes',parts.changes)}
          ${part('What cuts the other way',parts.against,'against','The read for this day named nothing on the other side.')}
          ${part('Net',parts.net)}
          ${notes}
        </div>`;
    } else {
      const s=sentences(r.read);
      readHtml = `${s.length?`<p class="headline">${esc(s[0])}</p>`:''}
        <div class="read">${part('The read',s.slice(1).join(' '))}${notes}</div>
        <p class="parts-note">This day's read has not been split into labelled parts yet, so it is shown sentence by sentence.</p>`;
    }
    const changedHtml = (r.changed&&r.changed.length)
      ? `<ul class="changed">${r.changed.map(c=>`<li><b>${esc(c.signal)}</b> ${chip(c.from)} &rarr; ${chip(c.to)} &middot; ${esc(c.why)}</li>`).join('')}</ul>`
      : `<p class="small" style="margin-top:8px">No signal changed color in this run.</p>`;
    $('now-body').innerHTML = `
      <div class="dayhead">
        <div class="eyebrow">${isLatest?'Now':'Looking back'} &middot; ${esc(fmtDate(r.date))} &middot; day ${di+1} of ${runs.length}</div>
        <button class="btn" id="day-prev" ${di===0?'disabled':''}>&larr; Earlier day</button>
        <button class="btn" id="day-next" ${isLatest?'disabled':''}>Later day &rarr;</button>
        <button class="btn" id="day-latest" ${isLatest?'disabled':''}>Latest</button>
      </div>
      <p class="lead">Stage ${r.stage} of 5: ${esc(shortLabel?label:stageName(r.stage))}.</p>
      ${shortLabel?'':`<p class="small" style="margin-top:-6px;max-width:80ch">${esc(label)}.</p>`}
      ${r.credit_stress?`<p class="small" style="margin-top:-6px"><span class="chip r">Credit stress</span> in the leveraged layer: a credit signal is red, but not broadly, freshly or verifiably enough for Stage 5.</p>`:''}
      <div class="now-grid">
        <div class="kpi"><div class="k">Stage</div><div class="v ${stageCls(r.stage)}">${r.stage}</div><div class="s">${esc(stageName(r.stage))}</div></div>
        <div class="kpi"><div class="k">Signals, A to E</div><div class="v"><span class="r">${r.reds}</span> <span style="color:var(--muted);font-size:18px">red</span> <span class="y">${r.yellows}</span> <span style="color:var(--muted);font-size:18px">yellow</span></div><div class="s">${r.greens} green of ${nAE}</div></div>
        <div class="kpi"><div class="k">Macro amplifier</div><div class="v ${ampClass}" style="font-size:24px;padding-top:6px">${esc(r.amplifier||'—')}</div><div class="s">${esc(ampLong||!r.amplifier_note?'Pillar F: rates, bond volatility, term premium, inflation, Fed path':r.amplifier_note)}</div></div>
        <div class="kpi"><div class="k">Circularity</div><div class="v ${circClass}" style="font-size:24px;padding-top:6px">${esc(r.circularity||'—')}</div><div class="s">${esc(circLong||!r.circularity_note?'Pillar G: insider funding share, loop cash gap, filing fingerprints, growth outside the loop':r.circularity_note)}</div></div>
        <div class="kpi"><div class="k">As of</div><div class="v" style="font-size:22px;padding-top:8px">${esc(fmtDate(r.date))}</div><div class="s">${r.as_of==='close'?'US close':esc(r.as_of||'')}${r.run_url?` &middot; <a href="${esc(r.run_url)}">run</a>`:''}${r.brief?` &middot; <a href="../${esc(r.brief)}">brief</a>`:''}</div></div>
      </div>
      ${readHtml}
      ${tapeHTML(r,p)}
      <div class="eyebrow" style="margin-top:16px">Changed since the previous run</div>
      ${changedHtml}
      ${r.top&&r.top.length?`<div class="eyebrow" style="margin-top:14px">Top developments</div><ul class="changed">${r.top.map(t=>`<li><span class="mark ${t.kind==='HARD'?'hot':''}" style="margin-left:0;margin-right:6px">${esc(t.kind)}</span>${esc(t.t)}${t.url?` <a href="${esc(t.url)}">source</a>`:''}</li>`).join('')}</ul>`:''}
      ${events.some(e=>e.date===r.date)?`<p class="small" style="margin-top:12px"><a href="#d-${esc(r.date)}">This day's entries in the event log</a></p>`:''}
    `;
    $('day-prev').onclick=()=>{ if(di>0){ di--; renderDay(); } };
    $('day-next').onclick=()=>{ if(di<runs.length-1){ di++; renderDay(); } };
    $('day-latest').onclick=()=>{ di=runs.length-1; renderDay(); };
  }
  renderDay();

  // ---------- SPARKLINES ----------
  const spark = (key, label, fmtFn)=>{
    const pts = runs.map(r=>r.market&&r.market[key]!=null?Number(r.market[key]):null);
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
  $('sparks').innerHTML = [
    spark('sox_dd','SOX drawdown from high',v=>fmt(v,1,'%')),
    spark('nvda_dd','Nvidia drawdown from high',v=>fmt(v,1,'%')),
    spark('tnx','10-year yield',v=>fmt(v,2,'%')),
    spark('hy_oas','High-yield OAS',v=>fmt(v,0,' bp')),
  ].join('');

  // ---------- TREND TABLE (a date opens that day in the reader) ----------
  const trendRows = runs.map((r,i)=>({r,i})).reverse().map(({r,i})=>{
    const m=r.market||{};
    const note = r.changed&&r.changed.length ? r.changed.map(c=>`${esc(c.signal)} ${esc(c.from)}&rarr;${esc(c.to)}`).join(', ') : (r.top&&r.top[0]?esc(r.top[0].t.slice(0,90))+(r.top[0].t.length>90?'&hellip;':''):'');
    return `<tr><td><a class="day" href="#now" data-day="${i}">${esc(fmtDate(r.date))}</a></td><td>${r.stage}</td><td style="color:var(--r)">${r.reds}</td><td style="color:var(--y)">${r.yellows}</td><td class="amp">${esc(r.amplifier||'—')}</td><td class="amp">${esc(r.circularity||'—')}</td><td>${fmt(m.sox_dd,1,'%')}</td><td>${fmt(m.nvda_dd,1,'%')}</td><td>${fmt(m.tnx,2,'%')}</td><td>${fmt(m.hy_oas,0)}</td><td>${fmt(m.vix,1)}</td><td>${fmt(m.move,0)}</td><td class="note">${note}</td></tr>`;
  }).join('');
  $('trend').innerHTML = `<thead><tr><th>Date</th><th>Stage</th><th>Red</th><th>Yellow</th><th>Amplifier</th><th>Circularity</th><th>SOX dd</th><th>NVDA dd</th><th>10y</th><th>HY OAS</th><th>VIX</th><th>MOVE</th><th>Changed / driver</th></tr></thead><tbody>${trendRows}</tbody>`;
  $('trend').addEventListener('click',(ev)=>{ const a=ev.target.closest('a.day'); if(!a) return; di=Number(a.dataset.day); renderDay(); });

  // ---------- SCOREBOARD ----------
  let sb='<thead><tr><th>#</th><th>Signal</th><th>Reading</th><th>Status</th><th>Thresholds</th></tr></thead><tbody>';
  for(const p of fw.pillars){
    sb += `<tr class="pillar"><th colspan="5">${esc(p.id)} &middot; ${esc(p.name)}. ${esc(p.role)}</th></tr>`;
    for(const s of p.signals){
      const cur = latest.signals?.[s.id]; const was = base.signals?.[s.id]; const pv = prev?.signals?.[s.id];
      let marks='';
      if(was && cur && was.c!==cur.c) marks += `<span class="mark hot">vs baseline ${esc(was.c)}&rarr;${esc(cur.c)}</span>`;
      if(pv && cur && pv.c!==cur.c) marks += `<span class="mark hot">vs prev ${esc(pv.c)}&rarr;${esc(cur.c)}</span>`;
      sb += `<tr><td class="id">${esc(s.id)}</td><td>${esc(s.name)}</td><td class="val">${esc(cur?.v||'—')}</td><td>${cur?chip(cur.c):'<span class="chip n">n/a</span>'}${marks}</td><td class="note">Green ${esc(s.g)} &middot; Yellow ${esc(s.y)} &middot; Red ${esc(s.r)}</td></tr>`;
    }
  }
  $('score').innerHTML = sb+'</tbody>';

  // ---------- EVENT LOG ----------
  const DIRS = {toward:'Toward deflation', against:'Against it', neutral:'Neutral', unmarked:'Not marked yet'};
  const keyOf = (e)=>e.date+'|'+String(e.t||'').slice(0,64);
  const autoHead = (t)=>{                                   // fallback when an entry carries no headline
    const s=String(t||''); const cut=s.search(/[:;.(]\s|\s--\s/);
    let h = (cut>20&&cut<90) ? s.slice(0,cut) : s.split(/\s+/).slice(0,10).join(' ');
    return h.replace(/[,\s]+$/,'') + (h.length<s.length&&!(cut>20&&cut<90)?'…':'');
  };
  const chg = {};                                           // date -> signal -> color change scored that day
  runs.forEach(r=>(r.changed||[]).forEach(c=>{ (chg[r.date]=chg[r.date]||{})[c.signal]=c; }));
  const E = events.map((e,i)=>{
    const x = evx[keyOf(e)]||{};
    const dir = e.dir||x.dir||'unmarked';
    const moved = (e.signals||[]).map(s=>chg[e.date]&&chg[e.date][s]).filter(Boolean);
    return {e, i, h:e.h||x.h||autoHead(e.t), dir:DIRS[dir]?dir:'unmarked', moved, pillars:[...new Set((e.signals||[]).map(s=>s[0]))]};
  });
  const sorted = E.map((x,k)=>({x,k})).sort((a,b)=> a.x.e.date<b.x.e.date?1:a.x.e.date>b.x.e.date?-1:a.k-b.k).map(o=>o.x);
  $('toc-ev').textContent = '('+E.length+')';

  // tally
  const cnt = {toward:0,against:0,neutral:0,unmarked:0}; E.forEach(x=>cnt[x.dir]++);
  const nMoved = E.filter(x=>x.moved.length).length;
  $('tally').innerHTML = `<div class="bar" role="img" aria-label="Balance of the evidence in the log">${['toward','against','neutral','unmarked'].filter(k=>cnt[k]).map(k=>`<i class="${k}" style="width:${(cnt[k]/E.length*100).toFixed(2)}%"></i>`).join('')}</div>
    <div class="legend">${['toward','against','neutral','unmarked'].filter(k=>cnt[k]).map(k=>`<span><i class="key ${k}"></i>${DIRS[k]} <b>${cnt[k]}</b></span>`).join('')}<span>${E.length} entries, ${nMoved} of which moved a signal</span></div>`;

  // map: one column per day, a dot per entry, the stage underneath
  const days = [...new Set([...runs.map(r=>r.date), ...events.map(e=>e.date)])].sort();
  const byDay = {}; E.forEach(x=>{ (byDay[x.e.date]=byDay[x.e.date]||[]).push(x); });
  const stageAt = (d)=>{ let s=null; for(const r of runs){ if(r.date<=d) s=r.stage; else break; } return s; };
  let months='', cols='', stg='', lastStage='?';
  days.forEach((d,j)=>{
    const newMonth = j===0 || d.slice(0,7)!==days[j-1].slice(0,7);
    months += `<span>${newMonth?esc(new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',timeZone:'UTC'})):''}</span>`;
    const list = byDay[d]||[];
    cols += `<button class="col" ${list.length?'':'disabled'} data-day="${d}" title="${esc(fmtDate(d))}: ${list.length} ${list.length===1?'entry':'entries'}" aria-label="${esc(fmtDate(d))}, ${list.length} entries">${list.map(x=>`<i class="dot ${x.dir}${x.moved.length?' moved':''}" data-i="${x.i}"></i>`).join('')}</button>`;
    const s = stageAt(d);
    stg += `<span class="${s===null?'':stageCls(s)}" title="${s===null?'Before the baseline':'Stage '+s}">${s!==null&&s!==lastStage?s:''}</span>`;
    lastStage = s;
  });
  $('map').innerHTML = `<div class="months">${months}</div><div class="grid">${cols}</div><div class="stages">${stg}</div>
    <p class="cap">The whole log on one line: a column per day, oldest on the left, a dot per entry. Outlined dots moved a signal. The band underneath is the stage, numbered where it changed. Select a column to jump to that day.</p>`;
  $('map').scrollLeft = $('map').scrollWidth;              // on a narrow screen, start at the newest days
  $('map').addEventListener('click',(ev)=>{ const b=ev.target.closest('.col'); if(!b||b.disabled) return; const el=document.getElementById('d-'+b.dataset.day); if(el) el.scrollIntoView(); });

  // weeks
  const monday = (iso)=>{ const d=new Date(iso+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7)); return d.toISOString().slice(0,10); };
  const weeks = []; sorted.forEach(x=>{ const w=monday(x.e.date); if(!weeks.length||weeks[weeks.length-1].w!==w) weeks.push({w,list:[]}); weeks[weeks.length-1].list.push(x); });
  const weekLine = (w)=>{
    const rows = runs.filter(r=>monday(r.date)===w); if(!rows.length) return 'Before the first scored day';
    const before = runs.filter(r=>r.date<rows[0].date).pop();
    const path = [before?before.stage:rows[0].stage, ...rows.map(r=>r.stage)].filter((s,i,a)=>i===0||s!==a[i-1]);
    const end = rows[rows.length-1];
    return `Stage ${path.join(' to ')} &middot; ${end.reds} red and ${end.yellows} yellow at the last close of the week`;
  };
  const cd = (c)=>`<i class="cd ${esc(c)}"></i>`;
  const colorWord = {G:'green',Y:'yellow',R:'red',N:'not scored'};
  const item = (x, firstOfDay)=>{
    const e=x.e;
    const mv = x.moved.map(m=>`<span class="mv" title="${esc(m.signal)} moved from ${colorWord[m.from]||m.from} to ${colorWord[m.to]||m.to} that day">${esc(m.signal)} ${cd(m.from)}&rarr;${cd(m.to)}</span>`).join('');
    return `<li ${firstOfDay?`id="d-${esc(e.date)}"`:''} class="${x.dir}${x.moved.length?' moved':''}${e.type==='framework'?' minor':''}" data-i="${x.i}" data-dir="${x.dir}" data-kind="${esc(e.type)}" data-pillars="${x.pillars.join(' ')}" data-signals="${(e.signals||[]).map(esc).join(' ')}" data-moved="${x.moved.length?1:''}">
      <span class="d">${firstOfDay?esc(fmtDate(e.date)):''}</span>
      <div><span class="eh">${esc(x.h)}${mv}</span>
        <div class="et">${esc(e.t)}${e.url?` <a href="${esc(e.url)}">source</a>`:''}</div>
        ${e.tag?`<div class="small">${esc(e.tag)}</div>`:''}
        <div class="meta"><span class="kind ${esc(e.type)}">${esc(e.type)}</span>${e.tier?`<span class="mark">${esc(e.tier)}</span>`:''}<span><i class="key ${x.dir}"></i>${DIRS[x.dir]}</span>${(e.signals||[]).map(s=>`<button class="sig" data-sig="${esc(s)}" aria-pressed="false" title="Highlight every entry on ${esc(s)}">${esc(s)}</button>`).join('')}</div>
      </div></li>`;
  };
  $('log').innerHTML = weeks.map(g=>{
    const c={toward:0,against:0,neutral:0,unmarked:0}; g.list.forEach(x=>c[x.dir]++);
    const mix=['toward','against','neutral','unmarked'].filter(k=>c[k]).map(k=>`${c[k]} ${k==='unmarked'?'not marked':k}`).join(', ');
    let lastDate=null;
    return `<section class="week"><div class="wk" id="w-${g.w}"><b>Week of ${esc(monDay(g.w))}</b><span>${weekLine(g.w)}</span><span>${g.list.length} ${g.list.length===1?'entry':'entries'}: ${mix}</span></div>
      <ul class="log v2">${g.list.map(x=>{ const first=x.e.date!==lastDate; lastDate=x.e.date; return item(x,first); }).join('')}</ul></section>`;
  }).join('');

  // filters that fade instead of hiding
  const F = {dir:new Set(), kind:new Set(), pillar:new Set(), moved:new Set(), signal:new Set()};
  const kinds = [...new Set(events.map(e=>e.type))];
  const fc = (g,v,label)=>`<button class="fchip" data-g="${g}" data-v="${esc(v)}" aria-pressed="false">${esc(label)}</button>`;
  $('filters').innerHTML = `<span class="flabel">Highlight</span>`
    + ['toward','against','neutral'].filter(k=>cnt[k]).map(k=>fc('dir',k,DIRS[k])).join('')
    + `<i class="fsep"></i>` + fc('moved','1','Moved a signal')
    + `<i class="fsep"></i>` + kinds.map(k=>fc('kind',k,k[0].toUpperCase()+k.slice(1))).join('')
    + `<i class="fsep"></i>` + fw.pillars.map(p=>`<button class="fchip" data-g="pillar" data-v="${esc(p.id)}" aria-pressed="false" title="${esc(p.name)}">${esc(p.id)}</button>`).join('')
    + `<button class="fchip" id="f-clear" hidden>Clear</button><span class="fcount" id="f-count" aria-live="polite"></span>`;
  const lis = [...$('log').querySelectorAll('li')], dots = [...$('map').querySelectorAll('.dot')];
  const dotByI = {}; dots.forEach(d=>{ dotByI[d.dataset.i]=d; });
  const applyFilters = ()=>{
    const active = Object.values(F).some(s=>s.size);
    let n=0;
    lis.forEach(li=>{
      const d=li.dataset;
      const ok = (!F.dir.size||F.dir.has(d.dir)) && (!F.kind.size||F.kind.has(d.kind)) && (!F.moved.size||d.moved==='1')
        && (!F.pillar.size||d.pillars.split(' ').some(p=>F.pillar.has(p))) && (!F.signal.size||d.signals.split(' ').some(s=>F.signal.has(s)));
      li.classList.toggle('dim', active&&!ok); if(dotByI[d.i]) dotByI[d.i].classList.toggle('dim', active&&!ok);
      if(ok) n++;
    });
    $('f-clear').hidden = !active;
    $('f-count').textContent = active ? `${n} of ${lis.length} highlighted${F.signal.size?' · signal '+[...F.signal].join(', '):''}. The rest stay on the page, faded.` : '';
    document.querySelectorAll('#filters .fchip[data-g]').forEach(b=>b.setAttribute('aria-pressed', F[b.dataset.g].has(b.dataset.v)?'true':'false'));
    document.querySelectorAll('#log .sig').forEach(b=>b.setAttribute('aria-pressed', F.signal.has(b.dataset.sig)?'true':'false'));
  };
  $('filters').addEventListener('click',(ev)=>{
    const b=ev.target.closest('.fchip'); if(!b) return;
    if(b.id==='f-clear'){ Object.values(F).forEach(s=>s.clear()); }
    else { const s=F[b.dataset.g]; s.has(b.dataset.v)?s.delete(b.dataset.v):s.add(b.dataset.v); }
    applyFilters();
  });
  $('log').addEventListener('click',(ev)=>{ const b=ev.target.closest('.sig'); if(!b) return; const s=F.signal; const v=b.dataset.sig; if(s.has(v)) s.delete(v); else { s.clear(); s.add(v); } applyFilters(); });

  // ---------- CALENDAR ----------
  $('cal').innerHTML = (fw.calendar||[]).map(c=>`<li><span class="d">${esc(c.when)}</span><div>${esc(c.what)}</div></li>`).join('');

  // ---------- TRACKERS ----------
  const TR = [
    {key:'aibubble_watch', name:'aibubble.watch', url:'https://aibubble.watch/en-US/ai-bubble-monitor', fmt:v=>fmt(v,0), what:'Composite 0 to 100 from five sub-indicators including narrative heat'},
    {key:'aibubblemonitor', name:'aibubblemonitor.com', url:'https://aibubblemonitor.com/', fmt:v=>fmt(v,0), what:'Composite 0 to 100: valuation, momentum, concentration, systemic risk'},
    {key:'boomorbubble', name:'Exponential View', url:'https://boomorbubble.ai/', fmt:v=>(v==null?'—':v+'/5'), what:'Red gauges of five; two reds mean trouble, three imminent trouble'},
    {key:'polymarket_burst', name:'Polymarket', url:'https://polymarket.com/event/ai-bubble-burst-by', fmt:v=>fmt(v,(v!=null&&v<10)?1:0,'%'), what:'Price of "AI bubble burst in 2026?" resolving yes'}
  ];
  $('trackers').innerHTML = TR.map(t=>{
    const series = runs.map(r=>(r.trackers&&r.trackers[t.key]&&r.trackers[t.key].v!=null)?Number(r.trackers[t.key].v):null);
    const idxs = series.map((v,i)=>v===null?-1:i).filter(i=>i>=0);
    const head = `<span class="k"><a href="${esc(t.url)}">${esc(t.name)}</a></span>`;
    if(!idxs.length) return `<div class="tile">${head}<span class="v num">—</span><span class="l">${esc(t.what)}. No reading recorded yet.</span></div>`;
    const li=idxs[idxs.length-1], fi=idxs[0]; const cur=runs[li].trackers[t.key], first=runs[fi].trackers[t.key];
    const vals=idxs.map(i=>series[i]); const min=Math.min(...vals), max=Math.max(...vals), span=(max-min)||1;
    const W=240,H=36,P=3; const x=(i)=>P+(runs.length===1?W/2:i*(W-2*P)/(runs.length-1)); const y=(v)=>P+(H-2*P)*(1-(v-min)/span);
    let d='', firstPt=true; series.forEach((v,i)=>{ if(v===null) return; d+=(firstPt?'M':'L')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; firstPt=false; });
    const extra = (t.key==='polymarket_burst'&&cur.v2027!=null)?` By mid-2027: ${fmt(cur.v2027,1,'%')}.`:'';
    const asof = fmtDate(cur.date||runs[li].date);
    const baseTxt = (fi!==li&&first.v!=null)?` &middot; Sep 15 baseline ${t.fmt(first.v)}`:'';
    return `<div class="tile">${head}<span class="v num">${t.fmt(cur.v)}</span><span class="l">${cur.label?`<b>${esc(cur.label)}.</b> `:''}${esc(t.what)}.${extra}</span><svg class="tspark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t.name)} trend"><path d="${d.trim()}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg><span class="l">As of ${esc(asof)}${cur.carried?' &middot; <span class="mark">carried</span>':''}${baseTxt}</span></div>`;
  }).join('');

  // ---------- FRAMEWORK REFERENCE ----------
  let fb = `<h3>Stages and the dot-com template</h3><div class="tblwrap"><table class="stagetbl"><thead><tr><th>Stage</th><th>Rule</th><th>Dot-com analogue</th></tr></thead><tbody>${fw.stages.map(s=>`<tr><td><b>${s.n} &middot; ${esc(s.name)}</b></td><td>${esc(s.rule)}</td><td>${esc(s.dotcom||'')}</td></tr>`).join('')}</tbody></table></div>`;
  fb += `<h3>Macro amplifier</h3><p>${esc(fw.amplifier.rule)}</p>`;
  if(fw.circularity) fb += `<h3>Circularity</h3><p>${esc(fw.circularity.rule)}</p>`;
  if(fw.scoring) fb += `<h3>Scoring notes</h3><p>${esc(fw.scoring.rule)}</p>`;
  fb += `<h3>Source register</h3><div class="tblwrap"><table><thead><tr><th>Tier</th><th>What</th><th>May it change a color?</th><th>Examples</th></tr></thead><tbody>${fw.source_tiers.map(t=>`<tr><td class="id">${esc(t.tier)}</td><td>${esc(t.name)}</td><td>${esc(t.can)}</td><td class="note">${esc(t.examples)}</td></tr>`).join('')}</tbody></table></div>`;
  fb += `<h3>Changelog</h3><ul class="log">${(fw.changelog||[]).map(c=>`<li><span class="d">${esc(c.date)}</span><div>${esc(c.t)}</div></li>`).join('')}</ul>`;
  fb += `<p class="small" style="margin-top:14px">Full definitions: <a href="../docs/ai-bubble-signal-framework.md">framework document</a> &middot; <a href="../docs/routine-prompt.md">the routine's prompt</a>.</p>`;
  $('framework-body').innerHTML = fb;

  // a link such as #d-2026-12-10 arrives before the log exists, so honor it now
  const jump=()=>{ if(location.hash.length>1){ const el=document.getElementById(decodeURIComponent(location.hash.slice(1))); if(el) el.scrollIntoView({behavior:'instant',block:'start'}); } };
  jump(); setTimeout(jump,250);

  // ---------- BASELINE REFERENCE ----------
  try{ const r=await fetch('../assets/reference.html',{cache:'no-store'}); $('baseline-body').innerHTML = r.ok ? await r.text() : '<p class="small">Reference unavailable.</p>'; }catch(e){ $('baseline-body').innerHTML='<p class="small">Reference unavailable.</p>'; }
})();
