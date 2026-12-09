/**
 * Event War Room: browser app.
 * Orchestrates three agents: Mastermind (plan) -> Workhorse (do) -> Devil's Advocate (review),
 * looping rework until approved. Pure checks live in checks.js; model calls go through /api/agent.
 */
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const inr=Checks.inr;
const d=new Date();d.setDate(d.getDate()+30);$("date").value=d.toISOString().slice(0,10);
let ev=null,S={},rounds={},T={},C=[],caught=0,replans=0,left=0;

const NAMES={m:"Mastermind",w:"Workhorse",d:"Devil’s Advocate"};
const COL={m:"var(--m)",w:"var(--w)",d:"var(--d)"};
function log(a,t){$("logbox").classList.remove("hide");const e=document.createElement("div");e.className="l";e.style.setProperty("--c",COL[a]);
 e.innerHTML="<b>"+NAMES[a]+":</b> "+esc(t);$("log").appendChild(e);$("log").scrollTop=1e9}
function busy(a,txt){for(const k of["m","w","d"]){$("a-"+k).classList.toggle("busy",k===a);if(k===a)$("s-"+k).textContent=txt}}
const cache=new Map(); // identical prompts reuse the earlier answer (fast demos, fewer API calls)
async function J(p){
  if(cache.has(p))return structuredClone(cache.get(p));
  const v=await fetchJSON(p);cache.set(p,v);return structuredClone(v);
}
async function fetchJSON(p){
  for(let i=0;i<2;i++){
    const r=await fetch("/api/agent",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt:p}),signal:AbortSignal.timeout(55000)});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"API error");
    try{return Checks.parseJSON(d.text)}catch(e){}
  }
  throw new Error("Agent returned invalid JSON");
}

const SHAPE={
 schedule:'{"items":[{"time":"4:00 PM","title":"","duration_min":30,"note":""}]}',
 budget:'{"items":[{"category":"","amount":0,"note":""}]}',
 checklist:'{"items":[{"task":"","due":"T-14 days","priority":"high|med|low"}]}'};

function evText(){return `Event: ${ev.type}; date: ${ev.date}; budget: ₹${ev.budget}; guests: ${ev.guests}; notes: ${ev.notes||"none"}. Context: India (Chennai-style); consider local vendors, auspicious timings, monsoon season, power backup, vegetarian options, tipping and GST`}

async function work(id,task,constraints,feedback){
  busy("w","Working on "+id+"…");
  const prev=S[id]?`\nYour previous version:\n${JSON.stringify(S[id])}\nThe Devil’s Advocate rejected it. Fix EVERY issue:\n- ${feedback.join("\n- ")}`:"";
  const r=await J(`You are the Workhorse agent in an event-planning team. ${evText()}.
Your task (${id}): ${task}
Team constraints: ${constraints.join(" | ")}
Rules: all money in Indian rupees as plain numbers. ${id==="budget"?`Budget amounts MUST add up to exactly ${ev.budget}. Include a 5-10% contingency line.`:""}${id==="schedule"?"Use real clock times in order, covering setup through teardown, realistic for the guest count.":""}${id==="checklist"?"10-16 concrete tasks with due times relative to the event (e.g. T-30 days, Day-of).":""}${prev}
Return ONLY JSON in this shape: ${SHAPE[id]}`);
  S[id]=r;render();
}

const hardChecks=()=>Checks.hardChecks(S,ev.budget);

async function run(e){
  e.preventDefault();
  $("err").textContent="";$("go").disabled=true;$("log").innerHTML="";S={};rounds={schedule:0,budget:0,checklist:0};
  $("out").classList.add("hide");$("actions").classList.add("hide");
  ev={type:$("type").value,date:$("date").value,budget:+$("budget").value,guests:+$("guests").value,notes:$("notes").value.trim()};
  try{
    busy("m","Breaking it down…");log("m","Reading the brief: "+ev.type+", "+ev.guests+" guests, "+inr(ev.budget)+".");
    const plan=await J(`You are the Mastermind agent. ${evText()}.
Break planning into exactly 3 tasks with ids "schedule","budget","checklist", each with a specific instruction tailored to this event (venue style, meals, local context, timing). Also list 4-6 shared constraints every agent must respect (e.g. per-head cost ceiling, meal timing, guest count, key deadlines).
Return ONLY JSON: {"tasks":[{"id":"schedule","instruction":""},{"id":"budget","instruction":""},{"id":"checklist","instruction":""}],"constraints":[""]}`);
    T={};plan.tasks.forEach(t=>T[t.id]=t.instruction);C=plan.constraints||[];caught=0;replans=0;$("chaos").classList.add("hide");$("stats").classList.add("hide");
    plan.tasks.forEach(t=>log("m","→ Workhorse, "+t.id+": "+t.instruction));
    $("out").classList.remove("hide");
    await Promise.all(["schedule","budget","checklist"].map(id=>work(id,T[id],C)));
    log("w","First drafts done. Sending to the Devil’s Advocate.");
    await reviewLoop();stats();$("chaos").classList.remove("hide");
    busy(null,"");["m","w","d"].forEach(k=>$("s-"+k).textContent="Done ✔");
    $("actions").classList.remove("hide");
  }catch(x){$("err").textContent="Something broke: "+(x&&x.message||x)+(x&&x.code==="not_granted"?"":"");busy(null,"")}
  $("go").disabled=false;
}
async function reviewLoop(){
  left=0;
    for(let r=1;r<=3;r++){
      busy("d","Reviewing, round "+r+"…");
      const hard=hardChecks();
      const rv=await J(`You are the Devil’s Advocate. Be strict but fair. ${evText()}. Constraints: ${C.join(" | ")}
Plan to review:\n${JSON.stringify(S)}
Find REAL mistakes only: conflicting times, meals at silly hours, budget lines unrealistic for ${ev.guests} guests, missing essentials (permits, food, power backup, seating, contingency), checklist items that contradict the schedule or budget, tasks due after the event. Cross-check the three sections against each other.
Return ONLY JSON: {"schedule":["issue"],"budget":["issue"],"checklist":["issue"]} using empty arrays when a section is fine.`);
      const bad={};
      for(const id of["schedule","budget","checklist"]){
        const iss=[...(hard[id]||[]),...((rv[id]||[]).slice(0,3))];if(iss.length)bad[id]=iss}
      const ids=Object.keys(bad);caught+=ids.reduce((n,i)=>n+bad[i].length,0);
      if(!ids.length||r===3){
        if(ids.length)left=ids.length;if(ids.length)log("d","Round limit reached. Remaining nitpicks noted, shipping anyway.");else log("d","I looked hard. Approved. 🎯");
        ids.length||["schedule","budget","checklist"].forEach(i=>mark(i,true));break}
      ids.forEach(id=>{rounds[id]++;log("d","❌ Rejected "+id+": "+bad[id].join(" · "))});
      await Promise.all(ids.map(id=>work(id,T[id],C,bad[id])));
      log("w","Fixed "+ids.join(", ")+". Back to review.");
    }
}
function stats(){const sc=Checks.readiness(left);
 $("stats").innerHTML=`<div><b>${caught}</b>mistakes caught before you saw them</div><div><b>${replans}</b>curveballs survived</div><div><b>${sc}/100</b>readiness score</div>`;$("stats").classList.remove("hide")}
