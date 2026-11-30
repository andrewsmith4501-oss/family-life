// Modern life-sim layer: emotions (from moodlets), skills, jobs and school, wants and rewards, friendship and romance.
// Everything here is stored per person in state.life[id], so it follows them from house to house.
import { relType } from "./characters.js";

// ---------- Emotions ----------
// face = which face the 3D model makes (models.js setMood).
export const EMOTIONS = {
  fine:          { label: "Fine",          icon: "🙂", color: "#e8e8e8", face: "neutral" },
  happy:         { label: "Happy",         icon: "😊", color: "#2ecc71", face: "happy" },
  playful:       { label: "Playful",       icon: "😜", color: "#4dd0e1", face: "happy" },
  confident:     { label: "Confident",     icon: "😎", color: "#3d7bf2", face: "happy" },
  energized:     { label: "Energized",     icon: "⚡", color: "#ff9f1c", face: "happy" },
  inspired:      { label: "Inspired",      icon: "💡", color: "#7ad3ff", face: "happy" },
  focused:       { label: "Focused",       icon: "🧠", color: "#a66cff", face: "neutral" },
  flirty:        { label: "Flirty",        icon: "😘", color: "#ff6fb5", face: "happy" },
  bored:         { label: "Bored",         icon: "😑", color: "#9aa0a6", face: "neutral" },
  tense:         { label: "Stressed",      icon: "😣", color: "#f39c12", face: "annoyed" },
  angry:         { label: "Angry",         icon: "😠", color: "#e74c3c", face: "annoyed" },
  embarrassed:   { label: "Embarrassed",   icon: "😳", color: "#ff8a80", face: "sad" },
  uncomfortable: { label: "Uncomfortable", icon: "😖", color: "#b5a33a", face: "annoyed" },
  sad:           { label: "Sad",           icon: "😢", color: "#5d7fb8", face: "sad" },
};
const GOOD = new Set(["happy", "playful", "confident", "energized", "inspired", "focused", "flirty"]);
export const isGood = e => GOOD.has(e);

// Moodlets that come straight from needs, checked every tick.
function needMoodlets(needs) {
  const out = [];
  if (needs.hunger < 20) out.push({ label: "Starving", emotion: "uncomfortable", power: 2 });
  else if (needs.hunger < 35) out.push({ label: "Hungry", emotion: "uncomfortable", power: 1 });
  if (needs.energy < 15) out.push({ label: "Exhausted", emotion: "uncomfortable", power: 2 });
  else if (needs.energy < 30) out.push({ label: "Sleepy", emotion: "uncomfortable", power: 1 });
  if (needs.bladder < 25) out.push({ label: "Gotta go!", emotion: "uncomfortable", power: needs.bladder < 12 ? 2 : 1 });
  if (needs.hygiene < 25) out.push({ label: "Feeling grimy", emotion: "embarrassed", power: 1 });
  if (needs.fun < 25) out.push({ label: "Nothing to do", emotion: "bored", power: needs.fun < 12 ? 2 : 1 });
  if (needs.social < 25) out.push({ label: "Lonely", emotion: "sad", power: needs.social < 12 ? 2 : 1 });
  if (Object.values(needs).every(v => v > 80)) out.push({ label: "Feeling great", emotion: "happy", power: 1 });
  return out;
}

