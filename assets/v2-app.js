// The dashboard, index.html (default layout). The earlier layout is classic.html with assets/app.js.
// Reads data/runs.json, events.json, framework.json and status.json, plus two optional side files:
//   data/extra/events-extra.json  a short headline and a direction mark per event
//   data/extra/reads.json         each day's read cut into four parts of short labelled points
// A row or an event that carries those fields itself wins; anything missing falls back to the plain entry.
(async function(){
  const $ = (id)=>document.getElementById(id);
  const set = (id,html)=>{ const el=$(id); if(el) el.innerHTML=html; };
  // Every data-derived value that reaches innerHTML goes through esc(), num()/fmt()/numf() or safeUrl()+esc().
  const esc = (s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only http(s) links and the repository's own briefs/ and docs/ pages may become an href; anything else renders no link.
  const safeUrl = (u)=> (typeof u==='string' && (/^https?:\/\//i.test(u) || /^(briefs|docs)\//.test(u))) ? u : '';
  const link = (u,label,lead=' ')=>{ const s=safeUrl(u); return s ? `${lead}<a href="${esc(s)}">${label}</a>` : ''; };
  const toNum = (v)=> (v===null||v===undefined||v==='') ? NaN : Number(v);
  const num = (v)=>{ const n=toNum(v); return Number.isFinite(n) ? String(n) : '—'; };
  const fmt = (v,d=1,suf='')=>{ const n=toNum(v); return Number.isFinite(n) ? n.toFixed(d)+suf : '—'; };
  const numf = (v,d=0)=>{ const n=toNum(v); return Number.isFinite(n) ? n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}) : '—'; };
  const str = (x)=> typeof x==='string' ? x : (x===null||x===undefined) ? '' : String(x);
  const obj = (x)=> (x&&typeof x==='object'&&!Array.isArray(x)) ? x : {};
  const list = (x)=> Array.isArray(x) ? x.filter(i=>i&&typeof i==='object') : [];
  const own = (o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const chip = (c)=> c==='R' ? `<span class="chip r">Red</span>` : c==='Y' ? `<span class="chip y">Yellow</span>` : c==='G' ? `<span class="chip g">Green</span>`
    : c==='N' ? `<span class="chip n">Not scored</span>` : `<span class="chip n">n/a</span>`;
  const fmtWith = (opts)=>(iso)=>{ const d=new Date(iso+'T12:00:00Z'); return isNaN(d) ? String(iso??'') : d.toLocaleDateString('en-US',{...opts,timeZone:'UTC'}); };
  const fmtDate = fmtWith({weekday:'short',month:'short',day:'numeric'});
  const fmtShort = fmtWith({month:'short',day:'numeric'});
  const fmtMonth = fmtWith({month:'short'});
  const getJSON = (u)=>fetch(u,{cache:'no-cache'}).then(r=>{ if(!r.ok) throw new Error(u+' '+r.status); return r.json(); });
  const optJSON = (u)=>getJSON(u).then(obj).catch(()=>({}));
  const stop = (html,live)=>{ set('now-body',html); set('live',live); };
  // The page's interactions are optional extras over the rendered HTML, so they are wired only where the element supports them.
  const on = (el,type,fn)=>{ if(el&&typeof el.addEventListener==='function') el.addEventListener(type,fn); };
  const qsa = (el,sel)=> (el&&typeof el.querySelectorAll==='function') ? Array.from(el.querySelectorAll(sel)) : [];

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
  const [evx, rdx] = await Promise.all([optJSON('data/extra/events-extra.json'), optJSON('data/extra/reads.json')]);
  let status=null; try{ status=await getJSON('data/status.json'); }catch(e){}

  const stages = list(fw.stages), pillars = list(fw.pillars);
  const stageName = (n)=>{ const s=stages.find(x=>toNum(x.n)===n); return s ? s.name : ('Stage '+num(n)); };
  const stageCls = (n)=> n>=4?'r':n>=1?'y':n>=0?'g':'';
  const sigOf = (row,id)=>{ const all=obj(row&&row.signals); const s=own(all,id)?all[id]:null; return (s&&typeof s==='object') ? s : null; };

  // ---------- THE DAY READER ----------
  let di = runs.length-1;
  // A side-file split is used only while it still matches the read it was cut from, so a later addendum to a read is never hidden.
  const fp = (s)=>{ s=str(s); let h=5381; for(let i=0;i<s.length;i++) h=((h*33)^s.charCodeAt(i))>>>0; return s.length+':'+h.toString(36); };
  // A split written into the row is used only while its points still give back the whole read, word for word,
  // so text added to a read later is never hidden behind an older split. scripts/validate.py applies the same test.
  const squash = (s)=>str(s).replace(/[ \t\r\n]+/g,' ').trim();
  const PART_KEYS = ['happened','changes','against','net'];
  const covers = (read, p)=>{
    const text = squash(read), used = [];
    for(const key of PART_KEYS){
      if(!Array.isArray(p[key])) return false;
      for(const x of p[key]){
        const t = squash(x&&typeof x==='object'?x.t:'');
        if(!t) return false;
        let from = 0, hit = -1;
        for(;;){
          const i = text.indexOf(t, from);
          if(i<0) break;
          if(used.every(([a,b])=> i+t.length<=a || i>=b)){ hit = i; break; }
          from = i+1;
        }
        if(hit<0) return false;
        used.push([hit, hit+t.length]);
      }
    }
    if(!used.length) return false;
    used.sort((a,b)=>a[0]-b[0]);
    let pos = 0;
    for(const [a,b] of used){ if(text.slice(pos,a).trim()) return false; pos = b; }
    return !text.slice(pos).trim();
  };
  const partsOf = (r)=>{
    const mine = r.read_parts;
    if(mine&&typeof mine==='object'&&!Array.isArray(mine)&&covers(r.read,mine)) return mine;
    const x = own(rdx,r.date) ? obj(rdx[r.date]) : null;
    return (x && (!x.src || x.src===fp(r.read))) ? x : null;
  };
  // split prose into sentences, without breaking after a title or an abbreviation such as "Mr." or "vs."
  const ABBR = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Gov|Sen|Rep|Inc|Corp|Co|Ltd|vs|No|St|Jr|Sr|approx|est|U\.S|e\.g|i\.e|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.$/;
  const sentences = (t)=>str(t).split(/(?<=[.!?])\s+(?=[A-Z"'(])/).filter(Boolean)
    .reduce((a,s)=>{ if(a.length && ABBR.test(a[a.length-1])) a[a.length-1]+=' '+s; else a.push(s); return a; },[]);
  // A part is either plain prose or a list of labelled points [{k,t}]. Both render as a list, so no part is a wall of text:
  // labelled points put the label in a left column that reads as an outline; plain prose is shown one sentence per line.
  const ptsOf = (v)=> Array.isArray(v) ? v.filter(x=>x&&typeof x==='object'&&x.t).map(x=>({k:str(x.k),t:str(x.t)}))
    : typeof v==='string' ? sentences(v).map(x=>({k:'',t:x})) : [];
  const part = (title, v, cls, empty)=>{
    const pts = ptsOf(v);
    if(!pts.length && !empty) return '';
    const labelled = pts.some(x=>x.k);
    return `<section class="part ${cls||''}"><h3 class="ph">${title}</h3>${
      pts.length ? `<ul class="pts${labelled?'':' plain'}">${pts.map(x=>`<li>${labelled?`<b>${esc(x.k)}</b>`:''}<span>${esc(x.t)}</span></li>`).join('')}</ul>`
                 : `<p class="none">${empty}</p>`}</section>`;
  };
  const signed = (v,d,suf)=> (v>=0?'+':'−')+Math.abs(v).toFixed(d)+suf;
  const TAPE = [
    {k:'spx',   l:'S&P 500',           f:v=>numf(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%')},
    {k:'ndx',   l:'Nasdaq 100',        f:v=>numf(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%')},
    {k:'sox',   l:'Chip index (SOX)',  f:v=>numf(v,0),      d:(v,p)=>signed((v/p-1)*100,1,'%'), dd:'sox_dd'},
    {k:'nvda',  l:'Nvidia',            f:v=>'$'+numf(v,2),  d:(v,p)=>signed((v/p-1)*100,1,'%'), dd:'nvda_dd'},
    {k:'tnx',   l:'10-year yield',     f:v=>fmt(v,2,'%'),   d:(v,p)=>signed((v-p)*100,0,' bp')},
    {k:'hy_oas',l:'High-yield spread', f:v=>fmt(v,0,' bp'), d:(v,p)=>signed(v-p,0,' bp')},
    {k:'vix',   l:'VIX',               f:v=>fmt(v,1),       d:(v,p)=>signed(v-p,1,'')},
    {k:'move',  l:'MOVE',              f:v=>fmt(v,0),       d:(v,p)=>signed(v-p,0,'')}
  ];
  const tapeHTML = (r, p)=>{
    const m=obj(r.market), pm=obj(p&&p.market);
    const cells = TAPE.map(t=>{
      const v=toNum(m[t.k]); if(!Number.isFinite(v)) return '';
      const pv=toNum(pm[t.k]), hasPrev=Number.isFinite(pv)&&pv!==0, dd=t.dd?toNum(m[t.dd]):NaN;
      let c = hasPrev ? t.d(v,pv)+' on the day' : '';
      if(Number.isFinite(dd)) c = (hasPrev ? t.d(v,pv)+' · ' : '') + fmt(dd,1,'%')+' from high';
      return `<div><div class="k">${esc(t.l)}</div><div class="v">${t.f(v)}</div><div class="c">${esc(c)||'&nbsp;'}</div></div>`;
    }).join('');
    return cells ? `<div class="tape" aria-label="Market numbers at this close">${cells}</div>` : '';
  };
  const dayHTML = (i)=>{
    const r=runs[i], p=i>0?runs[i-1]:null, isLatest=i===runs.length-1;
    const stage = toNum(r.stage);
    const ampClass = r.amplifier==='HIGH'?'r':r.amplifier==='MEDIUM'?'y':'g';
    const circClass = r.circularity==='BREAKING'?'r':r.circularity==='HIGH'?'y':r.circularity?'g':'';
    const sigs = obj(r.signals);
    const nAE = r.signals ? Object.keys(sigs).filter(k=>/^[A-E]\d/.test(k)).length : 25;
    const label = str(r.stage_label||stageName(stage)).replace(/\s*\(Stage \d\)/i,'').replace(/[.\s]+$/,''), shortLabel = label.length<=110;
    // long pillar notes read better as rows under the read than squeezed into the tiles
    const ampNote = str(r.amplifier_note), circNote = str(r.circularity_note);
    const ampLong = ampNote.length>90, circLong = circNote.length>90;
    const notes = (ampLong?part('Macro amplifier, in full',ampNote):'') + (circLong?part('Circularity, in full',circNote):'');
    const parts = partsOf(r);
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
      const s = sentences(r.read);
      readHtml = `${s.length?`<p class="headline">${esc(s[0])}</p>`:''}
        <div class="read">${part('The read',s.slice(1).join(' '))}${notes}</div>
        ${s.length>1?`<p class="parts-note">This day's read has not been cut into labelled points yet, so it is shown one sentence per line.</p>`:''}`;
    }
    const changed = list(r.changed), top = list(r.top);
    const changedHtml = changed.length
      ? `<ul class="changed">${changed.map(c=>`<li><b>${esc(c.signal)}</b> ${chip(c.from)} &rarr; ${chip(c.to)} &middot; ${esc(c.why)}</li>`).join('')}</ul>`
      : `<p class="small" style="margin-top:8px">No signal changed color in ${isLatest?'the latest':'this'} run.</p>`;
    // How each of the day's readings was obtained; shown once the rows carry a "basis".
    let coverage='';
    const sigList = Object.values(sigs).filter(s=>s&&typeof s==='object');
    if(sigList.some(s=>s.basis)){
      const n={opened:0,carried:0,snippet:0,none:0,other:0};
      sigList.forEach(s=>{ n[(s.c==='N'||s.basis==='none') ? 'none' : (s.basis==='opened'||s.basis==='carried'||s.basis==='snippet') ? s.basis : 'other']++; });
      const bits=[[n.opened,'read at source'],[n.carried,'carried'],[n.snippet,n.snippet===1?'unopened lead':'unopened leads'],[n.none,'not scored'],[n.other,'with no basis recorded']];
      coverage=`<p class="small" style="margin-top:8px">Coverage ${isLatest?'today':'that day'}: ${bits.filter(b=>b[0]>0).map(b=>b[0]+' '+b[1]).join(', ')}.</p>`;
    }
    return `
      <div class="dayhead">
        <div class="eyebrow">${isLatest?'Now':'Looking back'} &middot; ${esc(fmtDate(r.date))} &middot; day ${i+1} of ${runs.length}</div>
        <button class="btn" data-go="prev" ${i===0?'disabled':''}>&larr; Earlier day</button>
        <button class="btn" data-go="next" ${isLatest?'disabled':''}>Later day &rarr;</button>
        <button class="btn" data-go="latest" ${isLatest?'disabled':''}>Latest</button>
      </div>
      <p class="lead">Stage ${num(r.stage)} of 5: ${esc(shortLabel?label:stageName(stage))}.</p>
      ${shortLabel?'':`<p class="small" style="margin-top:-6px;max-width:80ch">${esc(label)}.</p>`}
      ${r.credit_stress?`<p class="small" style="margin-top:-6px"><span class="chip r">Credit stress</span> in the leveraged layer: a credit signal is red, but not broadly, freshly or verifiably enough for Stage 5.</p>`:''}
      <div class="now-grid">
        <div class="kpi"><div class="k">Stage</div><div class="v ${stageCls(stage)}">${num(r.stage)}</div><div class="s">${esc(stageName(stage))}</div></div>
        <div class="kpi"><div class="k">Signals, A to E</div><div class="v"><span class="r">${num(r.reds)}</span> <span style="color:var(--muted);font-size:18px">red</span> <span class="y">${num(r.yellows)}</span> <span style="color:var(--muted);font-size:18px">yellow</span></div><div class="s">${num(r.greens)} green of ${nAE}</div></div>
        <div class="kpi"><div class="k">Macro amplifier</div><div class="v ${ampClass}" style="font-size:24px;padding-top:6px">${esc(r.amplifier||'—')}</div><div class="s">${esc(ampLong||!ampNote?'Pillar F: rates, bond volatility, term premium, inflation, Fed path':ampNote)}</div></div>
        <div class="kpi"><div class="k">Circularity</div><div class="v ${circClass}" style="font-size:24px;padding-top:6px">${esc(r.circularity||'—')}</div><div class="s">${esc(circLong||!circNote?'Pillar G: insider funding share, loop cash gap, filing fingerprints, growth outside the loop':circNote)}</div></div>
        <div class="kpi"><div class="k">As of</div><div class="v" style="font-size:22px;padding-top:8px">${esc(fmtDate(r.date))}</div><div class="s">${r.as_of==='close'?'US close':esc(r.as_of||'')}${link(r.run_url,'run',' &middot; ')}${link(r.brief,'brief',' &middot; ')}</div></div>
      </div>
      ${coverage}
      ${readHtml}
      ${tapeHTML(r,p)}
      <div class="eyebrow" style="margin-top:16px">Changed since the previous run</div>
      ${changedHtml}
      ${top.length?`<div class="eyebrow" style="margin-top:14px">Top developments</div><ul class="changed">${top.map(t=>`<li><span class="mark ${t.kind==='HARD'?'hot':''}" style="margin-left:0;margin-right:6px">${esc(t.kind)}</span>${esc(t.t)}${link(t.url,'source')}</li>`).join('')}</ul>`:''}
      ${events.some(e=>e.date===r.date)?`<p class="small" style="margin-top:12px"><a href="#d-${esc(r.date)}">This day's entries in the event log</a></p>`:''}
    `;
  };
  const showDay = ()=>{
    try{ set('now-body', dayHTML(di)); }
    catch(e){ set('now-body', `<div class="err">Could not render that day: ${esc(e&&e.message||e)}</div>`); }
  };

  // ---------- EVENT LOG ----------
  // Shown in full. The overnight strip and the log are rebuilt by the two-minute timer, so they live in functions, and both write
  // to the page only when their content changed, so a timer tick does not disturb a reader's selection, focus or scroll position.
  const DIRS = {toward:'Toward deflation', against:'Against it', neutral:'Neutral', unmarked:'Not marked yet'};
  const DIR_KEYS = ['toward','against','neutral','unmarked'];
  const COLOR_WORD = {G:'green', Y:'yellow', R:'red', N:'not scored'};
  const colorWord = (c)=> own(COLOR_WORD,c) ? COLOR_WORD[c] : str(c);
  const cd = (c)=>`<i class="cd ${own(COLOR_WORD,c)?c:''}"></i>`;
  const MARK = '<span class="mark">';
  const dateOf = (e)=>str(e.date);
  const keyOf = (e)=>dateOf(e)+'|'+str(e.t).slice(0,64);
  const autoHead = (t)=>{                                   // fallback when an entry carries no headline
    const s=str(t); const cut=s.search(/[:;.(]\s|\s--\s/); const clause=cut>20&&cut<90;
    const h = clause ? s.slice(0,cut) : s.split(/\s+/).slice(0,10).join(' ');
    return h.replace(/[.,;:\s]+$/,'') + (h.length<s.length&&!clause?'…':'');
  };
  const monday = (iso)=>{ const d=new Date(iso+'T12:00:00Z'); if(isNaN(d)) return str(iso); d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7)); return d.toISOString().slice(0,10); };
  const chg = new Map();                                    // date -> signal -> the color change scored that day
  runs.forEach(r=>list(r.changed).forEach(c=>{ if(!chg.has(r.date)) chg.set(r.date,new Map()); chg.get(r.date).set(str(c.signal),c); }));
  const stageAt = (d)=>{ let s=null; for(const r of runs){ if(r.date<=d) s=r.stage; else break; } return s; };
  const weekLine = (w)=>{
    const rows = runs.filter(r=>monday(r.date)===w); if(!rows.length) return 'No scored day this week';
    const before = runs.filter(r=>r.date<rows[0].date).pop();
    const path = [before?before.stage:rows[0].stage, ...rows.map(r=>r.stage)].filter((s,i,a)=>i===0||s!==a[i-1]);
    const end = rows[rows.length-1];
    return `Stage ${path.map(num).join(' to ')} &middot; ${num(end.reds)} red and ${num(end.yellows)} yellow at the last close of the week`;
  };
  const F = {dir:new Set(), kind:new Set(), pillar:new Set(), moved:new Set(), signal:new Set()};
  const fchip = (g,v,label,title)=>`<button class="fchip" data-g="${g}" data-v="${esc(v)}" aria-pressed="false"${title?` title="${esc(title)}"`:''}>${esc(label)}</button>`;
  const buildLog = ()=>{
    const E = events.map((e,i)=>{
      const k=keyOf(e), x=own(evx,k)?obj(evx[k]):{};
      const d0=str(e.dir||x.dir), dir=(own(DIRS,d0)&&d0!=='unmarked')?d0:'unmarked';
      const sigs=Array.isArray(e.signals)?e.signals.map(str).filter(Boolean):[];
      const day=chg.get(dateOf(e));
      return {e, i, date:dateOf(e), h:str(e.h||x.h)||autoHead(e.t), dir, sigs, moved:day?sigs.map(s=>day.get(s)).filter(Boolean):[], pillars:[...new Set(sigs.map(s=>s.slice(0,1)))]};
    });
    // newest date first; within a date the entry added last comes first
    const sorted = E.slice().sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:b.i-a.i);
    const cnt = {toward:0,against:0,neutral:0,unmarked:0}; E.forEach(x=>cnt[x.dir]++);
    const shown = DIR_KEYS.filter(k=>cnt[k]);
    const nMoved = E.filter(x=>x.moved.length).length;
    const tally = E.length ? `<div class="bar" role="img" aria-label="Balance of the evidence in the log">${shown.map(k=>`<i class="${k}" style="width:${(cnt[k]/E.length*100).toFixed(2)}%"></i>`).join('')}</div>
      <div class="legend">${shown.map(k=>`<span><i class="key ${k}"></i>${DIRS[k]} <b>${cnt[k]}</b></span>`).join('')}<span>${E.length} entries, ${nMoved} of which moved a signal</span></div>` : '';

    // map: one column per day, a dot per entry, the stage underneath
    const days = [...new Set([...runs.map(r=>r.date), ...E.map(x=>x.date)])].sort();
    const byDay = new Map(); E.forEach(x=>{ if(!byDay.has(x.date)) byDay.set(x.date,[]); byDay.get(x.date).push(x); });
    let months='', cols='', stg='', lastStage;
    days.forEach((d,j)=>{
      const newMonth = j===0 || d.slice(0,7)!==days[j-1].slice(0,7);
      months += `<span>${newMonth?esc(fmtMonth(d)):''}</span>`;
      const l = byDay.get(d)||[];
      cols += `<button class="col" ${l.length?'':'disabled'} data-day="${esc(d)}" title="${esc(fmtDate(d))}: ${l.length} ${l.length===1?'entry':'entries'}" aria-label="${esc(fmtDate(d))}, ${l.length} ${l.length===1?'entry':'entries'}">${l.map(x=>`<i class="dot ${x.dir}${x.moved.length?' moved':''}" data-i="${x.i}"></i>`).join('')}</button>`;
      const s = stageAt(d), sn = toNum(s);
      stg += `<span class="${s===null?'':stageCls(sn)}" title="${s===null?'Before the baseline':'Stage '+num(s)}">${s!==null&&s!==lastStage?num(s):''}</span>`;
      lastStage = s;
    });
    const map = E.length ? `<div class="months">${months}</div><div class="grid">${cols}</div><div class="stages">${stg}</div>
      <p class="cap">The whole log on one line: a column per day, oldest on the left, a dot per entry. Outlined dots moved a signal. The band underneath is the stage, numbered where it changed. Select a column to jump to that day.</p>` : '';

    // the list, grouped by week
    const item = (x, firstOfDay)=>{
      const e=x.e;
      const mv = x.moved.map(m=>`<span class="mv" title="${esc(m.signal)} moved from ${esc(colorWord(m.from))} to ${esc(colorWord(m.to))} that day">${esc(m.signal)} ${cd(m.from)}&rarr;${cd(m.to)}</span>`).join('');
      return `<li ${firstOfDay?`id="d-${esc(x.date)}" `:''}class="${x.dir}${x.moved.length?' moved':''}${e.type==='framework'?' minor':''}" data-i="${x.i}" data-dir="${x.dir}" data-kind="${esc(e.type)}" data-pillars="${esc(x.pillars.join(' '))}" data-signals="${esc(x.sigs.join(' '))}" data-moved="${x.moved.length?1:''}">
      <span class="d">${firstOfDay?esc(fmtDate(x.date)):''}</span>
      <div><span class="eh">${esc(x.h)}${mv}</span>
        <div class="et">${esc(e.t)}${link(e.url,'source')}</div>
        ${e.tag?`<div class="small">${esc(e.tag)}</div>`:''}
        <div class="meta"><span class="kind ${esc(e.type)}">${esc(e.type)}</span>${e.tier?`${MARK}${esc(e.tier)}</span>`:''}${e.basis==='snippet'?`${MARK}lead, not opened</span>`:''}<span><i class="key ${x.dir}"></i>${DIRS[x.dir]}</span>${x.sigs.map(s=>`<button class="sig" data-sig="${esc(s)}" aria-pressed="false" title="Highlight every entry on ${esc(s)}">${esc(s)}</button>`).join('')}</div>
      </div></li>`;
    };
    const weeks = []; sorted.forEach(x=>{ const w=monday(x.date); if(!weeks.length||weeks[weeks.length-1].w!==w) weeks.push({w,list:[]}); weeks[weeks.length-1].list.push(x); });
    const log = weeks.map(g=>{
      const c={toward:0,against:0,neutral:0,unmarked:0}; g.list.forEach(x=>c[x.dir]++);
      const mix=DIR_KEYS.filter(k=>c[k]).map(k=>`${c[k]} ${k==='unmarked'?'not marked':k}`).join(', ');
      let lastDate=null;
      return `<section class="week"><div class="wk"><b>Week of ${esc(fmtShort(g.w))}</b><span>${weekLine(g.w)}</span><span>${g.list.length} ${g.list.length===1?'entry':'entries'}: ${mix}</span></div>
      <ul class="log v2">${g.list.map(x=>{ const first=x.date!==lastDate; lastDate=x.date; return item(x,first); }).join('')}</ul></section>`;
    }).join('');

    const kinds = [...new Set(E.map(x=>str(x.e.type)).filter(Boolean))];
    const filters = E.length ? `<span class="flabel">Highlight</span>`
      + ['toward','against','neutral'].filter(k=>cnt[k]).map(k=>fchip('dir',k,DIRS[k])).join('')
      + `<i class="fsep"></i>` + fchip('moved','1','Moved a signal')
      + `<i class="fsep"></i>` + kinds.map(k=>fchip('kind',k,k.slice(0,1).toUpperCase()+k.slice(1))).join('')
      + `<i class="fsep"></i>` + pillars.map(p=>fchip('pillar',str(p.id),str(p.id),str(p.name))).join('')
      + `<button class="fchip" id="f-clear" hidden>Clear</button><span class="fcount" id="f-count" aria-live="polite"></span>` : '';
    return {tally, map, filters, log, n:E.length};
  };
  // filters fade what does not match and leave it on the page; they also fade the dots in the map
  const applyFilters = ()=>{
    const lis = qsa($('log'),'li'); if(!lis.length) return;
    const dotByI = {}; qsa($('map'),'.dot').forEach(d=>{ dotByI[d.dataset.i]=d; });
    const active = Object.values(F).some(s=>s.size);
    let n=0;
    lis.forEach(li=>{
      const d=li.dataset;
      const ok = (!F.dir.size||F.dir.has(d.dir)) && (!F.kind.size||F.kind.has(d.kind)) && (!F.moved.size||d.moved==='1')
        && (!F.pillar.size||d.pillars.split(' ').some(p=>F.pillar.has(p))) && (!F.signal.size||d.signals.split(' ').some(s=>F.signal.has(s)));
      li.classList.toggle('dim', active&&!ok); if(dotByI[d.i]) dotByI[d.i].classList.toggle('dim', active&&!ok);
      if(ok) n++;
    });
    const clear=$('f-clear'), count=$('f-count');
    if(clear) clear.hidden = !active;
    if(count) count.textContent = active ? `${n} of ${lis.length} highlighted${F.signal.size?' · signal '+[...F.signal].join(', '):''}. The rest stay on the page, faded.` : '';
    qsa($('filters'),'.fchip[data-g]').forEach(b=>b.setAttribute('aria-pressed', (own(F,b.dataset.g)&&F[b.dataset.g].has(b.dataset.v))?'true':'false'));
    qsa($('log'),'.sig').forEach(b=>b.setAttribute('aria-pressed', F.signal.has(b.dataset.sig)?'true':'false'));
  };
  let stripKey=null, logKey=null;
  const showStrip = (s)=>{ const el=$('strip'); if(!el) return; const key=s?s.cls+'|'+s.html:''; if(key===stripKey) return; stripKey=key;
    if(s){ el.className='strip '+s.cls; el.innerHTML=s.html; el.hidden=false; } else { el.hidden=true; el.innerHTML=''; } };
  const showLog = (l)=>{
    const key = l.tally+l.map+l.filters+l.log; if(key===logKey) return; logKey=key;
    set('tally',l.tally); set('map',l.map); set('filters',l.filters); set('log',l.log); set('toc-ev','('+l.n+')');
    const m=$('map'); if(m && m.scrollWidth) m.scrollLeft = m.scrollWidth;      // on a narrow screen, start at the newest days
    applyFilters();
  };

  // Build every block first and write to the page only once all of them succeeded, so a bad row cannot leave it half-rendered.
  let H;
  try{
    // SPARKLINES
    const spark = (key, label, fmtFn)=>{
      const pts = runs.map(r=>{ const v=toNum(obj(r.market)[key]); return Number.isFinite(v)?v:null; });
      const vals = pts.filter(v=>v!==null);
      if(!vals.length) return '';
      const W=240,HH=48,P=4; const min=Math.min(...vals), max=Math.max(...vals); const span=(max-min)||1;
      const x=(i)=>P+(runs.length===1?W/2:(i*(W-2*P)/(runs.length-1)));
      const y=(v)=>P+(HH-2*P)*(1-(v-min)/span);
      let d='', first=true, circles='';
      pts.forEach((v,i)=>{ if(v===null) return; d+=(first?'M':'L')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; first=false; });
      const li=pts.length-1; const lastV=pts[li];
      if(lastV!==null) circles=`<circle cx="${x(li).toFixed(1)}" cy="${y(lastV).toFixed(1)}" r="3.5" fill="var(--accent)"/>`;
      return `<div class="spark"><div class="k">${esc(label)}</div><svg viewBox="0 0 ${W} ${HH}" preserveAspectRatio="none" role="img" aria-label="${esc(label)} trend"><path d="${d.trim()}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${circles}</svg><div class="last">${fmtFn(lastV)} <span style="color:var(--muted)">&middot; range ${fmtFn(min)} to ${fmtFn(max)}</span></div></div>`;
    };
    const sparks = [
      spark('sox_dd','SOX drawdown from high',v=>fmt(v,1,'%')),
      spark('nvda_dd','Nvidia drawdown from high',v=>fmt(v,1,'%')),
      spark('tnx','10-year yield',v=>fmt(v,2,'%')),
      spark('hy_oas','High-yield OAS',v=>fmt(v,0,' bp')),
    ].join('');

    // TREND TABLE, newest first. A date opens that day in the reader above.
    // A marker row sits between the last run before a rule change and the first run on or after it.
    const COLS = ['Date','Stage','Red','Yellow','Amplifier','Circularity','SOX dd','NVDA dd','10y','HY OAS','VIX','MOVE','Changed / driver'];
    const rules = list(fw.rule_changes).filter(x=>typeof x.date==='string').map((x,i)=>({date:x.date,t:x.t,i})).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:b.i-a.i);
    const ruleRow = (x)=>`<tr class="rulechange"><td colspan="${COLS.length}">Rules changed ${esc(fmtDate(x.date))}${x.t?': '+esc(x.t):''}</td></tr>`;
    let trendRows='', k=0;
    for(let i=runs.length-1;i>=0;i--){
      const r=runs[i];
      while(k<rules.length && rules[k].date>r.date) trendRows += ruleRow(rules[k++]);
      const m=obj(r.market), ch=list(r.changed);
      const lead = (Array.isArray(r.top)&&r.top[0]&&typeof r.top[0].t==='string') ? r.top[0].t : '';
      const note = ch.length ? ch.map(c=>`${esc(c.signal)} ${esc(c.from)}&rarr;${esc(c.to)}`).join(', ') : esc(lead.slice(0,90))+(lead.length>90?'&hellip;':'');
      trendRows += `<tr><td><a class="day" href="#now" data-day="${i}">${esc(fmtDate(r.date))}</a></td><td>${num(r.stage)}</td><td style="color:var(--r)">${num(r.reds)}</td><td style="color:var(--y)">${num(r.yellows)}</td><td class="amp">${esc(r.amplifier||'—')}</td><td class="amp">${esc(r.circularity||'—')}</td><td>${fmt(m.sox_dd,1,'%')}</td><td>${fmt(m.nvda_dd,1,'%')}</td><td>${fmt(m.tnx,2,'%')}</td><td>${fmt(m.hy_oas,0)}</td><td>${fmt(m.vix,1)}</td><td>${fmt(m.move,0)}</td><td class="note">${note}</td></tr>`;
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
      const W=240,HH=36,P=3; const x=(i)=>P+(runs.length===1?W/2:i*(W-2*P)/(runs.length-1)); const y=(v)=>P+(HH-2*P)*(1-(v-min)/span);
      let d='', firstPt=true; series.forEach((v,i)=>{ if(v===null) return; d+=(firstPt?'M':'L')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; firstPt=false; });
      const extra = (t.key==='polymarket_burst'&&cur.v2027!=null)?` By mid-2027: ${fmt(cur.v2027,1,'%')}.`:'';
      const asof = fmtDate(cur.date||runs[li].date);
      const baseNote = fi!==li ? ` &middot; Sep 15 baseline ${t.fmt(series[fi])}` : '';
      return `<div class="tile">${head}<span class="v num">${t.fmt(series[li])}</span><span class="l">${cur.label?`<b>${esc(cur.label)}.</b> `:''}${esc(t.what)}.${extra}</span><svg class="tspark" viewBox="0 0 ${W} ${HH}" preserveAspectRatio="none" role="img" aria-label="${esc(t.name)} trend"><path d="${d.trim()}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg><span class="l">As of ${esc(asof)}${cur.carried?' &middot; <span class="mark">carried</span>':''}${baseNote}</span></div>`;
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
    H = {now: dayHTML(di), sparks, trend, score, cal, trackers, framework: fb, log: buildLog(),
         live: AIBW.headerHTML(latest, runs.length, t0, holidays), strip: AIBW.stripHTML(latest, status, events, t0, holidays)};
  }catch(e){
    stop(`<div class="err">Could not render the dashboard: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return;
  }
  set('live',H.live); showStrip(H.strip);
  set('now-body',H.now); set('sparks',H.sparks); set('trend',H.trend); set('score',H.score);
  showLog(H.log);
  set('cal',H.cal); set('trackers',H.trackers); set('framework-body',H.framework);

  // Interactions: step through the days, open a day from the trend table, jump from the map, fade with the filters.
  const closest = (ev,sel)=> (ev&&ev.target&&typeof ev.target.closest==='function') ? ev.target.closest(sel) : null;
  on($('now-body'),'click',(ev)=>{ const b=closest(ev,'[data-go]'); if(!b||b.disabled) return;
    const go=b.dataset.go; di = go==='prev' ? Math.max(0,di-1) : go==='next' ? Math.min(runs.length-1,di+1) : runs.length-1; showDay(); });
  on($('trend'),'click',(ev)=>{ const a=closest(ev,'a.day'); if(!a) return; const i=Number(a.dataset.day); if(Number.isInteger(i)&&i>=0&&i<runs.length){ di=i; showDay(); } });
  on($('map'),'click',(ev)=>{ const b=closest(ev,'.col'); if(!b||b.disabled) return; const el=document.getElementById('d-'+b.dataset.day); if(el&&el.scrollIntoView) el.scrollIntoView(); });
  on($('filters'),'click',(ev)=>{ const b=closest(ev,'.fchip'); if(!b) return;
    if(b.id==='f-clear') Object.values(F).forEach(s=>s.clear());
    else if(own(F,b.dataset.g)){ const s=F[b.dataset.g]; if(s.has(b.dataset.v)) s.delete(b.dataset.v); else s.add(b.dataset.v); }
    applyFilters(); });
  on($('log'),'click',(ev)=>{ const b=closest(ev,'.sig'); if(!b) return; const s=F.signal, v=b.dataset.sig; if(s.has(v)) s.delete(v); else { s.clear(); s.add(v); } applyFilters(); });

  // a link such as #d-2026-12-10 arrives before the log exists, so honor it now
  const jump = ()=>{ let id=''; try{ id=decodeURIComponent(String((typeof location!=='undefined'&&location.hash)||'').slice(1)); }catch(e){}
    const el = id ? document.getElementById(id) : null; if(el&&el.scrollIntoView) el.scrollIntoView({behavior:'instant',block:'start'}); };
  jump(); setTimeout(jump,250);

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
