// The Retro page, retro.html (default layout). The earlier layout is classic-retro.html with assets/retro.js.
// Same data files as the dashboard; everything here is computed in the page.
(async function(){
  const $ = (id)=>document.getElementById(id);
  const set = (id,html)=>{ const el=$(id); if(el) el.innerHTML=html; };
  // Every data-derived value that reaches innerHTML goes through esc(), num() or safeUrl()+esc(), as in v2-app.js.
  const esc = (s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only http(s) links and the repository's own briefs/ and docs/ pages may become an href; anything else renders no link.
  const safeUrl = (u)=> (typeof u==='string' && (/^https?:\/\//i.test(u) || /^(briefs|docs)\//.test(u))) ? u : '';
  const link = (u,label)=>{ const s=safeUrl(u); return s ? ` <a href="${esc(s)}">${label}</a>` : ''; };
  const toNum = (v)=> (v===null||v===undefined||v==='') ? NaN : Number(v);
  const num = (v)=>{ const n=toNum(v); return Number.isFinite(n) ? String(n) : '—'; };
  const str = (x)=> typeof x==='string' ? x : (x===null||x===undefined) ? '' : String(x);
  const obj = (x)=> (x&&typeof x==='object'&&!Array.isArray(x)) ? x : {};
  const list = (x)=> Array.isArray(x) ? x.filter(i=>i&&typeof i==='object') : [];
  const own = (o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const fmtWith = (opts)=>(iso)=>{ const d=new Date(iso+'T12:00:00Z'); return isNaN(d) ? String(iso??'') : d.toLocaleDateString('en-US',{...opts,timeZone:'UTC'}); };
  const fmtDate = fmtWith({weekday:'short',month:'short',day:'numeric'});
  const fmtShort = fmtWith({month:'short',day:'numeric'});
  const monthName = (ym)=>{ const d=new Date(ym+'-15T12:00:00Z'); return isNaN(d) ? String(ym??'') : d.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'}); };
  const stop = (html,live)=>{ set('retro',html); set('live',live); };
  const on = (el,type,fn)=>{ if(el&&typeof el.addEventListener==='function') el.addEventListener(type,fn); };
  const qsa = (sel)=> (typeof document.querySelectorAll==='function') ? Array.from(document.querySelectorAll(sel)) : [];

  let runs, concerns, fw;
  try{
    [runs, concerns, fw] = await Promise.all(['data/runs.json','data/concerns.json','data/framework.json'].map(u=>fetch(u,{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(u+' '+r.status);return r.json();})));
  }catch(e){ stop(`<div class="err">Could not load data: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return; }
  runs = Array.isArray(runs) ? runs.filter(r=>r&&typeof r==='object'&&typeof r.date==='string') : [];
  if(!runs.length){ stop('<p>No scored days yet.</p>', 'No scored days yet'); return; }
  concerns = list(concerns); fw = obj(fw);

  // Build the whole page first and write it once, so a bad record cannot leave it half-rendered.
  let live, html;
  try{
    runs.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
    const latest = runs[runs.length-1];
    const pillars = list(fw.pillars);
    live = `${AIBW.throughHTML(latest)} &middot; ${concerns.length} concerns logged`;

    const ST = ['materialized','partly','did_not','expired','open'];
    const STN = {materialized:'Materialized', partly:'Partly', did_not:'Did not', expired:'Expired', open:'Open'};
    const CHIPS = {materialized:'<span class="chip r">Materialized</span>',partly:'<span class="chip y">Partly</span>',did_not:'<span class="chip g">Did not</span>',expired:'<span class="chip n">Expired</span>',open:'<span class="chip n">Open</span>'};
    const stChip = (s)=> own(CHIPS,s) ? CHIPS[s] : esc(s);
    const stName = (s)=> own(STN,s) ? STN[s] : str(s);
    const stClass = (s)=> own(STN,s) ? s : '';
    const colorChip = (c)=> c==='R' ? `<span class="chip r">Red</span>` : c==='Y' ? `<span class="chip y">Yellow</span>` : c==='G' ? `<span class="chip g">Green</span>`
      : c==='N' ? `<span class="chip n">Not scored</span>` : `<span class="chip n">n/a</span>`;
    const today = new Date(latest.date+'T12:00:00Z'); const ago = (d)=>Math.round((today-new Date(d+'T12:00:00Z'))/86400000);
    const opened = (c)=>str(c.opened);
    const sigsOf = (c)=> Array.isArray(c.signals) ? c.signals.map(str).filter(Boolean) : [];
    const pillarsOf = (c)=>[...new Set(sigsOf(c).map(s=>s.slice(0,1)))];
    const isBack = (c)=>c.backfilled===true;
    const sigName = new Map(); pillars.forEach(p=>list(p.signals).forEach(s=>sigName.set(str(s.id),str(s.name))));
    const tally = (arr)=>{ const k={materialized:0,partly:0,did_not:0,expired:0,open:0,other:0}; arr.forEach(c=>{ k[own(STN,c.status)?c.status:'other']++; }); return k; };

    // one concern: what we worried on the left, what happened (or how it settles) on the right
    const item = (c, withId)=>`<li ${withId?`id="c-${esc(c.id)}" `:''}data-status="${esc(c.status)}" data-pillars="${esc(pillarsOf(c).join(' '))}" data-back="${isBack(c)?1:''}">
      <span class="d">${esc(opened(c))}</span>
      <div><span class="lbl">We worried</span>${stChip(c.status)}${isBack(c)?'<span class="mark">Backfilled</span>':''} ${esc(c.concern)}${sigsOf(c).length?` <span class="mark">${sigsOf(c).map(x=>esc(x)).join(', ')}</span>`:''}</div>
      ${c.outcome
        ? `<div class="out"><span class="lbl">What happened${c.resolved?' &middot; '+esc(fmtDate(c.resolved)):''}</span>${esc(c.outcome)}${link(c.url,'source')}</div>`
        : `<div class="out pending"><span class="lbl">How it settles${c.deadline?' &middot; by '+esc(fmtDate(c.deadline)):''}</span>${esc(c.resolve_if||'No test recorded.')}</div>`}
    </li>`;

    // The hit rate counts only concerns logged before their outcome was known; backfilled ones are listed but kept out of it.
    const counts = tally(concerns);
    const back = concerns.filter(isBack);
    const fore = concerns.filter(c=>!isBack(c));
    const settled = fore.filter(c=>c.status!=='open');
    const full = settled.filter(c=>c.status==='materialized').length, part = full+settled.filter(c=>c.status==='partly').length;
    const pct = (n)=>Math.round(n/settled.length*100);
    const rate = settled.length
      ? `Of the ${settled.length} settled ${settled.length===1?'concern that was':'concerns that were'} logged before their outcome was known, ${pct(part)}% came true at least in part and ${pct(full)}% in full.`
      : 'No concern logged before its outcome was known has settled yet.';
    const hindsight = back.length
      ? ` Another ${back.length} ${back.length===1?'was':'were'} written with hindsight on Nov 4, 2026; ${back.length===1?'it is':'they are'} listed but not counted in that rate.`
      : '';
    const idn=(c)=>{ const m=/(\d+)\s*$/.exec(String((c&&c.id)??'')); return m?Number(m[1]):0; };   // c9 before c10: compare the number, not the text
    const byOpened = concerns.slice().sort((a,b)=>opened(a)<opened(b)?-1:(opened(a)>opened(b)?1:(idn(a)-idn(b))));

    // the record: one square per concern, in the order they were opened
    const record = byOpened.map(c=>{ const t=str(c.concern);
      return `<a class="sq ${stClass(c.status)}${isBack(c)?' back':''}" href="#c-${esc(c.id)}" data-status="${esc(c.status)}" data-pillars="${esc(pillarsOf(c).join(' '))}" data-back="${isBack(c)?1:''}" title="${esc(opened(c))} · ${esc(stName(c.status))}${isBack(c)?' · backfilled':''} · ${esc(t.slice(0,140))}${t.length>140?'…':''}" aria-label="${esc(opened(c))}, ${esc(stName(c.status))}"></a>`; }).join('');

    // hit rate by pillar, on the concerns logged in advance (a concern that names signals in two pillars counts in both)
    const hitRows = pillars.map(p=>{
      const l=fore.filter(c=>pillarsOf(c).includes(str(p.id))), k=tally(l);
      const done=k.materialized+k.partly+k.did_not+k.expired+k.other, hit=k.materialized+k.partly;
      const bar=ST.filter(s=>k[s]).map(s=>`<i class="${s}" style="width:${(k[s]/l.length*100).toFixed(2)}%" title="${STN[s]}: ${k[s]}"></i>`).join('');
      return `<tr><td class="id">${esc(p.id)}</td><td>${esc(p.name)}</td><td><div class="hbar">${bar}</div></td><td class="rate">${done?`<b>${hit} of ${done}</b> &middot; ${Math.round(hit/done*100)}%`:'none settled'}</td><td class="rate">${k.open} open</td></tr>`;
    }).join('');

    // blind spots: a signal got worse while no open concern, logged in advance, named it
    const rank = {G:0,N:0,Y:1,R:2}; const rk = (c)=> own(rank,c) ? rank[c] : 0;
    const blind=[]; let worse=0;
    runs.forEach(r=>list(r.changed).forEach(c=>{
      if(rk(c.to)<=rk(c.from)) return; worse++;
      const flagged = fore.some(k=>sigsOf(k).includes(str(c.signal)) && opened(k)<r.date && (!k.resolved||str(k.resolved)>=r.date));
      if(!flagged) blind.push({date:r.date, signal:c.signal, from:c.from, to:c.to, why:c.why});
    }));
    blind.sort((a,b)=>a.date<b.date?1:-1);
    const blindHtml = blind.map(b=>`<li><span class="d">${esc(b.date)}</span><div><b>${esc(b.signal)}</b> ${esc(sigName.get(str(b.signal))||'')} ${colorChip(b.from)} &rarr; ${colorChip(b.to)}<div class="small">${esc(b.why||'')}</div></div></li>`).join('');

    // still open, by deadline
    const openL = concerns.filter(c=>c.status==='open').sort((a,b)=>(str(a.deadline)||'9')<(str(b.deadline)||'9')?-1:1);
    const due = new Map(); openL.forEach(c=>{ const d=str(c.deadline); if(!due.has(d)) due.set(d,[]); due.get(d).push(c); });
    const dueHtml = [...due.keys()].sort((a,b)=>(a||'9')<(b||'9')?-1:1).map(d=>{ const l=due.get(d);
      return `<a href="#c-${esc(l[0].id)}" title="${l.length} due ${d?esc(fmtDate(d)):'with no date'}"><span class="dots">${l.map(()=>'<i></i>').join('')}</span>${d?esc(fmtShort(d)):'No date'}</a>`; }).join('');

    // lately
    let lo=23,hi=37; let month=concerns.filter(c=>{const a=ago(opened(c));return a>=lo&&a<=hi;});
    if(month.length<3){lo=16;hi=45;month=concerns.filter(c=>{const a=ago(opened(c));return a>=lo&&a<=hi;});}
    const recent = concerns.filter(c=>c.status!=='open'&&c.resolved&&ago(c.resolved)<=14).sort((a,b)=>str(a.resolved)<str(b.resolved)?1:-1);

    // Stage calls. Each is tagged with the rule set in force on its date: the latest rule change on or before the call.
    const ruleDates = list(fw.rule_changes).map(x=>x.date).filter(d=>typeof d==='string').sort();
    const rulesFor = (d)=>{ let last=''; for(const x of ruleDates){ if(x<=d) last=x; else break; } return last ? esc(fmtDate(last)) : '—'; };
    const mkt = (r,k)=>{ const v=toNum(obj(r.market)[k]); return Number.isFinite(v)?v:null; };
    let sc='', prevStage=null;
    runs.forEach((r,i)=>{ if(prevStage!==null&&r.stage===prevStage) return; prevStage=r.stage;
      const f=(k,n)=>{const j=Math.min(i+n,runs.length-1); const a=mkt(r,k), b=mkt(runs[j],k); return (a&&b)?((b/a-1)*100).toFixed(1)+'%':'—';};
      const hy=(n)=>{const j=Math.min(i+n,runs.length-1); const a=mkt(r,'hy_oas'), b=mkt(runs[j],'hy_oas'); return (a!=null&&b!=null)?((b-a>=0?'+':'')+(b-a).toFixed(0)+' bp'):'—';};
      const have=runs.length-1-i;
      sc+=`<tr><td>${esc(fmtDate(r.date))}</td><td>${num(r.stage)}</td><td>${rulesFor(r.date)}</td><td>${f('spx',15)}</td><td>${f('sox',15)}</td><td>${f('orcl',15)}</td><td>${f('crwv',15)}</td><td>${hy(15)}</td><td class="note">${have<15?`${have} trading days of outcome so far`:''}</td></tr>`;
    });
    const reviews = list(fw.reviews).sort((a,b)=>str(a.date)<str(b.date)?1:-1);
    const review = (r)=>{ const u=safeUrl(r.url); return `<li><span class="d">${esc(r.date)}</span><div>${u?`<a href="${esc(u)}">${esc(r.title)}</a>`:esc(r.title)}${r.note?` <span class="small">${esc(r.note)}</span>`:''}</div></li>`; };

    // every concern, newest first, grouped by the month it was opened
    const months=[]; byOpened.slice().reverse().forEach(c=>{ const m=opened(c).slice(0,7); if(!months.length||months[months.length-1].m!==m) months.push({m,list:[]}); months[months.length-1].list.push(c); });
    const allHtml = months.map(g=>{ const k=tally(g.list);
      return `<section class="week"><div class="wk"><b>Opened in ${esc(monthName(g.m))}</b><span>${g.list.length} ${g.list.length===1?'concern':'concerns'}: ${ST.filter(s=>k[s]).map(s=>`${k[s]} ${STN[s].toLowerCase()}`).join(', ')}</span></div><ul class="log con">${g.list.map(c=>item(c,true)).join('')}</ul></section>`;
    }).join('');
    const fchip = (g,v,label,title)=>`<button class="fchip" data-g="${g}" data-v="${esc(v)}" aria-pressed="false"${title?` title="${esc(title)}"`:''}>${esc(label)}</button>`;

    html = `
    <h2 id="record-h">The record</h2>
    <p class="sub">${concerns.length} concerns logged since the baseline, one square each, oldest on the left: <span class="r"><b>${counts.materialized}</b></span> materialized, <span class="y"><b>${counts.partly}</b></span> partly, <span class="g"><b>${counts.did_not}</b></span> did not, ${counts.expired} expired, ${counts.open} still open. ${rate}${hindsight} Select a square to read that concern.</p>
    <div class="record" id="record">${record}</div>
    <div class="legend">${ST.filter(s=>counts[s]).map(s=>`<span><i class="key sqk ${s}"></i>${STN[s]} <b>${counts[s]}</b></span>`).join('')}${back.length?`<span><i class="key sqk back"></i>Hatched: written with hindsight <b>${back.length}</b></span>`:''}</div>

    <h2 id="pillar-h">Where the worries were right</h2>
    <p class="sub">The record split by the pillar each concern was about. A low share means that kind of worry has mostly not come true so far; a high share means it usually has.${back.length?' Concerns written with hindsight are left out of this table.':''}</p>
    <div class="tblwrap"><table><thead><tr><th></th><th>Pillar</th><th>Outcomes</th><th>Came true at least in part</th><th></th></tr></thead><tbody>${hitRows}</tbody></table></div>

    <h2 id="blind-h">Blind spots</h2>
    <p class="sub">Times a signal got worse while no open concern named it. Of ${worse} downgrades since the baseline, <b>${blind.length}</b> arrived this way.${back.length?' A concern written with hindsight does not count as having named a signal.':''} A retro that lists only what we worried about would never show these.</p>
    ${blind.length?`<ul class="log">${blindHtml}</ul>`:'<p class="small">None so far.</p>'}

    <h2 id="open-h">Still open, nearest deadline first</h2>
    <p class="sub">${openL.length} ${openL.length===1?'concern is':'concerns are'} waiting on evidence. Each block is a deadline; each ring is a concern due that day.</p>
    ${openL.length?`<div class="due">${dueHtml}</div><ul class="log con" style="margin-top:14px">${openL.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">Nothing open.</p>'}

    <h2 id="recent-h">Lately</h2>
    <h3>About a month ago we worried about</h3>${month.length?`<ul class="log con">${month.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">No concerns were opened in that window.</p>'}
    <h3>Settled in the last two weeks</h3>${recent.length?`<ul class="log con">${recent.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">Nothing settled in the last two weeks.</p>'}

    <h2 id="stage-h">Stage calls, and what followed over the next 15 trading days</h2>
    <div class="tblwrap"><table><thead><tr><th>Call date</th><th>Stage</th><th>Rules</th><th>S&amp;P 500</th><th>SOX</th><th>Oracle</th><th>CoreWeave</th><th>HY spread</th><th></th></tr></thead><tbody>${sc}</tbody></table></div>
    <p class="small" style="margin-top:10px">Calls made under earlier rules were not re-scored when the rules changed.</p>
    <p class="small">A stage is a claim about the next weeks. Stage 1 calls are expected to be noisy; a Stage 4 or 5 call that is not followed by a capex cut or wider credit stress is one the rules should be tightened on.</p>
    <h3>Reviews</h3>
    <p class="small">Periodic looks back at how the sources, the signals and the stage calls performed, with the rule changes that followed.</p>
    ${reviews.length?`<ul class="log">${reviews.map(review).join('')}</ul>`:'<p class="small">No reviews yet.</p>'}

    <h2 id="all-h">Every concern, newest first</h2>
    <p class="sub">All ${concerns.length}, open on the page. The filters fade what does not match and leave it in place.</p>
    <div class="filters" id="filters"><span class="flabel">Highlight</span>${ST.filter(s=>counts[s]).map(s=>fchip('status',s,STN[s])).join('')}<i class="fsep"></i>${pillars.map(p=>fchip('pillar',str(p.id),str(p.id),str(p.name))).join('')}${back.length?`<i class="fsep"></i>${fchip('back','1','Written with hindsight')}`:''}<button class="fchip" id="f-clear" hidden>Clear</button><span class="fcount" id="f-count" aria-live="polite"></span></div>
    <div id="all">${allHtml}</div>`;
  }catch(e){
    stop(`<div class="err">Could not render the retro: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return;
  }
  set('live',live); set('retro',html); set('toc-n','('+concerns.length+')');

  // filters that fade instead of hiding (they also fade the squares in the record)
  const F = {status:new Set(), pillar:new Set(), back:new Set()};
  const match = (d)=>(!F.status.size||F.status.has(d.status)) && (!F.pillar.size||d.pillars.split(' ').some(p=>F.pillar.has(p))) && (!F.back.size||d.back==='1');
  const apply = ()=>{
    const lis=qsa('#all li'), active=Object.values(F).some(s=>s.size); let n=0;
    lis.forEach(li=>{ const ok=match(li.dataset); li.classList.toggle('dim',active&&!ok); if(ok) n++; });
    qsa('#record .sq').forEach(s=>s.classList.toggle('dim',active&&!match(s.dataset)));
    const clear=$('f-clear'), count=$('f-count');
    if(clear) clear.hidden=!active;
    if(count) count.textContent = active ? `${n} of ${lis.length} highlighted. The rest stay on the page, faded.` : '';
    qsa('#filters .fchip[data-g]').forEach(b=>b.setAttribute('aria-pressed',(own(F,b.dataset.g)&&F[b.dataset.g].has(b.dataset.v))?'true':'false'));
  };
  on($('filters'),'click',(ev)=>{
    const b=(ev.target&&typeof ev.target.closest==='function')?ev.target.closest('.fchip'):null; if(!b) return;
    if(b.id==='f-clear') Object.values(F).forEach(s=>s.clear());
    else if(own(F,b.dataset.g)){ const s=F[b.dataset.g]; if(s.has(b.dataset.v)) s.delete(b.dataset.v); else s.add(b.dataset.v); }
    apply();
  });
  const jump = ()=>{ let id=''; try{ id=decodeURIComponent(String((typeof location!=='undefined'&&location.hash)||'').slice(1)); }catch(e){}
    const el = id ? document.getElementById(id) : null; if(el&&el.scrollIntoView) el.scrollIntoView({behavior:'instant',block:'start'}); };
  jump(); setTimeout(jump,250);
})();