// What happens after each activity. power 1-3, mins = how long the feeling lasts (game minutes).
export const AFTER = {
  cook:    { label: "Home-cooked meal", emotion: "happy", power: 1, mins: 180 },
  grill:   { label: "Grill master", emotion: "happy", power: 1, mins: 180 },
  tv:      { label: "Good show", emotion: "happy", power: 1, mins: 120 },
  games:   { label: "Won a round", emotion: "playful", power: 1, mins: 120 },
  dance:   { label: "Got my groove on", emotion: "playful", power: 1, mins: 150 },
  music:   { label: "In the zone", emotion: "inspired", power: 1, mins: 180 },
  fish:    { label: "Calming fish tank", emotion: "happy", power: 1, mins: 90 },
  admire:  { label: "Holiday spirit", emotion: "happy", power: 2, mins: 240 },
  sleep:   { label: "Well rested", emotion: "energized", power: 1, mins: 240 },
  shower:  { label: "Fresh and clean", emotion: "confident", power: 1, mins: 180 },
  bath:    { label: "Relaxing bath", emotion: "happy", power: 1, mins: 180 },
  glam:    { label: "Looking good", emotion: "confident", power: 2, mins: 240 },
  outfit:  { label: "Fresh fit", emotion: "confident", power: 1, mins: 180 },
  clean:   { label: "Tidied up", emotion: "happy", power: 1, mins: 120 },
  pizza:   { label: "Pizza night!", emotion: "happy", power: 1, mins: 180 },
  presents:{ label: "Opened my presents!", emotion: "happy", power: 3, mins: 720 },
  soak:    { label: "Hot tub soak", emotion: "happy", power: 2, mins: 180 },
  play:    { label: "Playtime", emotion: "playful", power: 1, mins: 150 },
  browse:  { label: "Funny videos", emotion: "playful", power: 1, mins: 90 },
  read:    { label: "Good book", emotion: "focused", power: 1, mins: 150 },
  work:    { label: "Long workday", emotion: "tense", power: 1, mins: 120 },
  workout: { label: "Pumped up", emotion: "energized", power: 2, mins: 180 },
  homework:{ label: "Homework's done", emotion: "confident", power: 1, mins: 180 },
};

// What each social move does to feelings. [actor on success, target on success, actor on fail, target on fail]
const SOCIAL_FEEL = {
  chat:       [["Good conversation", "happy", 1], ["Good conversation", "happy", 1], ["Awkward moment", "embarrassed", 1], null],
  joke:       [["Made them laugh", "playful", 1], ["Had a laugh", "playful", 1], ["Joke flopped", "embarrassed", 1], null],
  compliment: [null, ["Got complimented", "confident", 1], ["Awkward moment", "embarrassed", 1], null],
  hug:        [["Nice hug", "happy", 1], ["Nice hug", "happy", 1], ["Hug denied", "embarrassed", 1], null],
  deep:       [["Heart-to-heart", "happy", 2], ["Heart-to-heart", "happy", 2], null, null],
  tickle:     [["Tickle fight", "playful", 1], ["Tickle fight", "playful", 1], null, ["Annoyed", "angry", 1]],
  blunt:      [["Kept it real", "confident", 1], null, null, ["That was rude", "angry", 1]],
  roast:      [["Roasted them", "playful", 1], ["Got roasted (it was funny)", "playful", 1], null, ["Got roasted", "angry", 1]],
  sideeye:    [["Said it with my eyes", "confident", 1], null, null, ["Side-eyed", "tense", 1]],
  flirt:      [["Flirted", "flirty", 1], ["Flirted with", "flirty", 1], ["Got shut down", "embarrassed", 1], null],
  kiss:       [["Sweet kiss", "flirty", 2], ["Sweet kiss", "flirty", 2], ["Not now, babe", "embarrassed", 1], null],
  love:       [["Said I love you", "happy", 2], ["Heard I love you", "happy", 2], null, null],
  vent:       [["Got it off my chest", "happy", 1], null, null, null],
  cheer:      [["Cheered them up", "happy", 1], ["Cheered up", "happy", 2], null, null],
};

