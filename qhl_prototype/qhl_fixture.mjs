// Server-only synthetic representation of reviewed HostDeck/slide output.
const rows = [
  ['Capital of France?', 'Paris', []],
  ['Surname of the playwright who wrote Hamlet?', 'Shakespeare', ['Shakespear']],
  ['How many sides does a hexagon have?', '6', ['six']],
  ['Which planet is known as the Red Planet?', 'Mars', []],
  ['Chemical symbol for gold?', 'Au', []],
  ['Largest ocean?', 'Pacific', ['Pacific Ocean']],
  ['Who painted the Mona Lisa? (surname)', 'da Vinci', ['Leonardo da Vinci']],
  ['Which sport uses a shuttlecock?', 'Badminton', []],
  ['Which country is home to Kyoto?', 'Japan', []],
  ['What is frozen water called?', 'Ice', []],
];
export const qhlRound = { id: 'qhl_round_general', title: 'The Saturday ten', questions: rows.map(([prompt, answer, variants], i) => ({ id: `qhl_question_${i + 1}`, number: i + 1, prompt, answer, variants })) };
export const qhlSlides = [
  { id: 'qhl_lobby', role: 'lobby', title: 'Welcome to QuizHub Live' },
  { id: 'qhl_round_open', role: 'round_open', roundId: qhlRound.id, title: qhlRound.title },
  ...qhlRound.questions.map(q => ({ id: `qhl_ask_${q.id}`, role: 'question', roundId: qhlRound.id, questionId: q.id, number: q.number, title: q.prompt })),
  { id: 'qhl_answers_open', role: 'answers_open', roundId: qhlRound.id, title: 'Pens down · sheets delivered' },
  ...qhlRound.questions.map(q => ({ id: `qhl_reveal_${q.id}`, role: 'answer_reveal', roundId: qhlRound.id, questionId: q.id, number: q.number, title: `Answer ${q.number}` })),
  { id: 'qhl_end', role: 'end', title: 'Round complete' },
];
