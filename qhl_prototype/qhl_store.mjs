import { randomBytes, randomInt } from 'node:crypto';
import { qhlRound, qhlSlides } from './qhl_fixture.mjs';
const token = () => randomBytes(24).toString('hex');
const norm = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const fail = message => { throw Object.assign(new Error(message), { status: 403 }); };
export class QhlStore {
  constructor(cutoff = 3) {
    if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 10) throw new Error('QHL_CUTOFF must be 0–10');
    this.cutoff = cutoff; this.index = 0; this.highWater = 0; this.open = false; this.closed = false; this.locked = false;
    this.entries = new Map(); this.sessions = new Map(); this.invites = new Map(); this.revealed = new Set(); this.rulings = new Map(); this.lockCount = 0;
  }
  join({ name, mode = 'solo', invite }) {
    name = typeof name === 'string' ? name.trim().slice(0, 40) : '';
    if (!name) fail('Enter a name');
    if (!['solo', 'team', 'unranked'].includes(mode)) fail('Unknown mode');
    if (invite && mode === 'unranked') fail('Unranked sheets cannot join teams');
    if ((mode !== 'unranked' || invite) && this.closed) fail('Ranked entry and team rosters are locked. Choose unranked play.');
    let entry = invite ? this.entries.get(this.invites.get(invite)) : null;
    if (invite && !entry) fail('Invalid private invite');
    const credential = token();
    if (!entry) {
      entry = { id: token(), name, mode, captain: credential, answers: Array(10).fill(''), versions: Array(10).fill(0), members: [], suggestions: [], review: Array(10).fill(null), flags: [], marks: null, frozen: null, assigned: null };
      if (mode === 'team') { entry.invite = token(); this.invites.set(entry.invite, entry.id); }
      this.entries.set(entry.id, entry);
    }
    entry.members.push({ name, credential }); this.sessions.set(credential, entry.id);
    return { credential };
  }
  entry(credential) { const e = this.entries.get(this.sessions.get(credential)); if (!e) fail('Session missing. Join or restore your reconnect credential.'); return e; }
  mark(e) { e.marks = qhlRound.questions.map((q, i) => [q.answer, ...q.variants, ...(this.rulings.get(i) || [])].some(a => norm(a) === norm(e.frozen[i])) ? 1 : 0); }
  slide({ id, preview = false, expected }) {
    const index = qhlSlides.findIndex(s => s.id === id); if (index < 0) fail('Unknown slide ID');
    if (preview) return { preview: qhlSlides[index] };
    // Compare-and-set prevents two queued Next requests from skipping a cue.
    if (expected !== undefined && expected !== qhlSlides[this.index].id) return { ignored: true };
    this.index = index;
    if (index <= this.highWater) return { ignored: true };
    this.highWater = index;
    // Process every crossed cue so a presenter jump cannot bypass cutoff or lock.
    for (const s of qhlSlides.slice(0, index + 1)) {
      if (s.role === 'round_open') { this.open = true; if (this.cutoff === 0) this.closed = true; }
      if (s.role === 'question' && s.number > this.cutoff) this.closed = true;
      if (s.role === 'answers_open' && !this.locked) {
        this.closed = true; this.locked = true; this.lockCount++; this.lockedAt = new Date().toISOString();
        const eligible = [...this.entries.values()].filter(e => e.mode !== 'unranked');
        for (const e of eligible) { e.frozen = [...e.answers]; this.mark(e); }
        // Uniform shuffle, then one cyclic permutation: no self sheet, stable on replay.
        for (let i = eligible.length - 1; i > 0; i--) { const j = randomInt(i + 1); [eligible[i], eligible[j]] = [eligible[j], eligible[i]]; }
        if (eligible.length > 1) eligible.forEach((e, i) => { e.assigned = eligible[(i + 1) % eligible.length].id; });
      }
      if (s.role === 'answer_reveal') this.revealed.add(s.questionId);
    }
    return { ok: true };
  }
  save(credential, { number, answer, version }) {
    const e = this.entry(credential); const i = number - 1;
    if (!Number.isInteger(number) || i < 0 || i > 9 || typeof answer !== 'string' || answer.length > 200) fail('Invalid answer');
    if (e.mode !== 'unranked' && (!this.open || this.locked)) fail('Sheet is locked; this answer was not saved');
    if (e.captain !== credential) fail('Only the captain chooses official answers. Suggest instead.');
    if (version !== e.versions[i]) fail('A newer answer exists. Refresh state and retry.');
    e.answers[i] = answer; e.versions[i]++; return { ok: true, version: e.versions[i], savedAt: new Date().toISOString() };
  }
  suggest(credential, { number, answer }) {
    const e = this.entry(credential);
    if (e.mode !== 'team' || !this.open || this.locked || !Number.isInteger(number) || number < 1 || number > 10 || typeof answer !== 'string' || answer.length > 200) fail('Suggestion unavailable');
    e.suggestions.push({ number, answer, by: e.members.find(m => m.credential === credential).name }); e.suggestions = e.suggestions.slice(-50); return { ok: true };
  }
  review(credential, { number, action, reason }) {
    const e = this.entry(credential); if (!this.locked || !e.assigned || !['confirm', 'flag'].includes(action) || !Number.isInteger(number) || number < 1 || number > 10) fail('Review unavailable');
    e.review[number - 1] = action;
    if (action === 'flag') e.flags.push({ number, reason: String(reason || 'Please review').slice(0, 200) });
    return { ok: true }; // Deliberately no score mutation.
  }
  rule({ number, variant }) {
    if (!this.locked || !Number.isInteger(number) || number < 1 || number > 10 || typeof variant !== 'string' || !variant.trim() || variant.length > 200) fail('Invalid ruling');
    const i = number - 1; this.rulings.set(i, [...(this.rulings.get(i) || []), variant.trim()]);
    for (const e of this.entries.values()) if (e.frozen) this.mark(e);
    return { ok: true };
  }
  state(credential) {
    const e = this.entry(credential); const unranked = e.mode === 'unranked';
    const peer = e.assigned && this.entries.get(e.assigned);
    return {
      name: e.name, mode: e.mode, captain: e.captain === credential, members: e.members.map(m => m.name), invite: e.captain === credential && !this.closed ? e.invite : undefined,
      phase: unranked ? 'unranked' : this.locked ? 'marking' : this.open ? 'writing' : 'lobby', cutoff: this.cutoff, closed: this.closed,
      answers: e.answers, versions: e.versions, suggestions: e.suggestions, lockedAt: unranked ? undefined : this.lockedAt,
      // Unranked is deliberately detached from all live prompts, marks, reveals and scores.
      slide: unranked ? undefined : { ...qhlSlides[this.index] },
      reveals: unranked ? [] : qhlRound.questions.filter(q => this.revealed.has(q.id)).map(q => ({ number: q.number, answer: q.answer })),
      ownMarks: unranked ? null : e.marks,
      opponent: peer ? { answers: peer.frozen, marks: peer.marks, review: e.review } : null,
      scoreboard: unranked || !this.locked ? [] : [...this.entries.values()].filter(x => x.marks).map(x => ({ label: `Entry ${[...this.entries.keys()].indexOf(x.id) + 1}`, mode: x.mode, score: x.marks.reduce((a,b) => a+b,0), yours: x.id === e.id })).sort((a,b) => b.score-a.score),
    };
  }
  presenter() { return { slide: qhlSlides[this.index], slides: qhlSlides, locked: this.locked, closed: this.closed, cutoff: this.cutoff, lockCount: this.lockCount, entries: this.entries.size, flags: [...this.entries.values()].flatMap(e => e.flags.map(f => ({ ...f }))), reveals: qhlRound.questions.filter(q => this.revealed.has(q.id)).map(q => ({ number: q.number, answer: q.answer })) }; }
}