export function addMoodlet(life, label, emotion, power = 1, mins = 180) {
  life.moodlets = (life.moodlets || []).filter(m => m.label !== label);
  life.moodlets.push({ label, emotion, power, left: mins });
  if (life.moodlets.length > 8) life.moodlets.shift();
}
export function socialFeelings(type, ok, actorLife, targetLife) {
  const f = SOCIAL_FEEL[type]; if (!f) return;
  const [a, t] = ok ? [f[0], f[1]] : [f[2], f[3]];
  if (a) addMoodlet(actorLife, a[0], a[1], a[2], 150);
  if (t) addMoodlet(targetLife, t[0], t[1], t[2], 150);
}
export function tickMoodlets(life, gmin) {
  for (const m of life.moodlets || []) m.left -= gmin;
  life.moodlets = (life.moodlets || []).filter(m => m.left > 0);
}
// Adds up every moodlet; the biggest emotion wins. Returns { emotion, level, list }.
export function emotionOf(life, needs, c) {
  const list = [...needMoodlets(needs), ...(life.moodlets || [])];
  const sum = {};
  for (const m of list) sum[m.emotion] = (sum[m.emotion] || 0) + m.power;
  let best = "fine", bv = 0;
  for (const [e, v] of Object.entries(sum)) if (v > bv || (v === bv && !isGood(best) && isGood(e))) { best = e; bv = v; }
  // Kourtanné's sass: when she's just "fine", she's a little extra
  if (best === "fine" && c?.traits.includes("sassy")) { best = "confident"; bv = 1; list.push({ label: "Too fabulous to be just fine", emotion: "confident", power: 1 }); }
  const level = bv >= 5 ? 3 : bv >= 3 ? 2 : 1;
  return { emotion: best, level, list };
}
export function emotionText(em) {
  const e = EMOTIONS[em.emotion];
  return (em.emotion === "fine" ? "" : em.level === 3 ? "Very, very " : em.level === 2 ? "Very " : "") + (em.level > 1 ? e.label.toLowerCase() : e.label);
}
// Emotions change how social moves land, like in modern life sims.
export function socialBonus(emotion, type) {
  const b = {
    confident: { chat: 0.1, compliment: 0.1, deep: 0.1, flirt: 0.1, blunt: 0.1 },
    playful:   { joke: 0.15, roast: 0.15, tickle: 0.1 },
    flirty:    { flirt: 0.2, kiss: 0.15, love: 0.1 },
    happy:     { chat: 0.05, hug: 0.1, deep: 0.05 },
    angry:     { roast: 0.1, blunt: 0.1, joke: -0.15, flirt: -0.2, hug: -0.15 },
    sad:       { deep: 0.1, joke: -0.1 },
    embarrassed: { flirt: -0.15, joke: -0.1 },
  }[emotion];
  return b?.[type] || 0;
}

// ---------- Skills ----------
export const SKILLS = {
  cooking:    { label: "Cooking",    icon: "🍳", from: ["cook", "grill"] },
  fitness:    { label: "Fitness",    icon: "💪", from: ["workout", "dance"] },
  charisma:   { label: "Charisma",   icon: "💬", from: ["chat", "compliment", "deep", "blunt", "flirt", "cheer"] },
  comedy:     { label: "Comedy",     icon: "🎤", from: ["joke", "roast", "tickle"] },
  creativity: { label: "Creativity", icon: "🎸", from: ["music", "play"] },
  logic:      { label: "Logic",      icon: "♟️", from: ["read", "homework"] },
  gaming:     { label: "Gaming",     icon: "🎮", from: ["games"] },
};
const SKILL_OF = Object.fromEntries(Object.entries(SKILLS).flatMap(([k, s]) => s.from.map(a => [a, k])));
export const skillFor = actionOrSocial => SKILL_OF[actionOrSocial];
const BOOST = { cooking: "happy", fitness: "energized", charisma: "confident", comedy: "playful", creativity: "inspired", logic: "focused", gaming: "playful" };
export const xpNeeded = lvl => 40 + lvl * 50;   // game minutes of practice for the next level
export const skillLevel = (life, k) => life.skills?.[k]?.lvl || 0;
// Returns the new level if they just leveled up.
export function practice(life, skill, mins, emotion) {
  if (!skill) return null;
  const s = (life.skills ||= {})[skill] ||= { lvl: 0, xp: 0 };
  if (s.lvl >= 10) return null;
  s.xp += mins * (BOOST[skill] === emotion ? 1.6 : 1);
  if (s.xp >= xpNeeded(s.lvl)) { s.xp -= xpNeeded(s.lvl); s.lvl++; return s.lvl; }
  return null;
}

