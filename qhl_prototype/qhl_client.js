const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const presenter = document.body.dataset.presenter === 'true';
const slot = new URLSearchParams(location.search).get('session') || 'default';
const credentialKey = 'qhl_demo_credential_' + slot;
// Each named browser session/profile retains its own reconnect credential.
let credential = presenter ? location.hash.slice(1) : localStorage.getItem(credentialKey);
if (presenter) { if (credential) sessionStorage.setItem('qhl_presenter_credential', credential); credential ||= sessionStorage.getItem('qhl_presenter_credential'); history.replaceState(null, '', location.pathname); }
let state, phase, busy = false, saving = 0; const pending = new Map(); const queues = new Map();
const notice = message => { $('#notice').textContent = message; };
async function api(action, data) {
  const response = await fetch('/qhl_api/' + action, { method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (credential || '') }, body: data === undefined ? undefined : JSON.stringify(data) });
  const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
}
function safe(fn) { return async (...args) => { try { await fn(...args); } catch(e) { notice(e.message); } }; }
function sheet() {
  return Array.from({length:10}, (_,i) => `<div class="line"><span class="number">${i+1}</span><input aria-label="Answer ${i+1}" id="answer-${i}" maxlength="200" autocomplete="off"><span class="saved" id="saved-${i}">Saved on server</span></div>`).join('');
}
function queueSave(i, answer) {
  pending.set(i,answer);
  $('#saved-'+i).textContent='Saving...';
  const next=(queues.get(i)||Promise.resolve()).then(()=>save(i,answer));
  queues.set(i,next);
  return next;
}
async function save(i, answer) {
  saving++;
  try {
    const result = await api('save', { number:i+1, answer, version:state.versions[i] });
    state.versions[i] = result.version;
    state.answers[i] = answer;
    if (pending.get(i) === answer) {
      pending.delete(i);
      $('#saved-'+i).textContent = 'Saved - ' + new Date(result.savedAt).toLocaleTimeString();
    }
  } catch(e) {
    if(pending.get(i)===answer) pending.delete(i);
    $('#saved-'+i).textContent = 'Not saved - '+e.message;
    notice(e.message);
  } finally { saving--; }
}
function playerShell(s) {
  $('#join').hidden = true; $('#play').hidden = false;
  $('#play').innerHTML = `<section><div class="row"><span class="badge">${esc(s.mode)} · ${esc(s.phase)}</span><span class="pill">${s.captain?'Captain / solo':'Team member'}</span></div><h2>${esc(s.name)}</h2><p id="cue"></p><p id="roster"></p><div id="invite"></div>${s.phase==='lobby'?'<p>Your place is saved. The round opener will bring up your sheet automatically.</p>':`<h3>${s.phase==='marking'?'Your frozen sheet':'Your answer sheet'}</h3>${sheet()}`}${s.phase==='unranked'?'<p>No live locks, reveals or competitive swap. Self-mark using the broadcast when you reach its answers.</p><label>Your self-marked score (0–10)<input type="number" min="0" max="10" id="self-score"></label>':''}<p class="muted">${s.phase==='marking'?'Pens down. Only answers accepted by the server before the lock count.':s.phase==='unranked'?'Unranked · take your time.':'Skip any line. Edit until the answer section opens. Ranked entries close after Question '+s.cutoff+'.'}</p></section><section id="team-panel" hidden><h2>Team suggestions</h2><form id="suggest-form"><label>Question<select name="number">${Array.from({length:10},(_,i)=>`<option>${i+1}</option>`).join('')}</select></label><label>Suggestion<input name="answer" maxlength="200" required></label><button>Suggest to captain</button></form><div id="suggestions"></div></section><div id="review"></div><div id="reveals"></div><div id="scores"></div><section><h3>Reconnect</h3><p class="muted">This browser remembers your entry. Keep this private credential to restore it in another session.</p><details><summary>Show reconnect credential</summary><input readonly value="${esc(credential)}" aria-label="Reconnect credential"></details><button class="secondary" id="leave">Use a different entry in this browser</button></section>`;
  for(let i=0;i<10;i++) { const input = $('#answer-'+i); if(input) { input.value = s.answers[i]; input.oninput = () => queueSave(i,input.value); } }
  $('#leave').onclick = () => { localStorage.removeItem(credentialKey); location.reload(); };
  $('#suggest-form')?.addEventListener('submit', safe(async e => { e.preventDefault(); const f = new FormData(e.target); await api('suggest',{number:Number(f.get('number')),answer:f.get('answer')}); e.target.reset(); await poll(); }));
  if ($('#self-score')) { $('#self-score').value = localStorage.getItem('qhl_self_score') || ''; $('#self-score').onchange = e => localStorage.setItem('qhl_self_score',e.target.value); }
}
function renderPlayer(s) {
  if(phase !== s.phase) { phase = s.phase; playerShell(s); }
  $('#cue').textContent = s.phase==='unranked'?'Your own pace · follow the video you are watching':s.phase==='marking'?'Locked at '+new Date(s.lockedAt).toLocaleTimeString():s.slide.title;
  $('#roster').textContent = 'Playing as: ' + s.members.join(', ');
  $('#invite').innerHTML = s.invite?`<p>Private invite — share only with teammates</p><input readonly aria-label="Private invite link" id="invite-url" value="${esc(location.origin+'/qhl_demo?invite='+s.invite)}">`:'';
  for(let i=0;i<10;i++) { const input = $('#answer-'+i); if(!input)continue; input.disabled = s.phase==='marking'||!s.captain; if(document.activeElement!==input&&!pending.has(i))input.value=s.answers[i]; }
  $('#team-panel').hidden = s.mode!=='team'||s.phase!=='writing';
  $('#suggestions').innerHTML = s.suggestions.map(x=>`<p><strong>${esc(x.by)} · ${x.number}</strong> ${esc(x.answer)} ${s.captain?`<button class="secondary" data-use="${s.suggestions.indexOf(x)}">Use answer</button>`:''}</p>`).join('');
  document.querySelectorAll('[data-use]').forEach(b=>b.onclick=safe(async()=>{const x=s.suggestions[Number(b.dataset.use)]; $('#answer-'+(x.number-1)).value=x.answer; await queueSave(x.number-1,x.answer);}));
  const review = s.opponent;
  $('#review').innerHTML = s.phase!=='marking'?'':review?`<section><span class="badge">ANONYMOUS PEER SHEET</span><h2>Check the pre-marks</h2><p>Confirm or flag a line. Only a presenter ruling can change a score.</p>${review.answers.map((a,i)=>`<div><p><strong>${i+1}.</strong> ${esc(a)||'— blank'} <span class="pill">${review.marks[i]?'1 point':'0 points'}</span> ${review.review[i]?esc(review.review[i]):''}</p><button class="secondary" data-review="confirm" data-i="${i}">Confirm ${i+1}</button><button class="secondary" data-review="flag" data-i="${i}">Flag ${i+1}</button></div>`).join('')}</section>`:`<section><h2>Pre-marked result</h2><p>Fewer than two ranked entries: no swap. Your result is ${s.ownMarks.reduce((a,b)=>a+b,0)}/10.</p></section>`;
  document.querySelectorAll('[data-review]').forEach(b=>b.onclick=safe(async()=>{const reason=b.dataset.review==='flag'?prompt('What should the presenter review?'):undefined;if(reason===null)return;await api('review',{number:Number(b.dataset.i)+1,action:b.dataset.review,reason});notice('Review saved. Score unchanged.');await poll();}));
  $('#reveals').innerHTML=s.reveals.length?`<section><h2>Revealed answers</h2>${s.reveals.map(r=>`<p>${r.number}. ${esc(r.answer)}</p>`).join('')}</section>`:'';
  if(s.scoreboard.length) {
    const filter=$('#score-filter')?.value||'all';
    $('#scores').innerHTML=`<section><h2>Provisional scoreboard</h2><p class="muted">One shared quiz · subject to consistent presenter rulings</p><label>View<select id="score-filter"><option value="all">All entries</option><option value="solo">Solo</option><option value="team">Teams</option></select></label><table><thead><tr><th>Entry</th><th>Type</th><th>Score</th></tr></thead><tbody id="score-rows"></tbody></table></section>`;
    const rows=()=>{$('#score-rows').innerHTML=s.scoreboard.filter(r=>$('#score-filter').value==='all'||r.mode===$('#score-filter').value).map(r=>`<tr><td>${r.label}${r.yours?' · you':''}</td><td>${r.mode}</td><td>${r.score}/10</td></tr>`).join('');};$('#score-filter').value=filter;$('#score-filter').onchange=rows;rows();
  }
}
function renderPresenter(s) {
  if(!$('#next')) {
    $('#presenter').innerHTML='<section class="cue"><span id="slide-meta" class="badge"></span><h2 id="slide-title"></h2><p id="slide-answer"></p><div><button id="previous" class="secondary">Previous</button><button id="next">Next slide →</button></div></section><section><h2>Round controls</h2><p id="stats"></p><label>Preview / jump to a stable slide ID<select id="slide-select"></select></label><button id="preview" class="secondary">Preview only</button><button id="go" class="secondary">Take live</button><p id="preview-result"></p></section><section><h2>Consistent ruling</h2><p>Demo dispute: enter “Leonardo” on Question 7. The key initially requires “da Vinci”. Accept “Leonardo” here to apply the same ruling to every frozen entry.</p><form id="rule-form"><label>Question<input name="number" type="number" min="1" max="10" value="7" required></label><label>Accepted variant<input name="variant" value="Leonardo" required maxlength="200"></label><button>Apply ruling to all entries</button></form><div id="flags"></div></section>';
    $('#slide-select').innerHTML=s.slides.map(x=>`<option value="${x.id}">${s.slides.indexOf(x)+1}. ${esc(x.title)} · ${x.role}</option>`).join('');
    const advance=delta=>safe(async()=>{const i=state.slides.findIndex(x=>x.id===state.slide.id);const target=state.slides[i+delta];if(target){await api('slide',{id:target.id,expected:state.slide.id});await poll();}});
    $('#next').onclick=advance(1);$('#previous').onclick=advance(-1);
    $('#go').onclick=safe(async()=>{await api('slide',{id:$('#slide-select').value});await poll();});
    $('#preview').onclick=safe(async()=>{const p=await api('slide',{id:$('#slide-select').value,preview:true});$('#preview-result').textContent='Preview only: '+p.preview.title;});
    $('#rule-form').onsubmit=safe(async e=>{e.preventDefault();const f=new FormData(e.target);await api('rule',{number:Number(f.get('number')),variant:f.get('variant')});notice('Ruling applied consistently to all frozen sheets.');await poll();});
  }
  $('#slide-meta').textContent=`SLIDE ${s.slides.findIndex(x=>x.id===s.slide.id)+1} / ${s.slides.length} · ${s.slide.role}`;
  $('#slide-title').textContent=s.slide.title;
  $('#slide-answer').textContent=s.slide.role==='answer_reveal'?s.reveals.find(r=>r.number===s.slide.number)?.answer||'':s.slide.role==='answers_open'?'All eligible sheets locked, pre-marked and delivered. Use your usual ~30 seconds of talk before Next. Writing is already closed.':'';
  $('#stats').textContent=`${s.entries} entries · ranked ${s.closed?'closed':'open'} · sheets ${s.locked?'locked':'open'} · lock transactions ${s.lockCount} · cut-off after Q${s.cutoff}`;
  $('#flags').innerHTML='<h3>Flags for review</h3>'+s.flags.map(f=>`<p>Question ${f.number}: ${esc(f.reason)}</p>`).join('');
}
async function poll() { if(busy||saving||pending.size||!credential)return; busy=true;try{const s=await api(presenter?'presenter':'state');if(saving||pending.size)return;state=s;presenter?renderPresenter(s):renderPlayer(s);}catch(e){notice(e.message);}finally{busy=false;} }
if(!presenter){
  const invite=new URLSearchParams(location.search).get('invite');if(invite)$('[name=invite]').value=invite;
  $('#join-form').onsubmit=safe(async e=>{e.preventDefault();const f=new FormData(e.target);const r=await api('join',Object.fromEntries(f));credential=r.credential;localStorage.setItem(credentialKey,credential);notice('Entry saved.');await poll();});
  const restore=document.createElement('form');restore.innerHTML='<details><summary>Restore an existing entry</summary><label>Private reconnect credential<input name="credential" required autocomplete="off"></label><button>Reconnect</button></details>';$('#join').append(restore);restore.onsubmit=safe(async e=>{e.preventDefault();credential=new FormData(e.target).get('credential');await api('state');localStorage.setItem(credentialKey,credential);await poll();});
}
poll();setInterval(poll,750);
