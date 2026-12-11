// New retro layout (on trial). Same data files as the classic retro page; everything here is computed in the page.
(async function(){
  const $ = (id)=>document.getElementById(id);
  const esc = (s)=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const fmtDate = (iso)=>{const d=new Date(iso+'T12:00:00Z');return d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});};
  const monDay = (iso)=>new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const monthName = (ym)=>new Date(ym+'-15T12:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
  const DATA='../data/';
  let runs, concerns, fw;
  try{
    [runs, concerns, fw] = await Promise.all(['runs.json','concerns.json','framework.json'].map(u=>fetch(DATA+u,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error(u+' '+r.status);return r.json();})));
  }catch(e){ $('retro').innerHTML=`<div class="err">Could not load data: ${esc(e.message)}</div>`; return; }
  runs.sort((a,b)=>a.date<b.date?-1:1);
  const latest = runs[runs.length-1];
  $('live').innerHTML = `${AIBW.throughHTML(latest)} &middot; ${concerns.length} concerns logged`;
  $('toc-n').textContent = '('+concerns.length+')';

  const ST = ['materialized','partly','did_not','expired','open'];
  const STN = {materialized:'Materialized', partly:'Partly', did_not:'Did not', expired:'Expired', open:'Open'};
  const today=new Date(latest.date+'T12:00:00Z'); const ago=(d)=>Math.round((today-new Date(d+'T12:00:00Z'))/86400000);
  const stChip=(s)=>({materialized:'<span class="chip r">Materialized</span>',partly:'<span class="chip y">Partly</span>',did_not:'<span class="chip g">Did not</span>',expired:'<span class="chip n">Expired</span>',open:'<span class="chip n">Open</span>'})[s]||esc(s);
  const colorChip = (c)=> c==='N' ? `<span class="chip n">Not scored</span>` : `<span class="chip ${c==='R'?'r':c==='Y'?'y':'g'}">${c==='R'?'Red':c==='Y'?'Yellow':'Green'}</span>`;
  const pillarsOf = (c)=>[...new Set((c.signals||[]).map(s=>s[0]))];
  const sigName = {}; fw.pillars.forEach(p=>p.signals.forEach(s=>{ sigName[s.id]=s.name; }));

  // one concern: what we worried on the left, what happened on the right
  const item=(c, withId)=>`<li ${withId?`id="c-${esc(c.id)}"`:''} data-status="${esc(c.status)}" data-pillars="${pillarsOf(c).join(' ')}">
    <span class="d">${esc(c.opened)}</span>
    <div><span class="lbl">We worried</span>${stChip(c.status)} ${esc(c.concern)}${c.signals&&c.signals.length?` <span class="mark">${c.signals.map(esc).join(', ')}</span>`:''}</div>
    ${c.outcome
      ? `<div class="out"><span class="lbl">What happened${c.resolved?' &middot; '+esc(fmtDate(c.resolved)):''}</span>${esc(c.outcome)}${c.url?` <a href="${esc(c.url)}">source</a>`:''}</div>`
      : `<div class="out pending"><span class="lbl">How it settles${c.deadline?' &middot; by '+esc(fmtDate(c.deadline)):''}</span>${esc(c.resolve_if||'No test recorded.')}</div>`}
  </li>`;

  const counts={}; concerns.forEach(c=>{counts[c.status]=(counts[c.status]||0)+1;});
  const settledN=(counts.materialized||0)+(counts.partly||0)+(counts.did_not||0)+(counts.expired||0);
  const hitN=(counts.materialized||0)+(counts.partly||0);
  const byOpened=concerns.slice().sort((a,b)=>a.opened<b.opened?-1:(a.opened>b.opened?1:(a.id<b.id?-1:1)));

  // the record: one square per concern, in the order they were opened
  const record = byOpened.map(c=>`<a class="sq ${esc(c.status)}" href="#c-${esc(c.id)}" data-status="${esc(c.status)}" data-pillars="${pillarsOf(c).join(' ')}" title="${esc(c.opened)} · ${STN[c.status]||c.status} · ${esc(c.concern.slice(0,140))}${c.concern.length>140?'…':''}" aria-label="${esc(c.opened)}, ${STN[c.status]||c.status}"></a>`).join('');

  // hit rate by pillar (a concern that names signals in two pillars counts in both)
  const hitRows = fw.pillars.map(p=>{
    const list=concerns.filter(c=>pillarsOf(c).includes(p.id)); const k={}; list.forEach(c=>{k[c.status]=(k[c.status]||0)+1;});
    const settled=(k.materialized||0)+(k.partly||0)+(k.did_not||0)+(k.expired||0), hit=(k.materialized||0)+(k.partly||0);
    const bar=ST.filter(s=>k[s]).map(s=>`<i class="${s}" style="width:${(k[s]/list.length*100).toFixed(2)}%" title="${STN[s]}: ${k[s]}"></i>`).join('');
    return `<tr><td class="id">${esc(p.id)}</td><td>${esc(p.name)}</td><td><div class="hbar">${bar}</div></td><td class="rate">${settled?`<b>${hit} of ${settled}</b> &middot; ${Math.round(hit/settled*100)}%`:'none settled'}</td><td class="rate">${k.open||0} open</td></tr>`;
  }).join('');

  // blind spots: a signal got worse while no open concern named it
  const rank={G:0,N:0,Y:1,R:2}; const blind=[]; let worse=0;
  runs.forEach(r=>(r.changed||[]).forEach(c=>{
    if((rank[c.to]??0)<=(rank[c.from]??0)) return; worse++;
    const flagged=concerns.some(k=>(k.signals||[]).includes(c.signal)&&k.opened<r.date&&(!k.resolved||k.resolved>=r.date));
    if(!flagged) blind.push({date:r.date, ...c});
  }));
  blind.sort((a,b)=>a.date<b.date?1:-1);
  const blindHtml = blind.map(b=>`<li><span class="d">${esc(b.date)}</span><div><b>${esc(b.signal)}</b> ${esc(sigName[b.signal]||'')} ${colorChip(b.from)} &rarr; ${colorChip(b.to)}<div class="small">${esc(b.why||'')}</div></div></li>`).join('');

  // still open, by deadline
  const openL=concerns.filter(c=>c.status==='open').sort((a,b)=>(a.deadline||'9')<(b.deadline||'9')?-1:1);
  const dueMap={}; openL.forEach(c=>{ const d=c.deadline||'none'; (dueMap[d]=dueMap[d]||[]).push(c); });
  const dueHtml=Object.keys(dueMap).sort().map(d=>`<a href="#c-${esc(dueMap[d][0].id)}" title="${dueMap[d].length} due ${d==='none'?'with no date':esc(fmtDate(d))}"><span class="dots">${dueMap[d].map(()=>'<i></i>').join('')}</span>${d==='none'?'No date':esc(monDay(d))}</a>`).join('');

  // lately
  let lo=23,hi=37; let month=concerns.filter(c=>{const a=ago(c.opened);return a>=lo&&a<=hi;});
  if(month.length<3){lo=16;hi=45;month=concerns.filter(c=>{const a=ago(c.opened);return a>=lo&&a<=hi;});}
  const recent=concerns.filter(c=>c.status!=='open'&&c.resolved&&ago(c.resolved)<=14).sort((a,b)=>a.resolved<b.resolved?1:-1);

  // stage calls
  let sc='',prevStage=null;
  runs.forEach((r,i)=>{ if(prevStage!==null&&r.stage===prevStage) return; prevStage=r.stage;
    const f=(k,n)=>{const j=Math.min(i+n,runs.length-1); const a=r.market&&r.market[k], b=runs[j].market&&runs[j].market[k]; return (a&&b)?((b/a-1)*100).toFixed(1)+'%':'—';};
    const hy=(n)=>{const j=Math.min(i+n,runs.length-1); const a=r.market&&r.market.hy_oas, b=runs[j].market&&runs[j].market.hy_oas; return (a!=null&&b!=null)?((b-a>=0?'+':'')+(b-a).toFixed(0)+' bp'):'—';};
    const have=runs.length-1-i;
    sc+=`<tr><td>${esc(fmtDate(r.date))}</td><td>${r.stage}</td><td>${f('spx',15)}</td><td>${f('sox',15)}</td><td>${f('orcl',15)}</td><td>${f('crwv',15)}</td><td>${hy(15)}</td><td class="note">${have<15?`${have} trading days of outcome so far`:''}</td></tr>`;
  });
  const reviews=(fw.reviews||[]).slice().sort((a,b)=>a.date<b.date?1:-1);

  // every concern, newest first, grouped by the month it was opened
  const all=byOpened.slice().reverse(); const months=[];
  all.forEach(c=>{ const m=c.opened.slice(0,7); if(!months.length||months[months.length-1].m!==m) months.push({m,list:[]}); months[months.length-1].list.push(c); });
  const allHtml=months.map(g=>{
    const k={}; g.list.forEach(c=>{k[c.status]=(k[c.status]||0)+1;});
    return `<section class="week"><div class="wk"><b>Opened in ${esc(monthName(g.m))}</b><span>${g.list.length} concerns: ${ST.filter(s=>k[s]).map(s=>`${k[s]} ${STN[s].toLowerCase()}`).join(', ')}</span></div><ul class="log con">${g.list.map(c=>item(c,true)).join('')}</ul></section>`;
  }).join('');
  const fc=(g,v,label,title)=>`<button class="fchip" data-g="${g}" data-v="${esc(v)}" aria-pressed="false"${title?` title="${esc(title)}"`:''}>${esc(label)}</button>`;

  $('retro').innerHTML = `
    <h2 id="record-h">The record</h2>
    <p class="sub">${concerns.length} concerns logged since the baseline, one square each, oldest on the left. Of the ${settledN} settled, <b>${hitN}</b> came true at least in part, which is ${settledN?Math.round(hitN/settledN*100):0}%. Select a square to read that concern.</p>
    <div class="record" id="record">${record}</div>
    <div class="legend">${ST.filter(s=>counts[s]).map(s=>`<span><i class="key sqk ${s}"></i>${STN[s]} <b>${counts[s]}</b></span>`).join('')}</div>

    <h2 id="pillar-h">Where the worries were right</h2>
    <p class="sub">The same record split by the pillar each concern was about. A low share means that kind of worry has mostly not come true so far; a high share means it usually has.</p>
    <div class="tblwrap"><table><thead><tr><th></th><th>Pillar</th><th>Outcomes</th><th>Came true at least in part</th><th></th></tr></thead><tbody>${hitRows}</tbody></table></div>

    <h2 id="blind-h">Blind spots</h2>
    <p class="sub">Times a signal got worse while no open concern named it. Of ${worse} downgrades since the baseline, <b>${blind.length}</b> arrived this way. A retro that lists only what we worried about would never show these.</p>
    ${blind.length?`<ul class="log">${blindHtml}</ul>`:'<p class="small">None so far.</p>'}

    <h2 id="open-h">Still open, nearest deadline first</h2>
    <p class="sub">${openL.length} concerns are waiting on evidence. Each block is a deadline; each ring is a concern due that day.</p>
    ${openL.length?`<div class="due">${dueHtml}</div><ul class="log con" style="margin-top:14px">${openL.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">Nothing open.</p>'}

    <h2 id="recent-h">Lately</h2>
    <h3>About a month ago we worried about</h3>${month.length?`<ul class="log con">${month.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">No concerns were opened in that window.</p>'}
    <h3>Settled in the last two weeks</h3>${recent.length?`<ul class="log con">${recent.map(c=>item(c,false)).join('')}</ul>`:'<p class="small">Nothing settled in the last two weeks.</p>'}

    <h2 id="stage-h">Stage calls, and what followed over the next 15 trading days</h2>
    <div class="tblwrap"><table><thead><tr><th>Call date</th><th>Stage</th><th>S&amp;P 500</th><th>SOX</th><th>Oracle</th><th>CoreWeave</th><th>HY spread</th><th></th></tr></thead><tbody>${sc}</tbody></table></div>
    <p class="small" style="margin-top:10px">A stage is a claim about the next weeks. Stage 1 calls are expected to be noisy; a Stage 4 or 5 call that is not followed by a capex cut or wider credit stress is one the rules should be tightened on.</p>
    <h3>Reviews</h3>
    <p class="small">Periodic looks back at how the sources, the signals and the stage calls performed, with the rule changes that followed.</p>
    ${reviews.length?`<ul class="log">${reviews.map(r=>`<li><span class="d">${esc(r.date)}</span><div><a href="${/^https?:/.test(r.url)?esc(r.url):'../'+esc(r.url)}">${esc(r.title)}</a>${r.note?` <span class="small">${esc(r.note)}</span>`:''}</div></li>`).join('')}</ul>`:'<p class="small">No reviews yet.</p>'}

    <h2 id="all-h">Every concern, newest first</h2>
    <p class="sub">All ${concerns.length}, open on the page. The filters fade what does not match and leave it in place.</p>
    <div class="filters" id="filters"><span class="flabel">Highlight</span>${ST.filter(s=>counts[s]).map(s=>fc('status',s,STN[s])).join('')}<i class="fsep"></i>${fw.pillars.map(p=>fc('pillar',p.id,p.id,p.name)).join('')}<button class="fchip" id="f-clear" hidden>Clear</button><span class="fcount" id="f-count" aria-live="polite"></span></div>
    <div id="all">${allHtml}</div>`;

  // filters that fade instead of hiding (they also fade the squares in the record)
  const F={status:new Set(), pillar:new Set()};
  const lis=[...document.querySelectorAll('#all li')], sqs=[...document.querySelectorAll('#record .sq')];
  const match=(d)=>(!F.status.size||F.status.has(d.status))&&(!F.pillar.size||d.pillars.split(' ').some(p=>F.pillar.has(p)));
  const apply=()=>{
    const active=F.status.size||F.pillar.size; let n=0;
    lis.forEach(li=>{ const ok=match(li.dataset); li.classList.toggle('dim',!!active&&!ok); if(ok) n++; });
    sqs.forEach(s=>s.classList.toggle('dim',!!active&&!match(s.dataset)));
    $('f-clear').hidden=!active;
    $('f-count').textContent = active ? `${n} of ${lis.length} highlighted. The rest stay on the page, faded.` : '';
    document.querySelectorAll('#filters .fchip[data-g]').forEach(b=>b.setAttribute('aria-pressed',F[b.dataset.g].has(b.dataset.v)?'true':'false'));
  };
  $('filters').addEventListener('click',(ev)=>{
    const b=ev.target.closest('.fchip'); if(!b) return;
    if(b.id==='f-clear'){ F.status.clear(); F.pillar.clear(); } else { const s=F[b.dataset.g]; s.has(b.dataset.v)?s.delete(b.dataset.v):s.add(b.dataset.v); }
    apply();
  });
  const jump=()=>{ if(location.hash.length>1){ const el=document.getElementById(decodeURIComponent(location.hash.slice(1))); if(el) el.scrollIntoView({behavior:'instant',block:'start'}); } };
  jump(); setTimeout(jump,250);
})();