// ---------- Jobs and school ----------
// days: 0 = Monday … 6 = Sunday
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const CAREERS = {
  culinary:  { label: "Culinary", icon: "👩🏾‍🍳", skill: "cooking", start: 14, end: 21, levels: ["Dishwasher", "Line cook", "Sous chef", "Head chef", "Celebrity chef"] },
  business:  { label: "Business", icon: "💼", skill: "charisma", start: 9, end: 17, levels: ["Intern", "Assistant", "Manager", "Director", "CEO"] },
  tech:      { label: "Tech", icon: "💻", skill: "logic", start: 9, end: 17, levels: ["Help desk", "Junior developer", "Developer", "Lead developer", "Tech founder"] },
  comedy:    { label: "Entertainment", icon: "🎤", skill: "comedy", start: 15, end: 22, levels: ["Open mic", "Opening act", "Headliner", "TV comedian", "Comedy legend"] },
  fitness:   { label: "Fitness", icon: "🏋🏾", skill: "fitness", start: 7, end: 15, levels: ["Gym trainee", "Personal trainer", "Coach", "Head coach", "Fitness star"] },
  music:     { label: "Music", icon: "🎶", skill: "creativity", start: 15, end: 22, levels: ["Street performer", "Session player", "Band member", "Recording artist", "Superstar"] },
};
export const PAY = [22, 34, 50, 72, 100];   // dollars per hour by level
export const SCHOOL = { start: 8, end: 15 };
export const GRADES = ["F", "D", "C", "B", "A"];
export const gradeOf = perf => GRADES[Math.min(4, Math.floor(perf / 20))];
export const goesToSchool = c => c.age === "child" || c.age === "teen";
export function shiftFor(c, life) {
  if (goesToSchool(c)) return { kind: "school", ...SCHOOL, label: "School" };
  if (life.job) { const k = CAREERS[life.job.track]; return { kind: "work", start: k.start, end: k.end, label: k.levels[life.job.level] }; }
  return null;
}
// After a shift: performance changes with mood, skill and (for kids) homework. Returns a summary.
export function endShift(c, life, emotion) {
  const sh = shiftFor(c, life); if (!sh) return null;
  const moodK = isGood(emotion) ? 1 : emotion === "fine" ? 0.4 : -0.6;
  if (sh.kind === "school") {
    const sc = life.school ||= { perf: 55 };
    sc.perf = Math.max(0, Math.min(100, sc.perf + 6 * moodK + (sc.homework ? 8 : -4)));
    sc.homework = false;
    return { kind: "school", grade: gradeOf(sc.perf), good: moodK > 0 };
  }
  const j = life.job, k = CAREERS[j.track];
  const pay = PAY[j.level] * (sh.end - sh.start);
  j.perf = Math.max(0, Math.min(100, j.perf + 12 * moodK + skillLevel(life, k.skill) * 1.5));
  let promoted = false;
  if (j.perf >= 100 && j.level < 4) { j.level++; j.perf = 25; promoted = true; }
  return { kind: "work", pay, promoted, title: k.levels[j.level], good: moodK > 0 };
}

// ---------- Wants ----------
// test(kind, detail, ctx) says whether something the person just did fulfills the want.
const WANTS = [
  { id: "cook", text: "Cook a meal", icon: "🍳", ok: c => c.age !== "child" && c.age !== "teen", hit: (k, d) => k === "action" && (d === "cook" || d === "grill") },
  { id: "tv", text: "Watch some TV", icon: "📺", hit: (k, d) => k === "action" && d === "tv" },
  { id: "games", text: "Play video games", icon: "🎮", hit: (k, d) => k === "action" && d === "games" },
  { id: "dance", text: "Dance it out", icon: "💃🏾", hit: (k, d) => k === "action" && d === "dance" },
  { id: "music", text: "Play some music", icon: "🎸", hit: (k, d) => k === "action" && d === "music" },
  { id: "read", text: "Read a book", icon: "📖", hit: (k, d) => k === "action" && d === "read" },
  { id: "workout", text: "Work out", icon: "💪", ok: c => c.age === "adult" || c.age === "elder", hit: (k, d) => k === "action" && d === "workout" },
  { id: "glam", text: "Get ready and look cute", icon: "💄", hit: (k, d) => k === "action" && d === "glam" },
  { id: "bath", text: "Take a long bath", icon: "🛁", hit: (k, d) => k === "action" && (d === "bath" || d === "soak") },
  { id: "play", text: "Play with toys", icon: "🧸", ok: c => c.age === "child" || c.age === "teen", hit: (k, d) => k === "action" && d === "play" },
  { id: "homework", text: "Finish homework", icon: "📝", ok: c => c.age === "child" || c.age === "teen", hit: (k, d) => k === "action" && d === "homework" },
  { id: "joke", text: "Make someone laugh", icon: "😂", hit: (k, d, x) => k === "social" && (d === "joke" || d === "roast") && x.ok },
  { id: "hug", text: "Give somebody a hug", icon: "🤗", hit: (k, d, x) => k === "social" && d === "hug" && x.ok },
  { id: "chat", text: "Catch up with someone", icon: "💬", hit: (k, d, x) => k === "social" && x.ok },
  { id: "roast", text: "Roast somebody", icon: "🔥", ok: c => c.traits.includes("sassy"), hit: (k, d, x) => k === "social" && d === "roast" && x.ok },
  { id: "real", text: "Tell it like it is", icon: "💯", ok: c => c.traits.includes("direct"), hit: (k, d, x) => k === "social" && d === "blunt" },
  { id: "romance", text: "Spend time with bae", icon: "💕", ok: (c, x) => x.hasPartner, hit: (k, d, x) => k === "social" && ["flirt", "kiss", "love"].includes(d) && x.ok },
  { id: "clean", text: "Clean up a mess", icon: "🧽", hit: (k, d) => k === "action" && d === "clean" },
  { id: "skill", text: "Level up a skill", icon: "⭐", hit: k => k === "levelup" },
  { id: "invite", text: "Have someone over", icon: "👋", ok: c => c.age !== "child", hit: k => k === "invite" },
  { id: "great", text: "Be in a great mood", icon: "😊", hit: (k, d) => k === "emotion" && ["happy", "confident", "playful", "energized", "inspired", "flirty"].includes(d) },
];
export const WANT_POINTS = 100;
export function fillWants(c, life, ctx) {
  life.wants ||= [];
  const pool = WANTS.filter(w => !w.ok || w.ok(c, ctx)).filter(w => !life.wants.includes(w.id));
  while (life.wants.length < 3 && pool.length) life.wants.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
}
export const wantInfo = id => WANTS.find(w => w.id === id);
// Returns the wants that just came true.
export function checkWants(life, kind, detail, extra = {}) {
  const done = (life.wants || []).filter(id => wantInfo(id)?.hit(kind, detail, extra));
  if (!done.length) return [];
  life.wants = life.wants.filter(id => !done.includes(id));
  life.points = (life.points || 0) + WANT_POINTS * done.length;
  addMoodlet(life, "Got what I wanted", "happy", 1, 180);
  return done.map(wantInfo);
}

