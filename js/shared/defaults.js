// Shared between the browser and the Node server.

export const WEEK = [
  { id: 'mo', name: 'Monday', short: 'Mo' },
  { id: 'tu', name: 'Tuesday', short: 'Tu' },
  { id: 'we', name: 'Wednesday', short: 'We' },
  { id: 'th', name: 'Thursday', short: 'Th' },
  { id: 'fr', name: 'Friday', short: 'Fr' },
  { id: 'sa', name: 'Saturday', short: 'Sa' },
  { id: 'su', name: 'Sunday', short: 'Su' },
];

let counter = 0;
export function uid(prefix = 'id') {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${counter.toString(36)}`;
}

export const DEFAULT_BREAKS = () => [
  { id: 'breakfast', name: 'Breakfast Time', icon: '🥐', color: '#ffe2c4', message: 'Yum! Breakfast fuels big ideas!' },
  { id: 'lunch', name: 'Lunch Time', icon: '🍱', color: '#ffd8e4', message: "Hooray! It's lunchtime!" },
  { id: 'snack', name: 'Snack Time', icon: '🍎', color: '#e2f6d3', message: 'Time to recharge those little brains!' },
];

export const DEFAULT_APPEARANCE = () => ({
  themeId: 'rainbow',
  customThemes: [],
  font: 'Fredoka',
  fontScale: 1,
  corner: 'round',
  cardStyle: 'soft',
  pattern: 'dots',
  mascot: 'buddy',
  decorations: true,
  dayDates: 'dd/mm',
});

export const DEFAULT_SETTINGS = () => ({
  timeFormat: '12',
  dateFormat: 'long',
  animations: true,
  autosave: true,
  showTeacher: true,
  showIcons: true,
  sound: true,
  volume: 0.5,
  soundStyle: 'theme',
  timeZone: 'auto',
});

/** The Class 3 C timetable from the reference sheet. */
export function defaultTimetable() {
  const subjects = [
    { id: 'sc', name: 'Science', abbr: 'Sc', icon: '🔬', color: '#c9f0c4', message: 'Science explorers, ready for discovery!' },
    { id: 'kread', name: 'Kyrgyz Reading', abbr: 'K read', icon: '📘', color: '#a9e3f7', message: "Story time! Let's read together!" },
    { id: 'math', name: 'Math', abbr: 'Math', icon: '🔢', color: '#d2f3c0', message: 'Math adventure begins!' },
    { id: 'pe', name: 'PE', abbr: 'PE', icon: '⚽', color: '#fff2a6', message: 'Time to move those wiggly bodies!' },
    { id: 'eng', name: 'English', abbr: 'Eng', icon: '📝', color: '#c4eed6', message: "Let's play with words!" },
    { id: 'ea', name: 'Ea', abbr: 'Ea', icon: '🧩', color: '#c3e2fb', message: 'Fun activities ahead!' },
    { id: 'rread', name: 'Russian Reading', abbr: 'R read', icon: '📕', color: '#f7bcbc', message: 'Open your books, little readers!' },
    { id: 'mus', name: 'Music', abbr: 'Mus', icon: '🎵', color: '#fff59c', message: 'La la la! Music time!' },
    { id: 'ict', name: 'ICT', abbr: 'ICT', icon: '💻', color: '#def6b9', message: 'Computer wizards, assemble!' },
    { id: 'rt', name: 'rt', abbr: 'rt', icon: '✂️', color: '#cde1fb', message: 'Creative hands at work!' },
    { id: 'rhythm', name: 'Rhythm', abbr: 'Rhythm', icon: '🥁', color: '#bdb6f7', message: 'Clap, stomp and dance along!' },
    { id: 'art', name: 'Art', abbr: 'Art', icon: '🎨', color: '#f8d3ec', message: 'Grab your brushes, little artists!' },
    { id: 'cm', name: 'CM', abbr: 'CM', icon: '🧠', color: '#d7dcfb', message: 'Brain power, activate!' },
  ];
  const teachers = [
    { id: 't_selena', name: 'Class Teacher', avatar: '👩‍🏫' },
    { id: 't_kanyshai', name: 'Reading Teacher', avatar: '📚' },
    { id: 't_aigul', name: 'PE Teacher', avatar: '🏃‍♀️' },
    { id: 't_begimai', name: 'Language Teacher', avatar: '📖' },
    { id: 't_nariste', name: 'Music Teacher', avatar: '🎤' },
    { id: 't_beksultan', name: 'ICT Teacher', avatar: '🖥️' },
    { id: 't_ma', name: 'Activities Teacher', avatar: '🌟' },
    { id: 't_aizada', name: 'Rhythm Teacher', avatar: '💃' },
    { id: 't_maria', name: 'Art Teacher', avatar: '🖌️' },
  ];
  const periods = [
    ['08:30', '09:00'], ['09:00', '09:30'], ['09:35', '10:20'], ['10:25', '11:10'],
    ['11:15', '12:00'], ['12:05', '12:50'], ['12:55', '13:40'], ['13:45', '14:30'],
    ['14:35', '15:20'], ['15:20', '15:35'], ['15:35', '16:20'], ['16:20', '16:35'],
  ].map(([start, end], i) => ({ id: `p${i + 1}`, label: String(i + 1), start, end }));
  // Break columns: one fixed block covering every day (from the empty columns on the reference sheet).
  periods[0].breakId = 'breakfast';
  periods[5].breakId = 'lunch';
  periods[9].breakId = 'snack';

  const blocks = [];
  let n = 0;
  const id = () => `b${++n}`;
  const L = (day, period, subjectId, teacherId, span = 1) =>
    blocks.push({ id: id(), day, start: period - 1, span, type: 'lesson', subjectId, teacherId: `t_${teacherId}` });
  const G = (day, period, groups) =>
    blocks.push({
      id: id(), day, start: period - 1, span: 1, type: 'lesson', subjectId: null, teacherId: null,
      groups: groups.map(([subjectId, teacherId], i) => ({ label: `Group ${i + 1}`, subjectId, teacherId: `t_${teacherId}` })),
    });
  // Monday
  L('mo', 2, 'sc', 'selena'); L('mo', 3, 'kread', 'kanyshai'); L('mo', 4, 'math', 'selena'); L('mo', 5, 'pe', 'aigul');
  L('mo', 7, 'eng', 'selena', 2); L('mo', 9, 'ea', 'ma'); L('mo', 11, 'ea', 'ma');
  // Tuesday
  L('tu', 2, 'rread', 'begimai'); L('tu', 3, 'math', 'selena'); L('tu', 4, 'sc', 'selena'); L('tu', 5, 'rread', 'begimai');
  L('tu', 7, 'mus', 'nariste'); G('tu', 8, [['ict', 'beksultan'], ['rt', 'ma']]); L('tu', 9, 'ea', 'ma'); L('tu', 11, 'ea', 'ma');
  // Wednesday
  L('we', 2, 'math', 'selena'); L('we', 3, 'rhythm', 'aizada'); L('we', 4, 'eng', 'selena', 2);
  L('we', 7, 'art', 'maria'); L('we', 8, 'kread', 'kanyshai'); L('we', 9, 'ea', 'ma'); L('we', 11, 'ea', 'ma');
  // Thursday
  L('th', 2, 'math', 'selena'); L('th', 3, 'eng', 'selena'); L('th', 4, 'pe', 'aigul'); L('th', 5, 'sc', 'selena');
  L('th', 7, 'eng', 'selena'); L('th', 8, 'kread', 'kanyshai'); L('th', 9, 'cm', 'ma'); L('th', 11, 'ea', 'ma');
  // Friday
  L('fr', 2, 'math', 'selena'); L('fr', 3, 'rread', 'begimai'); G('fr', 4, [['rt', 'ma'], ['ict', 'beksultan']]); L('fr', 5, 'eng', 'selena');
  L('fr', 7, 'art', 'maria'); L('fr', 8, 'eng', 'selena'); L('fr', 9, 'sc', 'selena');

  return {
    version: 2,
    className: '3 C',
    schoolName: '',
    logo: '🏫',
    days: WEEK.slice(0, 5).map((d) => ({ ...d })),
    periods,
    subjects,
    teachers,
    breakTypes: DEFAULT_BREAKS(),
    blocks,
    appearance: DEFAULT_APPEARANCE(),
    settings: DEFAULT_SETTINGS(),
  };
}

/** A clean starting point for a brand-new class. */
export function blankTimetable(className = 'New Class') {
  const periods = [];
  let t = 8 * 60 + 30;
  for (let i = 0; i < 8; i++) {
    const s = t, e = t + 40;
    periods.push({ id: `p${i + 1}`, label: String(i + 1), start: hhmm(s), end: hhmm(e) });
    t = e + 5;
  }
  return {
    ...defaultTimetable(),
    className,
    periods,
    subjects: [
      { id: 'math', name: 'Math', abbr: 'Math', icon: '🔢', color: '#d2f3c0', message: 'Math adventure begins!' },
      { id: 'eng', name: 'English', abbr: 'Eng', icon: '📝', color: '#c4eed6', message: "Let's play with words!" },
      { id: 'sc', name: 'Science', abbr: 'Sc', icon: '🔬', color: '#c9f0c4', message: 'Science explorers, ready for discovery!' },
      { id: 'read', name: 'Reading', abbr: 'Read', icon: '📚', color: '#a9e3f7', message: "Story time! Let's read together!" },
      { id: 'art', name: 'Art', abbr: 'Art', icon: '🎨', color: '#f8d3ec', message: 'Grab your brushes, little artists!' },
      { id: 'mus', name: 'Music', abbr: 'Mus', icon: '🎵', color: '#fff59c', message: 'La la la! Music time!' },
      { id: 'pe', name: 'PE', abbr: 'PE', icon: '⚽', color: '#fff2a6', message: 'Time to move those wiggly bodies!' },
    ],
    teachers: [{ id: uid('t'), name: 'Class Teacher', avatar: '👩‍🏫' }],
    blocks: [],
  };
}

function hhmm(m) {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
