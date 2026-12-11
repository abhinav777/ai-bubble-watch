(async function(){
  const $ = (id)=>document.getElementById(id);
  const set = (id,html)=>{ const el=$(id); if(el) el.innerHTML=html; };
  // Every data-derived value that reaches innerHTML goes through esc(), num() or safeUrl()+esc(), as in app.js.
  const esc = (s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only http(s) links and the repository's own briefs/ and docs/ pages may become an href; anything else renders no link.
  const safeUrl = (u)=> (typeof u==='string' && (/^https?:\/\//i.test(u) || /^(briefs|docs)\//.test(u))) ? u : '';
  const link = (u,label)=>{ const s=safeUrl(u); return s ? ` <a href="${esc(s)}">${label}</a>` : ''; };
  const toNum = (v)=> (v===null||v===undefined||v==='') ? NaN : Number(v);
  const num = (v)=>{ const n=toNum(v); return Number.isFinite(n) ? String(n) : '—'; };
  const obj = (x)=> (x&&typeof x==='object'&&!Array.isArray(x)) ? x : {};
  const list = (x)=> Array.isArray(x) ? x.filter(i=>i&&typeof i==='object') : [];
  const fmtDate = (iso)=>{ const d=new Date(iso+'T12:00:00Z'); return isNaN(d) ? String(iso??'') : d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}); };
  const stop = (html,live)=>{ set('retro',html); set('live',live); };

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
    live = `${AIBW.throughHTML(latest)} &middot; ${concerns.length} concerns logged`;

    const today=new Date(latest.date+'T12:00:00Z'); const ago=(d)=>Math.round((today-new Date(d+'T12:00:00Z'))/86400000);
    const CHIPS={materialized:'<span class="chip r">Materialized</span>',partly:'<span class="chip y">Partly</span>',did_not:'<span class="chip g">Did not</span>',expired:'<span class="chip n">Expired</span>',open:'<span class="chip n">Open</span>'};
    const stChip=(s)=>Object.prototype.hasOwnProperty.call(CHIPS,s)?CHIPS[s]:esc(s);
    const item=(c)=>`<li><span class="d">${esc(c.opened)}</span><div>${stChip(c.status)}${c.backfilled===true?'<span class="mark">Backfilled</span>':''} ${esc(c.concern)}${Array.isArray(c.signals)&&c.signals.length?` <span class="mark">${c.signals.map(x=>esc(x)).join(', ')}</span>`:''}${c.outcome?`<div class="small"><b>${c.resolved?esc(fmtDate(c.resolved)):''}.</b> ${esc(c.outcome)}${link(c.url,'source')}</div>`:(c.status==='open'?`<div class="small">Settles by ${esc(c.deadline?fmtDate(c.deadline):'—')}: ${esc(c.resolve_if||'')}</div>`:'')}</div></li>`;
    const count=(arr,st)=>arr.filter(c=>c.status===st).length;
    // The hit rate counts only concerns logged before their outcome was known; backfilled ones are listed but kept out of it.
    const back=concerns.filter(c=>c.backfilled===true);
    const settled=concerns.filter(c=>c.backfilled!==true&&c.status!=='open');
    const full=count(settled,'materialized'), part=full+count(settled,'partly');
    const pct=(n)=>Math.round(n/settled.length*100);
    const rate = settled.length
      ? `Of the ${settled.length} settled ${settled.length===1?'concern that was':'concerns that were'} logged before their outcome was known, ${pct(part)}% came true at least in part and ${pct(full)}% in full.`
      : 'No concern logged before its outcome was known has settled yet.';
    const hindsight = back.length
      ? ` Another ${back.length} ${back.length===1?'was':'were'} written with hindsight on Nov 4, 2026; ${back.length===1?'it is':'they are'} listed but not counted in that rate.`
      : '';
    let lo=23,hi=37; let month=concerns.filter(c=>{const a=ago(c.opened);return a>=lo&&a<=hi;});
    if(month.length<3){lo=16;hi=45;month=concerns.filter(c=>{const a=ago(c.opened);return a>=lo&&a<=hi;});}
    const recent=concerns.filter(c=>c.status!=='open'&&c.resolved&&ago(c.resolved)<=14).sort((a,b)=>a.resolved<b.resolved?1:-1);
    const openL=concerns.filter(c=>c.status==='open').sort((a,b)=>(a.deadline||'9')<(b.deadline||'9')?-1:1);
    const idn=(c)=>{ const m=/(\d+)\s*$/.exec(String((c&&c.id)??'')); return m?Number(m[1]):0; };   // c9 before c10: compare the number, not the text
    const all=concerns.slice().sort((a,b)=>a.opened<b.opened?1:(a.opened>b.opened?-1:(idn(b)-idn(a))));

    // Stage calls. Each is tagged with the rule set in force on its date: the latest rule change on or before the call.
    const ruleDates=list(fw.rule_changes).map(x=>x.date).filter(d=>typeof d==='string').sort();
    const rulesFor=(d)=>{ let last=''; for(const x of ruleDates){ if(x<=d) last=x; else break; } return last ? esc(fmtDate(last)) : '—'; };
    const mkt=(r,k)=>{ const v=toNum(obj(r.market)[k]); return Number.isFinite(v)?v:null; };
    let sc='',prevStage=null;
    runs.forEach((r,i)=>{ if(prevStage!==null&&r.stage===prevStage) return; prevStage=r.stage;
      const f=(k,n)=>{const j=Math.min(i+n,runs.length-1); const a=mkt(r,k), b=mkt(runs[j],k); return (a&&b)?((b/a-1)*100).toFixed(1)+'%':'—';};
      const hy=(n)=>{const j=Math.min(i+n,runs.length-1); const a=mkt(r,'hy_oas'), b=mkt(runs[j],'hy_oas'); return (a!=null&&b!=null)?((b-a>=0?'+':'')+(b-a).toFixed(0)+' bp'):'—';};
      const have=runs.length-1-i;
      sc+=`<tr><td>${esc(fmtDate(r.date))}</td><td>${num(r.stage)}</td><td>${rulesFor(r.date)}</td><td>${f('spx',15)}</td><td>${f('sox',15)}</td><td>${f('orcl',15)}</td><td>${f('crwv',15)}</td><td>${hy(15)}</td><td class="note">${have<15?`${have} trading days of outcome so far`:''}</td></tr>`;
    });

    const reviews=list(fw.reviews).sort((a,b)=>a.date<b.date?1:-1);
    const review=(r)=>{ const u=safeUrl(r.url); return `<li><span class="d">${esc(r.date)}</span><div>${u?`<a href="${esc(u)}">${esc(r.title)}</a>`:esc(r.title)}${r.note?` <span class="small">${esc(r.note)}</span>`:''}</div></li>`; };

    html = `
    <p class="small">${concerns.length} concerns logged since the baseline: <span class="r"><b>${count(concerns,'materialized')}</b></span> materialized, <span class="y"><b>${count(concerns,'partly')}</b></span> partly, <span class="g"><b>${count(concerns,'did_not')}</b></span> did not, ${count(concerns,'expired')} expired, ${count(concerns,'open')} still open. ${rate}${hindsight}</p>
    <div class="cols">
      <div><h3>About a month ago we worried about</h3>${month.length?`<ul class="log">${month.map(item).join('')}</ul>`:'<p class="small">No concerns were opened in that window.</p>'}</div>
      <div><h3>Settled in the last two weeks</h3>${recent.length?`<ul class="log">${recent.map(item).join('')}</ul>`:'<p class="small">Nothing settled in the last two weeks.</p>'}</div>
    </div>
    <h3>Still open, nearest deadline first</h3>${openL.length?`<ul class="log">${openL.map(item).join('')}</ul>`:'<p class="small">Nothing open.</p>'}
    <h3>Stage calls, and what followed over the next 15 trading days</h3>
    <div class="tblwrap"><table><thead><tr><th>Call date</th><th>Stage</th><th>Rules</th><th>S&amp;P 500</th><th>SOX</th><th>Oracle</th><th>CoreWeave</th><th>HY spread</th><th></th></tr></thead><tbody>${sc}</tbody></table></div>
    <p class="small">Calls made under earlier rules were not re-scored when the rules changed.</p>
    <p class="small">A stage is a claim about the next weeks. Stage 1 calls are expected to be noisy; a Stage 4 or 5 call that is not followed by a capex cut or wider credit stress is one the rules should be tightened on.</p>
    <h3>Reviews</h3>
    <p class="small">Periodic looks back at how the sources, the signals and the stage calls performed, with the rule changes that followed.</p>
    ${reviews.length?`<ul class="log">${reviews.map(review).join('')}</ul>`:'<p class="small">No reviews yet.</p>'}
    <details class="ref"><summary>Every concern, newest first (${concerns.length})</summary><ul class="log">${all.map(item).join('')}</ul></details>`;
  }catch(e){
    stop(`<div class="err">Could not render the retro: ${esc(e&&e.message||e)}</div>`, 'Data unavailable'); return;
  }
  set('live',live); set('retro',html);
})();