// Rewards bought with want points.
export const REWARDS = [
  { id: "energy",  label: "Second wind",      note: "Fills Energy",                cost: 250 },
  { id: "clean",   label: "Fresh to death",   note: "Fills Hygiene",               cost: 250 },
  { id: "allneeds",label: "Perfect day",      note: "Fills every need",            cost: 700 },
  { id: "confident", label: "Main character energy", note: "Very confident for a while", cost: 400 },
  { id: "playful", label: "Silly mood",       note: "Very playful for a while",    cost: 300 },
  { id: "inspired",label: "Big ideas",        note: "Very inspired for a while",   cost: 300 },
  { id: "learn",   label: "Quick learner",    note: "+1 level in your best skill", cost: 900 },
];

// ---------- Friendship and romance ----------
export function friendLabel(v) {
  return v >= 85 ? "Best friends" : v >= 65 ? "Good friends" : v >= 45 ? "Friends" : v >= 25 ? "Acquaintances" : v >= 12 ? "Not getting along" : "Rivals";
}
export const isCouple = (a, b) => ["spouse", "engaged"].includes(relType(a, b));
export function romanceLabel(v) { return v >= 85 ? "Soulmates" : v >= 65 ? "In love" : v >= 40 ? "Sweethearts" : "Cooling off"; }
export function partnerOf(id, ids) { return ids.find(o => o !== id && isCouple(id, o)); }

export function lifeOf(state, id) {
  const l = (state.life ||= {})[id] ||= {};
  l.skills ||= {}; l.moodlets ||= []; l.wants ||= []; l.points ??= 0;
  return l;
}

