import test from 'node:test';
import assert from 'node:assert/strict';
import { QhlStore } from './qhl_store.mjs';
import { qhlServer } from './qhl_server.mjs';
const cue = (s,id) => s.slide({id});
const join = (s,name,mode='solo',invite) => s.join({name,mode,invite}).credential;
const save = (s,c,number,answer) => s.save(c,{number,answer,version:s.state(c).versions[number-1]});
test('one round: solo + remote team + reconnect + Q4 cutoff + atomic anonymous swap + consistent dispute',()=>{
 const s=new QhlStore(); const solo=join(s,'Solo'); const captain=join(s,'Team','team'); const invite=s.state(captain).invite; const mate=join(s,'Remote','solo',invite);
 assert.equal(s.state(mate).captain,false); assert.equal(s.entries.size,2);
 cue(s,'qhl_round_open');save(s,solo,2,'Shakespear');save(s,solo,7,'Leonardo');save(s,captain,7,'Leonardo');
 s.suggest(mate,{number:1,answer:'Paris'}); assert.equal(s.state(captain).suggestions[0].answer,'Paris');
 assert.throws(()=>save(s,mate,1,'Paris'),/captain/); save(s,captain,1,'Paris');
 assert.equal(s.state(solo).answers[1],'Shakespear'); // credential restores exact saved entry
 cue(s,'qhl_ask_qhl_question_3'); const third=join(s,'Before Q4');
 cue(s,'qhl_ask_qhl_question_4');assert.throws(()=>join(s,'Late'),/locked/);assert.throws(()=>join(s,'Late mate','solo',invite),/locked/);
 assert.equal(s.state(mate).answers[0],'Paris'); const late=join(s,'Time shifted','unranked');save(s,late,1,'any answer');
 cue(s,'qhl_ask_qhl_question_10');assert.equal(s.locked,false);
 cue(s,'qhl_answers_open');assert.equal(s.lockCount,1);
 const snapshot=[...s.entries.values()].map(e=>e.assigned);
 assert.equal(s.state(solo).ownMarks[1],1);assert.equal(s.state(solo).ownMarks[6],0);
 for(const c of [solo,captain,third]){const e=s.entry(c);assert.ok(e.assigned);assert.notEqual(e.assigned,e.id);assert.deepEqual(Object.keys(s.state(c).opponent).sort(),['answers','marks','review']);}
 assert.deepEqual(s.state(solo).reveals,[]);assert.equal(s.state(late).slide,undefined);assert.deepEqual(s.state(late).scoreboard,[]);
 assert.throws(()=>save(s,solo,1,'after lock'),/locked/);save(s,late,2,'still editable');
 s.slide({id:'qhl_round_open'});cue(s,'qhl_answers_open');s.slide({id:'qhl_reveal_qhl_question_1',preview:true});
 assert.equal(s.lockCount,1);assert.deepEqual([...s.entries.values()].map(e=>e.assigned),snapshot);assert.deepEqual(s.state(solo).reveals,[]);
 const before=s.state(solo).scoreboard;s.review(solo,{number:7,action:'flag',reason:'Accept Leonardo?'});assert.deepEqual(s.state(solo).scoreboard,before);
 s.rule({number:7,variant:'Leonardo'});assert.equal(s.state(solo).ownMarks[6],1);assert.equal(s.state(captain).ownMarks[6],1);
 cue(s,'qhl_reveal_qhl_question_1');assert.deepEqual(s.state(solo).reveals,[{number:1,answer:'Paris'}]);assert.deepEqual(s.state(late).reveals,[]);
});
test('single entrant fallback; custom cutoff; stale save and duplicate Next are safe',()=>{
 const s=new QhlStore(1);const c=join(s,'One');cue(s,'qhl_round_open');save(s,c,1,'Paris');
 assert.throws(()=>s.save(c,{number:1,answer:'stale',version:0}),/newer/);
 cue(s,'qhl_ask_qhl_question_2');assert.throws(()=>join(s,'No'),/locked/);
 cue(s,'qhl_answers_open');assert.equal(s.state(c).opponent,null);assert.equal(s.state(c).ownMarks[0],1);
 const z=new QhlStore(0);cue(z,'qhl_round_open');assert.throws(()=>join(z,'No'),/locked/);
 const n=new QhlStore();n.slide({id:'qhl_round_open',expected:'qhl_lobby'});assert.deepEqual(n.slide({id:'qhl_ask_qhl_question_1',expected:'qhl_lobby'}),{ignored:true});
});
test('HTTP sessions, lock race, unauthorized reads and mutations, unrevealed key, static boundary',async()=>{
 const {server,presenterToken}=qhlServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const call=async(path,credential,data,extra={})=>{const r=await fetch(base+'/qhl_api/'+path,{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json',...extra},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()};};
 try {
  const a=(await call('join','',{name:'Session A'})).body.credential;
  const b=(await call('join','',{name:'Session B',mode:'team'})).body.credential;
  const mate=(await call('join','',{name:'Remote',invite:(await call('state',b)).body.invite})).body.credential;
  assert.equal((await call('state',mate)).body.captain,false);
  assert.equal((await call('presenter',a)).status,403);
  assert.equal((await call('slide',a,{id:'qhl_answers_open'})).status,403);
  assert.equal((await call('rule',a,{number:1,variant:'anything'})).status,403);
  assert.equal((await call('state','invalid')).status,403);
  for(const route of ['sheet/other','answer-key','qhl_fixture.mjs','entries'])assert.equal((await call(route,a)).status,404);
  assert.equal((await fetch(base+'/qhl_fixture.mjs')).status,404);
  assert.equal((await call('join','',{name:'CSRF'},{Origin:'https://evil.invalid'})).status,403);
  await call('slide',presenterToken,{id:'qhl_round_open'});
  const [accepted,lock]=await Promise.all([call('save',a,{number:1,answer:'Paris',version:0}),call('slide',presenterToken,{id:'qhl_answers_open'})]);
  assert.equal(lock.status,200);const after=(await call('state',a)).body;
  assert.equal(after.answers[0],accepted.status===200?'Paris':'');
  assert.equal((await call('save',a,{number:1,answer:'late',version:after.versions[0]})).status,403);
  assert.equal(after.phase,'marking');assert.ok(after.opponent);assert.deepEqual(after.reveals,[]);
  const payload=JSON.stringify(after.opponent);assert.ok(!payload.includes('Session'));assert.ok(!payload.includes(a));assert.ok(!payload.includes(b));
  assert.ok(!JSON.stringify(after).includes('Shakespeare'));assert.ok(!JSON.stringify(after).includes('da Vinci'));
  const before=after.scoreboard;await call('review',a,{number:1,action:'flag',reason:'point please',score:100});assert.deepEqual((await call('state',a)).body.scoreboard,before);
  await call('slide',presenterToken,{id:'qhl_round_open'});await call('slide',presenterToken,{id:'qhl_answers_open'});assert.deepEqual((await call('state',a)).body.opponent, {...after.opponent,review:['flag',...Array(9).fill(null)]});
 } finally { await new Promise(r=>server.close(r)); }
});

test('player autosave serializes rapid edits and clears pending state after a lock rejection',async()=>{
 const { readFile }=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('./qhl_client.js',import.meta.url),'utf8');
 const elements=new Map();const calls=[];let locked=false;
 const context={pending:new Map(),queues:new Map(),saving:0,state:{versions:Array(10).fill(0),answers:Array(10).fill('')},Date,Promise,
  $:id=>{if(!elements.has(id))elements.set(id,{textContent:''});return elements.get(id);},notice:()=>{},
  api:async(action,data)=>{calls.push({...data});await new Promise(r=>setTimeout(r,2));if(locked)throw new Error('Sheet is locked');return {version:data.version+1,savedAt:new Date().toISOString()};}
 };
 runInNewContext(source.slice(source.indexOf('function queueSave('),source.indexOf('function playerShell(')),context);
 const first=context.queueSave(0,'P');const second=context.queueSave(0,'Paris');
 await first;assert.equal(context.pending.get(0),'Paris');await second;
 assert.deepEqual(calls.map(x=>x.version),[0,1]);assert.equal(context.state.answers[0],'Paris');assert.equal(context.pending.size,0);assert.equal(context.saving,0);
 locked=true;await context.queueSave(0,'too late');assert.equal(context.pending.size,0);assert.equal(context.saving,0);assert.match(elements.get('#saved-0').textContent,/Not saved/);assert.equal(context.state.answers[0],'Paris');
});
