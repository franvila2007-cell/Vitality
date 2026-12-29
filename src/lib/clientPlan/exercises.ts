// The exercises a client can pick from, and a few ready-made sessions. Only
// names and one line on how: never a weight, sets or reps, which they fill in
// themselves. Pure.
export type Exercise = { name: string; how: string; /** counted in seconds, not reps */ timed?: true };

const e = (name: string, how: string, timed?: true): Exercise => ({ name, how, ...(timed ? { timed } : {}) });
export const EXERCISES: { group: string; list: Exercise[] }[] = [
  { group: 'Legs and glutes', list: [
    e('Squat', 'Sit down between your hips, chest up, then push the floor away.'),
    e('Goblet squat', 'Hold one dumbbell at your chest and squat between your knees.'),
    e('Leg press', 'Lower slowly and keep your lower back on the pad.'),
    e('Romanian deadlift', 'Soft knees, push your hips back, weight close to your legs.'),
    e('Hip thrust', 'Shoulders on the bench, drive your hips up and squeeze at the top.'),
    e('Glute bridge', 'Lie on your back, feet flat, and lift your hips.'),
    e('Lunge', 'Step out, drop the back knee towards the floor, push back up.'),
    e('Split squat', 'One foot in front, one behind, and go straight down.'),
    e('Step-up', 'Whole foot on the step, then stand up tall without pushing off the back leg.'),
    e('Leg extension', 'Straighten your legs, pause, and lower slowly.'),
    e('Leg curl', 'Pull your heels in, pause, and let them back slowly.'),
    e('Calf raise', 'Up on your toes, pause at the top, and lower slowly.'),
    e('Bodyweight squat', 'Arms in front, sit back and down, then stand up tall.'),
  ] },
  { group: 'Chest', list: [
    e('Bench press', 'Feet flat, shoulder blades back, bar to the middle of your chest.'),
    e('Dumbbell press', 'Lower until your elbows are in line with your chest, then press.'),
    e('Incline press', 'The same press on a bench set to a slight slope.'),
    e('Chest press machine', 'Handles level with your chest, press without locking out hard.'),
    e('Chest fly', 'Soft elbows, open wide, and hug a big tree.'),
    e('Press-up', 'One straight line from head to heels. Hands on a bench makes it easier.'),
    e('Dip', 'Lower until your elbows bend to a right angle, then press up.'),
  ] },
  { group: 'Back', list: [
    e('Deadlift', 'Bar close, back flat, push the floor away and stand tall.'),
    e('Row', 'Back flat, pull your elbows to your hips.'),
    e('Seated row', 'Sit tall and pull to your stomach without leaning back.'),
    e('Dumbbell row', 'One hand on the bench, pull your elbow towards your hip.'),
    e('Lat pulldown', 'Pull the bar to the top of your chest, elbows down.'),
    e('Pull-up', 'Start from a hang and pull your chest to the bar.'),
    e('Back extension', 'Move from your hips and stop when your body is straight.'),
  ] },
  { group: 'Shoulders and arms', list: [
    e('Shoulder press', 'Ribs down, press overhead until your arms are straight.'),
    e('Side raise', 'Lift to shoulder height with soft elbows, lower slowly.'),
    e('Face pull', 'Pull the rope to your forehead, elbows high.'),
    e('Biceps curl', 'Keep your elbows still and lower slowly.'),
    e('Hammer curl', 'The same curl with your thumbs pointing up.'),
    e('Triceps pushdown', 'Elbows by your sides, push down until your arms are straight.'),
    e('Overhead triceps', 'Weight behind your head, elbows forward, and straighten your arms.'),
  ] },
  { group: 'Core', list: [
    e('Plank', 'Elbows under your shoulders, one straight line, keep breathing.', true),
    e('Side plank', 'Elbow under your shoulder, hips high.', true),
    e('Dead bug', 'Lower back on the floor, move the opposite arm and leg.'),
    e('Bird dog', 'On hands and knees, reach the opposite arm and leg.'),
    e('Cable crunch', 'Curl your ribs towards your hips.'),
    e('Hanging knee raise', 'Lift your knees without swinging.'),
    e('Wall sit', 'Back on the wall, thighs level, and hold.', true),
    e('Farmer’s carry', 'Heavy weights, stand tall, and walk.', true),
  ] },
];
const BY_NAME = new Map(EXERCISES.flatMap((g) => g.list).map((x) => [x.name.toLowerCase(), x]));
export const exercise = (name: string) => BY_NAME.get(name.trim().toLowerCase());
export const isTimed = (name: string) => !!exercise(name)?.timed;

/** Balanced sessions to start from. They can add, swap or take off anything. */
export const READY_SESSIONS: { name: string; about: string; lifts: string[] }[] = [
  { name: 'Full body', about: 'Everything in one session', lifts: ['Squat', 'Bench press', 'Seated row', 'Shoulder press', 'Plank'] },
  { name: 'Upper body', about: 'Chest, back and arms', lifts: ['Dumbbell press', 'Lat pulldown', 'Shoulder press', 'Seated row', 'Biceps curl', 'Triceps pushdown'] },
  { name: 'Lower body', about: 'Legs and glutes', lifts: ['Leg press', 'Romanian deadlift', 'Split squat', 'Leg curl', 'Calf raise'] },
  { name: 'Dumbbells only', about: 'Two dumbbells and a bench', lifts: ['Goblet squat', 'Dumbbell press', 'Dumbbell row', 'Romanian deadlift', 'Side raise'] },
  { name: 'At home, no kit', about: 'Just you and the floor', lifts: ['Bodyweight squat', 'Press-up', 'Glute bridge', 'Lunge', 'Plank'] },
];