const CH={rain:"Heavy rain is forecast for the event day; outdoor plans need a backup.",budget:"The sponsor cut the budget by 25%.",guests:"Guest count jumped by 40%.",caterer:"The caterer cancelled 3 days before the event.",venue:"The venue now closes at 10 PM sharp."};
async function chaos(k){
  const bs=$("chaosbtns").querySelectorAll("button");bs.forEach(b=>b.disabled=true);$("err").textContent="";
  try{
    if(k==="budget")ev.budget=Math.round(ev.budget*0.75/500)*500;
    if(k==="guests")ev.guests=Math.round(ev.guests*1.4);
    const t=CH[k];C.push(t);replans++;
    log("m","🐒 CURVEBALL: "+t+(k==="budget"?" New budget "+inr(ev.budget)+".":k==="guests"?" New guest count "+ev.guests+".":"")+" Re-planning.");
    busy("m","Re-planning…");
    const fb=["CURVEBALL: "+t+" Event is now: "+evText()+". Rework this section so the plan survives it."];
    await Promise.all(["schedule","budget","checklist"].map(id=>work(id,T[id],C,fb)));
    log("w","Reworked everything. Over to the Devil’s Advocate.");
    await reviewLoop();stats();["m","w","d"].forEach(x=>$("s-"+x).textContent="Done ✔");
  }catch(x){$("err").textContent="Something broke: "+(x&&x.message||x)}
  bs.forEach(b=>b.disabled=false);
}
$("chaosbtns").addEventListener("click",e=>{const k=e.target.dataset&&e.target.dataset.k;if(k)chaos(k)});
function mark(id,ok){const b=$("b-"+id);b.textContent=(rounds[id]?"sent back "+rounds[id]+"×, ":"passed 1st review, ")+"approved";b.className="badge ok"}

let raf=0;
function render(){cancelAnimationFrame(raf);raf=requestAnimationFrame(paint)}
function paint(){
  const sc=(S.schedule&&S.schedule.items)||[];
  $("schedule").innerHTML=sc.map(x=>`<li><b>${esc(x.time)}</b> ${esc(x.title)} <small>${x.duration_min?esc(x.duration_min)+" min":""}</small>${x.note?`<br><span class="nt">${esc(x.note)}</span>`:""}</li>`).join("");
  const bu=(S.budget&&S.budget.items)||[],tot=bu.reduce((a,x)=>a+(+x.amount||0),0),mx=Math.max(1,...bu.map(x=>+x.amount||0));
  $("budgetv").innerHTML=bu.map(x=>`<div><div class="row"><span>${esc(x.category)}</span><span>${inr(+x.amount||0)}</span></div><div class="bar"><i style="width:${(100*(+x.amount||0)/mx).toFixed(0)}%"></i></div>${x.note?`<span class="nt">${esc(x.note)}</span>`:""}</div>`).join("")
   +`<div class="sum">Total ${inr(tot)} of ${inr(ev.budget)} · about ${inr(tot/ev.guests)} per guest</div>`;
  const ck=(S.checklist&&S.checklist.items)||[];
  $("checklist").innerHTML=ck.map(x=>`<label class="ck"><input type="checkbox"><span>${esc(x.task)}<br><span class="nt">${esc(x.due)}</span> <span class="pr ${esc(x.priority)}">${esc(x.priority)}</span></span></label>`).join("");
}
$("f").addEventListener("submit",run);
$("dl").addEventListener("click",async()=>{
  const md=`# ${ev.type} on ${ev.date}\n${evText()}\n\n## Schedule\n`+S.schedule.items.map(x=>`- ${x.time}: ${x.title}`).join("\n")
  +`\n\n## Budget\n`+S.budget.items.map(x=>`- ${x.category}: ${inr(+x.amount)}`).join("\n")
  +`\n\n## Checklist\n`+S.checklist.items.map(x=>`- [ ] ${x.task} (${x.due})`).join("\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([md],{type:"text/markdown"}));a.download="event-plan.md";a.click();
});