// ---------- Aspirations (life goals) ----------
// Each has four milestones. A goal is one of:
//   on: "kind:detail|detail" + n  -> do it n times (social moves only count when they land)
//   skill: [skill, level] / friends: n (good friends) / job: level (0 = have a job) / grade: "A" / feel: emotion (very ...)
const G = (t, x) => ({ t, ...x });
export const ASPIRATIONS = {
  household: { label: "Heart of the Home", icon: "🏠", kids: false, steps: [
    [G("Cook 2 meals", { on: "action:cook|grill", n: 2 }), G("Give 3 hugs", { on: "social:hug", n: 3 })],
    [G("Have someone over", { on: "invite", n: 1 }), G("Reach Cooking 3", { skill: ["cooking", 3] })],
    [G("Have 3 good friends", { friends: 3 }), G("Have 3 heart-to-hearts", { on: "social:deep", n: 3 })],
    [G("Have 6 good friends", { friends: 6 }), G("Reach Cooking 6", { skill: ["cooking", 6] })]] },
  party: { label: "Life of the Party", icon: "🎉", kids: false, steps: [
    [G("Dance 2 times", { on: "action:dance", n: 2 }), G("Land 3 jokes", { on: "social:joke|roast", n: 3 })],
    [G("Have people over twice", { on: "invite", n: 2 }), G("Reach Comedy 3", { skill: ["comedy", 3] })],
    [G("Feel very playful", { feel: "playful" }), G("Have 5 good friends", { friends: 5 })],
    [G("Reach Comedy 6", { skill: ["comedy", 6] }), G("Have 8 good friends", { friends: 8 })]] },
  chef: { label: "Kitchen Legend", icon: "🍳", kids: false, steps: [
    [G("Cook 3 meals", { on: "action:cook", n: 3 }), G("Reach Cooking 2", { skill: ["cooking", 2] })],
    [G("Grill 2 times", { on: "action:grill", n: 2 }), G("Reach Cooking 4", { skill: ["cooking", 4] })],
    [G("Reach Cooking 7", { skill: ["cooking", 7] }), G("Have a job", { job: 0 })],
    [G("Reach Cooking 10", { skill: ["cooking", 10] }), G("Feel very happy", { feel: "happy" })]] },
  career: { label: "Boss Moves", icon: "💼", kids: false, steps: [
    [G("Get a job", { job: 0 }), G("Work 2 shifts", { on: "shift:work", n: 2 })],
    [G("Get promoted", { job: 1 }), G("Reach Charisma 3", { skill: ["charisma", 3] })],
    [G("Reach job level 4", { job: 3 }), G("Feel very confident", { feel: "confident" })],
    [G("Reach the top of a career", { job: 4 }), G("Reach Charisma 6", { skill: ["charisma", 6] })]] },
  fit: { label: "Fit & Fabulous", icon: "💪", kids: false, steps: [
    [G("Work out 3 times", { on: "action:workout", n: 3 }), G("Get ready 2 times", { on: "action:glam|outfit", n: 2 })],
    [G("Reach Fitness 3", { skill: ["fitness", 3] }), G("Feel very energized", { feel: "energized" })],
    [G("Reach Fitness 6", { skill: ["fitness", 6] }), G("Dance 3 times", { on: "action:dance", n: 3 })],
    [G("Reach Fitness 10", { skill: ["fitness", 10] }), G("Feel very confident", { feel: "confident" })]] },
  creative: { label: "Creative Soul", icon: "🎸", kids: false, steps: [
    [G("Play music 3 times", { on: "action:music", n: 3 }), G("Read 2 books", { on: "action:read", n: 2 })],
    [G("Reach Creativity 3", { skill: ["creativity", 3] }), G("Feel very inspired", { feel: "inspired" })],
    [G("Reach Creativity 6", { skill: ["creativity", 6] }), G("Reach Logic 3", { skill: ["logic", 3] })],
    [G("Reach Creativity 10", { skill: ["creativity", 10] }), G("Have 4 good friends", { friends: 4 })]] },
  main: { label: "Main Character", icon: "😎", kids: false, steps: [
    [G("Speak your mind 3 times", { on: "social:blunt|deep|compliment", n: 3 }), G("Get ready 2 times", { on: "action:glam|outfit", n: 2 })],
    [G("Land 3 roasts or jokes", { on: "social:roast|joke", n: 3 }), G("Feel very confident", { feel: "confident" })],
    [G("Reach Charisma 5", { skill: ["charisma", 5] }), G("Have 5 good friends", { friends: 5 })],
    [G("Reach Charisma 8", { skill: ["charisma", 8] }), G("Reach Comedy 5", { skill: ["comedy", 5] })]] },
  student: { label: "Straight-A Student", icon: "📚", kids: true, steps: [
    [G("Do homework 3 times", { on: "action:homework", n: 3 }), G("Read 2 books", { on: "action:read", n: 2 })],
    [G("Get a B in school", { grade: "B" }), G("Reach Logic 2", { skill: ["logic", 2] })],
    [G("Reach Logic 4", { skill: ["logic", 4] }), G("Go to school 5 days", { on: "shift:school", n: 5 })],
    [G("Get an A in school", { grade: "A" }), G("Reach Logic 6", { skill: ["logic", 6] })]] },
  butterfly: { label: "Social Butterfly", icon: "🦋", kids: true, steps: [
    [G("Chat 5 times", { on: "social:chat|compliment|joke", n: 5 }), G("Give 2 hugs", { on: "social:hug", n: 2 })],
    [G("Have 2 good friends", { friends: 2 }), G("Land 3 jokes", { on: "social:joke|tickle", n: 3 })],
    [G("Reach Charisma 3", { skill: ["charisma", 3] }), G("Feel very happy", { feel: "happy" })],
    [G("Have 5 good friends", { friends: 5 }), G("Reach Comedy 4", { skill: ["comedy", 4] })]] },
  artist: { label: "Creative Kid", icon: "🎨", kids: true, steps: [
    [G("Play with toys 3 times", { on: "action:play", n: 3 }), G("Dance 2 times", { on: "action:dance", n: 2 })],
    [G("Reach Creativity 2", { skill: ["creativity", 2] }), G("Play video games 2 times", { on: "action:games", n: 2 })],
    [G("Play music 3 times", { on: "action:music", n: 3 }), G("Feel very playful", { feel: "playful" })],
    [G("Reach Creativity 5", { skill: ["creativity", 5] }), G("Reach Gaming 4", { skill: ["gaming", 4] })]] },
};
const ASP_BY_TRAIT = { foodie: "chef", energetic: "fit", funny: "party", social: "party", playful: "party", loving: "household", wise: "household", loyal: "household", chill: "creative", homebody: "creative" };
const KID_BY_TRAIT = { social: "butterfly", funny: "butterfly", playful: "artist", energetic: "artist" };
export const aspirationsFor = c => Object.entries(ASPIRATIONS).filter(([, a]) => a.kids === goesToSchool(c));
export function defaultAspiration(c) {
  if (c.player) return "main";
  const map = goesToSchool(c) ? KID_BY_TRAIT : ASP_BY_TRAIT;
  for (const t of c.traits) if (map[t]) return map[t];
  return goesToSchool(c) ? "student" : "household";
}
export const MILESTONE_POINTS = 250, DREAM_POINTS = 1000;
function aspState(life, c, chosen) {
  const id = chosen && ASPIRATIONS[chosen] ? chosen : defaultAspiration(c);
  if (!life.asp || life.asp.id !== id) life.asp = { id, step: 0, c: {} };
  return life.asp;
}
export function goalDone(goal, a, ctx) {
  if (goal.on) return (a.c[goal.t] || 0) >= goal.n;
  if (goal.skill) return ctx.skill(goal.skill[0]) >= goal.skill[1];
  if (goal.friends) return ctx.friends >= goal.friends;
  if (goal.job !== undefined) return ctx.job !== null && ctx.job >= goal.job;
  if (goal.grade) return ctx.grade && GRADES.indexOf(ctx.grade) >= GRADES.indexOf(goal.grade);
  if (goal.feel) return !!a.c[goal.t];
  return false;
}
export function goalText(goal, a) { return goal.on && goal.n > 1 ? `${goal.t} (${Math.min(goal.n, a.c[goal.t] || 0)}/${goal.n})` : goal.t; }
// Count an event, then report a milestone or the whole dream when it's done.
// ctx: { skill(k), friends, job, grade }. Returns { milestone, done, asp } or null.
export function aspirationEvent(c, life, chosen, kind, detail, extra = {}, ctx) {
  const a = aspState(life, c, chosen), asp = ASPIRATIONS[a.id];
  if (a.step >= asp.steps.length) return null;
  for (const goal of asp.steps[a.step]) {
    if (goal.on) {
      const [k, ds] = goal.on.split(":");
      if (k === kind && (!ds || ds.split("|").includes(detail)) && (kind !== "social" || extra.ok)) a.c[goal.t] = (a.c[goal.t] || 0) + 1;
    }
    if (goal.feel && kind === "emotion" && detail === goal.feel) a.c[goal.t] = 1;
  }
  if (!asp.steps[a.step].every(g => goalDone(g, a, ctx))) return null;
  a.step++; a.c = {};
  const done = a.step >= asp.steps.length;
  life.points = (life.points || 0) + (done ? DREAM_POINTS : MILESTONE_POINTS);
  addMoodlet(life, done ? "Dream come true!" : "Milestone reached", done ? "happy" : "confident", done ? 3 : 2, done ? 1440 : 360);
  return { milestone: a.step, done, asp };
}
export const aspirationOf = (c, life, chosen) => { const a = aspState(life, c, chosen); return { a, asp: ASPIRATIONS[a.id] }; };
