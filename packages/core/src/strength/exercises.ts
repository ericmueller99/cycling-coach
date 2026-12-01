import type { StrengthEquipment } from '@cycling-coach/shared';

/**
 * The strength exercise catalog (DECISIONS #119): exercises that serve cyclists, each with its how-to.
 * The coach picks from it by id and sets the dose; the app shows the how-to, so the instructions are the
 * same every time and nobody has to trust a fresh write-up of how to deadlift.
 *
 * Ids are stored on calendar sessions: never rename or remove one. Add new ones freely.
 */

export const strengthPatterns = ['hinge', 'squat', 'single-leg', 'core', 'upper', 'lower-leg', 'power', 'mobility'] as const;
export type StrengthPattern = (typeof strengthPatterns)[number];

export const STRENGTH_PATTERN_LABEL: Record<StrengthPattern, string> = {
  hinge: 'Hip hinge',
  squat: 'Squat',
  'single-leg': 'Single-leg',
  core: 'Core',
  upper: 'Upper body & posture',
  'lower-leg': 'Lower leg',
  power: 'Power',
  mobility: 'Mobility',
};

export interface StrengthExerciseInfo {
  id: string;
  name: string;
  pattern: StrengthPattern;
  /** The least it needs: bodyweight < home (dumbbells, kettlebell, bands) < gym. */
  equipment: StrengthEquipment;
  /** `experienced`: not for someone new to lifting. */
  level: 'any' | 'experienced';
  /** What it works, and why a cyclist cares. Short: it's a line in the coach's list. */
  targets: string;
  howTo: readonly string[];
  cues: readonly string[];
}

export const STRENGTH_EXERCISES: readonly StrengthExerciseInfo[] = [
  // Hip hinge: glutes and hamstrings, the top of the pedal stroke, and a back that holds up on long rides.
  {
    id: 'romanian-deadlift',
    name: 'Romanian deadlift',
    pattern: 'hinge',
    equipment: 'home',
    level: 'any',
    targets: 'hamstrings, glutes, lower back: power and a resilient back',
    howTo: [
      'Stand tall, feet hip-width apart, holding dumbbells (or a barbell) in front of your thighs.',
      'Soften your knees slightly and keep that bend throughout.',
      'Push your hips back and let the weights slide down the front of your legs until you feel a strong stretch in your hamstrings, usually just below the knee.',
      'Drive your hips forward to stand tall again, squeezing your glutes at the top.',
    ],
    cues: ['Back flat, chest proud: hinge at the hips, not the spine', 'Weights stay close to your legs', "Stop where your back starts to round, however far that is"],
  },
  {
    id: 'single-leg-rdl',
    name: 'Single-leg Romanian deadlift',
    pattern: 'hinge',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'hamstrings, glutes, balance: one leg at a time, like pedalling',
    howTo: [
      'Stand on one leg with a slight bend in the knee. Hold a weight in the opposite hand, or nothing to start.',
      'Hinge forward at the hip while your free leg extends straight behind you, until your body and back leg are close to level with the floor.',
      'Keep your hips square to the floor, not opening towards the lifted leg.',
      'Squeeze the standing glute to return upright. Finish all reps, then switch legs.',
    ],
    cues: ['Body moves as one plank from head to back heel', 'Hips square', 'Touch a wall with one finger for balance if needed'],
  },
  {
    id: 'kettlebell-swing',
    name: 'Kettlebell swing',
    pattern: 'hinge',
    equipment: 'home',
    level: 'any',
    targets: 'glutes, hamstrings: hip power and the back of the chain',
    howTo: [
      'Stand with feet a bit wider than hip-width, the kettlebell on the floor a foot in front of you.',
      'Hinge to grip it with both hands, then hike it back between your legs like a football snap.',
      'Snap your hips forward hard so the bell floats up to about chest height. Your arms only guide it.',
      'Let it fall back between your legs, hinging at the hips to absorb it, and go straight into the next rep.',
    ],
    cues: ['It is a hinge, not a squat: hips back, shins nearly vertical', 'Power comes from the hips, not the arms', 'Stand tall and squeeze glutes at the top, no leaning back'],
  },
  {
    id: 'trap-bar-deadlift',
    name: 'Trap bar deadlift',
    pattern: 'hinge',
    equipment: 'gym',
    level: 'any',
    targets: 'glutes, quads, hamstrings, back: whole-leg force',
    howTo: [
      'Stand in the middle of the trap bar, feet hip-width apart, handles in line with the middle of your feet.',
      'Push your hips back and bend your knees to grip the handles, chest up and back flat.',
      'Brace your core, then push the floor away to stand up, hips and shoulders rising together.',
      'Stand tall, then lower the bar the same way under control.',
    ],
    cues: ['Brace before every rep: big breath, tight belly', 'Push through the whole foot', 'Hips and shoulders rise at the same rate'],
  },
  {
    id: 'hip-thrust',
    name: 'Hip thrust',
    pattern: 'hinge',
    equipment: 'home',
    level: 'any',
    targets: 'glutes: the main drivers of the downstroke',
    howTo: [
      'Sit on the floor with your upper back against a bench or sofa edge, a dumbbell or barbell resting across your hips.',
      'Plant your feet flat, about hip-width apart, knees bent.',
      'Drive through your heels to lift your hips until your thighs and torso are level, shins vertical at the top.',
      'Pause and squeeze your glutes, then lower under control.',
    ],
    cues: ['Chin tucked, ribs down: no arching your lower back', 'Push through the heels', 'Pause one second at the top'],
  },
  {
    id: 'glute-bridge',
    name: 'Glute bridge',
    pattern: 'hinge',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'glutes, hamstrings: wakes up hips that sit all day',
    howTo: [
      'Lie on your back, knees bent, feet flat on the floor hip-width apart, arms by your sides.',
      'Press through your heels and lift your hips until your body is a straight line from shoulders to knees.',
      'Squeeze your glutes hard at the top for a second.',
      'Lower slowly back to the floor.',
    ],
    cues: ['Squeeze glutes, not your lower back', 'Ribs stay down', 'Knees stay in line with your feet'],
  },
  {
    id: 'single-leg-glute-bridge',
    name: 'Single-leg glute bridge',
    pattern: 'hinge',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'glutes, hip stability: one side at a time',
    howTo: [
      'Lie on your back with knees bent, then lift one foot and straighten that leg, or hug that knee to your chest.',
      'Press through the planted heel to lift your hips into a straight line.',
      'Keep your hips level, not dropping towards the lifted side.',
      'Lower slowly. Finish all reps, then switch sides.',
    ],
    cues: ['Hips level', 'Drive through the heel', 'Slow on the way down'],
  },

  // Squat: quads and glutes, force through the downstroke.
  {
    id: 'goblet-squat',
    name: 'Goblet squat',
    pattern: 'squat',
    equipment: 'home',
    level: 'any',
    targets: 'quads, glutes, core: force through the downstroke',
    howTo: [
      'Hold a dumbbell or kettlebell vertically against your chest, elbows pointing down.',
      'Stand with feet shoulder-width apart, toes turned out slightly.',
      'Sit down between your heels, keeping your chest up, until your thighs are at least level with the floor, or as deep as you can keep your back flat.',
      'Drive through your whole foot to stand back up.',
    ],
    cues: ['Knees track over your toes', 'Chest up, weight stays tight to your body', 'Heels stay down'],
  },
  {
    id: 'back-squat',
    name: 'Back squat',
    pattern: 'squat',
    equipment: 'gym',
    level: 'experienced',
    targets: 'quads, glutes: heavy leg strength for sprints and climbs',
    howTo: [
      'Set the bar in a rack at about armpit height. Step under it so it rests across your upper back, not your neck.',
      'Lift it off the rack, take two steps back, and set your feet shoulder-width apart, toes out slightly.',
      'Brace your core, then sit down and back until your hip crease is at or just below your knees.',
      'Drive up through your whole foot, keeping your chest up. Use the rack safety bars.',
    ],
    cues: ['Brace before you descend', 'Knees out over your toes', 'Same speed down every rep: no bouncing'],
  },
  {
    id: 'bodyweight-squat',
    name: 'Bodyweight squat',
    pattern: 'squat',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes: the basic squat pattern',
    howTo: [
      'Stand with feet shoulder-width apart, toes turned out slightly, arms out in front for balance.',
      'Sit your hips down and back as if onto a low chair, keeping your chest up.',
      'Go as low as you can with heels down and back flat.',
      'Drive through your feet to stand up tall.',
    ],
    cues: ['Knees follow your toes', 'Heels down', 'Slow down, steady up'],
  },
  {
    id: 'box-squat',
    name: 'Box squat',
    pattern: 'squat',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes: a controlled squat with a set depth',
    howTo: [
      'Stand in front of a box, bench or chair whose seat is about knee height. Hold a weight at your chest if you have one.',
      'Sit back slowly until you lightly touch the box, without relaxing onto it.',
      'Keep your tension and chest up, then drive through your feet to stand.',
    ],
    cues: ['Touch, do not sit and rest', 'Shins stay fairly vertical', 'Stand up tall at the top'],
  },
  {
    id: 'leg-press',
    name: 'Leg press',
    pattern: 'squat',
    equipment: 'gym',
    level: 'any',
    targets: 'quads, glutes: heavy leg work without loading the back',
    howTo: [
      'Sit in the machine with your back and head against the pad, feet hip-width apart in the middle of the platform.',
      'Release the safety handles and lower the platform until your knees are bent to about 90 degrees.',
      'Press the platform away through your whole foot, stopping just short of locking your knees.',
      'Re-engage the safety handles when you finish.',
    ],
    cues: ['Lower back stays on the pad', 'Do not lock your knees', 'Knees in line with your feet'],
  },
  {
    id: 'wall-sit',
    name: 'Wall sit',
    pattern: 'squat',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads: holding force, like a long seated climb',
    howTo: [
      'Stand with your back flat against a wall, feet about two feet in front of you, hip-width apart.',
      'Slide down until your knees are bent to about 90 degrees, thighs level with the floor.',
      'Hold, breathing steadily, for the set time.',
      'Slide back up the wall to finish.',
    ],
    cues: ['Knees above ankles, not past your toes', 'Back flat on the wall', 'Breathe: no holding your breath'],
  },

  // Single-leg: each leg works alone on the bike, and imbalances show up there.
  {
    id: 'bulgarian-split-squat',
    name: 'Bulgarian split squat',
    pattern: 'single-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes, balance: single-leg strength, evens out sides',
    howTo: [
      'Stand about two feet in front of a bench or chair, facing away. Rest the top of one foot on it behind you.',
      'Hold dumbbells at your sides if you use weight.',
      'Lower straight down until your back knee nearly touches the floor and your front thigh is about level.',
      'Drive through your front foot to stand. Finish all reps, then switch legs.',
    ],
    cues: ['Most of your weight on the front foot', 'Front knee tracks over your toes', 'Torso tall, or a slight forward lean for more glute'],
  },
  {
    id: 'split-squat',
    name: 'Split squat',
    pattern: 'single-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes: the easier start to single-leg work',
    howTo: [
      'Take a long stride forward so you stand in a split stance, back heel raised.',
      'Lower straight down until your back knee nearly touches the floor.',
      'Push through your front foot to rise, staying in the split stance.',
      'Finish all reps, then switch legs.',
    ],
    cues: ['Straight down and up, like an elevator', 'Front knee over your toes', 'Torso tall'],
  },
  {
    id: 'step-up',
    name: 'Step-up',
    pattern: 'single-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes: like a big pedal stroke under load',
    howTo: [
      'Stand facing a sturdy box, bench or step about knee height. Hold dumbbells at your sides if you use weight.',
      'Place one whole foot on the box.',
      'Drive through that foot to stand up on the box, without pushing off the back foot.',
      'Step down slowly with the trailing leg. Finish all reps, then switch legs.',
    ],
    cues: ['The top leg does all the work', 'Knee tracks over your toes', 'Slow on the way down'],
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    pattern: 'single-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'quads, glutes, balance: kinder on the knees than a forward lunge',
    howTo: [
      'Stand tall, feet hip-width apart, holding dumbbells at your sides if you use weight.',
      'Step one foot back and lower until both knees are bent to about 90 degrees, back knee just above the floor.',
      'Push through your front foot to return to standing.',
      'Alternate legs, or finish one side first.',
    ],
    cues: ['Front heel stays down', 'Torso tall', 'Controlled step back, no crashing down'],
  },
  {
    id: 'lateral-lunge',
    name: 'Lateral lunge',
    pattern: 'single-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'adductors, glutes: side-to-side strength the bike never trains',
    howTo: [
      'Stand with feet together. Take a wide step out to one side.',
      'Sit your hips back over the stepping leg, bending that knee, while the other leg stays straight.',
      'Push off the bent leg to return to standing.',
      'Alternate sides, or finish one side first.',
    ],
    cues: ['Both feet point forward', 'Hips go back, chest up', 'Feel the stretch in the straight leg'],
  },

  // Core: a stable platform to pedal from, and a back that copes with hours in the drops.
  {
    id: 'dead-bug',
    name: 'Dead bug',
    pattern: 'core',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'deep core: a stable trunk while the legs move',
    howTo: [
      'Lie on your back, arms pointing at the ceiling, knees bent to 90 degrees above your hips.',
      'Press your lower back gently into the floor.',
      'Slowly lower one arm overhead and the opposite leg towards the floor, stopping before your back lifts.',
      'Return and repeat on the other side.',
    ],
    cues: ['Lower back stays pressed down', 'Move slowly and breathe out as you extend', 'Smaller range beats an arched back'],
  },
  {
    id: 'plank',
    name: 'Plank',
    pattern: 'core',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'core: holds your position on the bike',
    howTo: [
      'Rest on your forearms, elbows under your shoulders, legs straight behind you on your toes.',
      'Lift your body into a straight line from head to heels.',
      'Squeeze your glutes and brace your belly, and hold for the set time.',
    ],
    cues: ['No sagging hips or high bottom', 'Squeeze glutes', 'Breathe steadily'],
  },
  {
    id: 'side-plank',
    name: 'Side plank',
    pattern: 'core',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'obliques, hip abductors: side-to-side stability',
    howTo: [
      'Lie on your side, propped on your forearm with your elbow under your shoulder, legs stacked.',
      'Lift your hips so your body is a straight line from head to feet.',
      'Hold for the set time, then switch sides.',
      'Easier: bend your knees and pivot from them.',
    ],
    cues: ['Hips high, in line with your body', 'Shoulder away from your ear', 'Do not roll forward'],
  },
  {
    id: 'bird-dog',
    name: 'Bird dog',
    pattern: 'core',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'lower back, glutes, core: back health for long rides',
    howTo: [
      'Start on hands and knees, hands under shoulders, knees under hips.',
      'Slowly reach one arm forward and the opposite leg back until both are in line with your body.',
      'Pause for two seconds, then return under control.',
      'Alternate sides.',
    ],
    cues: ['Keep your hips level: imagine a glass of water on your back', 'Reach long, not high', 'Slow and controlled'],
  },
  {
    id: 'pallof-press',
    name: 'Pallof press',
    pattern: 'core',
    equipment: 'home',
    level: 'any',
    targets: 'anti-rotation core: a steady torso when you sprint or climb out of the saddle',
    howTo: [
      'Anchor a resistance band (or cable) at chest height. Stand side-on to it, holding the handle at your chest with both hands.',
      'Step away until the band is taut, feet shoulder-width apart, knees soft.',
      'Press your hands straight out in front of your chest and hold for two seconds, resisting the pull to turn.',
      'Bring your hands back to your chest. Finish all reps, then face the other way.',
    ],
    cues: ['Do not let the band turn you', 'Hips and shoulders square', 'Brace as if about to be pushed'],
  },
  {
    id: 'suitcase-carry',
    name: 'Suitcase carry',
    pattern: 'core',
    equipment: 'home',
    level: 'any',
    targets: 'obliques, grip, posture: stability under load',
    howTo: [
      'Pick up a heavy dumbbell or kettlebell in one hand, like a suitcase.',
      'Stand tall and walk slowly for the set distance or time, without leaning towards the weight.',
      'Put it down, switch hands, and walk back.',
    ],
    cues: ['Stand perfectly upright', 'Shoulders level', 'Short, steady steps'],
  },

  // Upper body and posture: shoulders, upper back and arms that hold the bars and fight the hunch.
  {
    id: 'dumbbell-row',
    name: 'One-arm dumbbell row',
    pattern: 'upper',
    equipment: 'home',
    level: 'any',
    targets: 'upper back, lats: posture and pulling on the bars',
    howTo: [
      'Put one hand and the same-side knee on a bench, or hinge forward with one hand on a sturdy surface.',
      'Hold a dumbbell in the other hand, arm hanging straight, back flat.',
      'Pull the dumbbell up towards your hip, leading with your elbow.',
      'Lower it slowly. Finish all reps, then switch sides.',
    ],
    cues: ['Pull to your hip, not your shoulder', 'Back flat, no twisting', 'Squeeze your shoulder blade back'],
  },
  {
    id: 'inverted-row',
    name: 'Inverted row',
    pattern: 'upper',
    equipment: 'home',
    level: 'any',
    targets: 'upper back, biceps: posture with bodyweight',
    howTo: [
      'Lie under a bar set at waist height (a rack, a smith machine, or a very sturdy table edge) and grip it with hands shoulder-width apart.',
      'With heels on the floor and body straight, pull your chest up to the bar.',
      'Lower slowly until your arms are straight.',
      'Easier: bend your knees and put your feet flat.',
    ],
    cues: ['Body stays rigid like a plank', 'Squeeze shoulder blades together at the top', 'Only use a surface that cannot tip'],
  },
  {
    id: 'push-up',
    name: 'Push-up',
    pattern: 'upper',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'chest, shoulders, triceps, core: holds you up on the bars',
    howTo: [
      'Place your hands slightly wider than your shoulders, body in a straight line on your toes.',
      'Lower your chest towards the floor, elbows angled about 45 degrees from your body.',
      'Push back up until your arms are straight.',
      'Easier: hands on a bench or wall, or knees down.',
    ],
    cues: ['Body in one straight line', 'Elbows back at 45 degrees, not flared out', 'Full range you can control'],
  },
  {
    id: 'band-pull-apart',
    name: 'Band pull-apart',
    pattern: 'upper',
    equipment: 'home',
    level: 'any',
    targets: 'rear shoulders, upper back: counters the riding hunch',
    howTo: [
      'Hold a light resistance band in front of your chest with straight arms, hands shoulder-width apart.',
      'Pull the band apart by moving your hands out to the sides until it touches your chest.',
      'Return slowly to the start.',
    ],
    cues: ['Squeeze shoulder blades together', 'Shoulders down, away from your ears', 'Arms stay nearly straight'],
  },
  {
    id: 'face-pull',
    name: 'Face pull',
    pattern: 'upper',
    equipment: 'home',
    level: 'any',
    targets: 'rear shoulders, rotator cuff: healthy shoulders and posture',
    howTo: [
      'Anchor a band or set a cable with a rope at about face height. Grip it with both hands, palms facing down.',
      'Step back until it is taut.',
      'Pull towards your face, splitting your hands apart so they finish beside your ears, elbows high.',
      'Return slowly.',
    ],
    cues: ['Elbows high and wide', 'Finish with your hands by your ears', 'Light weight, full control'],
  },
  {
    id: 'prone-ytw',
    name: 'Prone Y-T-W raise',
    pattern: 'upper',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'upper back, shoulder blades: posture with no equipment',
    howTo: [
      'Lie face down, forehead on a folded towel, arms on the floor overhead in a Y shape, thumbs up.',
      'Lift your arms a few inches by squeezing your shoulder blades, hold two seconds, and lower. That is one Y.',
      'Move your arms straight out to the sides (T) and repeat, then bend your elbows into a W and repeat.',
      'One Y, one T and one W make one rep.',
    ],
    cues: ['Small lifts: it is your upper back working, not your neck', 'Shoulders down, away from your ears', 'Thumbs point up'],
  },

  // Lower leg: calves and shins that cope with stomping and with walking off the bike.
  {
    id: 'calf-raise',
    name: 'Calf raise',
    pattern: 'lower-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'calves, Achilles: ankle strength and stiffness',
    howTo: [
      'Stand with the balls of your feet on the edge of a step, heels hanging off, holding something for balance.',
      'Rise up onto your toes as high as you can.',
      'Lower slowly until your heels are below the step.',
      'Harder: one leg at a time, or hold a dumbbell.',
    ],
    cues: ['All the way up, all the way down', 'Slow on the way down', 'Knees straight but not locked'],
  },
  {
    id: 'tibialis-raise',
    name: 'Tibialis raise',
    pattern: 'lower-leg',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'shins: balances the calves and protects the knees',
    howTo: [
      'Stand with your back and bottom against a wall, heels about a foot in front of you.',
      'Keeping your legs straight, lift your toes and the front of your feet as high as you can.',
      'Lower slowly, without letting your toes slap down.',
    ],
    cues: ['Heels stay on the floor', 'Lift the toes high', 'Further from the wall is harder'],
  },

  // Power: for experienced lifters, in small doses, fresh.
  {
    id: 'box-jump',
    name: 'Box jump',
    pattern: 'power',
    equipment: 'bodyweight',
    level: 'experienced',
    targets: 'leg power: rate of force for sprints and attacks',
    howTo: [
      'Stand facing a sturdy box or platform of a height you can land on comfortably.',
      'Swing your arms back, dip into a quarter squat, then jump explosively onto the box.',
      'Land softly in a half squat with your whole foot on the box, then stand tall.',
      'Step down, do not jump down. Rest fully between reps.',
    ],
    cues: ['Land softly and quietly', 'Knees out over your toes on landing', 'Quality over quantity: stop when jumps get slower'],
  },
  {
    id: 'squat-jump',
    name: 'Squat jump',
    pattern: 'power',
    equipment: 'bodyweight',
    level: 'experienced',
    targets: 'leg power: explosive extension',
    howTo: [
      'Stand with feet shoulder-width apart.',
      'Dip into a quarter to half squat, swinging your arms back.',
      'Jump straight up as high as you can, arms driving up.',
      'Land softly back into the dip, reset, and go again.',
    ],
    cues: ['Land softly, knees bent', 'Reset between reps', 'Every rep is maximal'],
  },

  // Mobility: what the bike tightens.
  {
    id: 'hip-flexor-stretch',
    name: 'Half-kneeling hip flexor stretch',
    pattern: 'mobility',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'hip flexors: opens hips that are shortened on the bike',
    howTo: [
      'Kneel on one knee (on a cushion), the other foot flat in front of you, both knees at about 90 degrees.',
      'Tuck your pelvis under by squeezing the glute of the kneeling leg.',
      'Shift gently forward until you feel a stretch at the front of the kneeling hip.',
      'Hold for the set time, breathing slowly, then switch sides.',
    ],
    cues: ['Squeeze the back glute: that is what makes the stretch work', 'Torso tall, no arching', 'A gentle stretch, never pain'],
  },
  {
    id: 'thoracic-rotation',
    name: 'Open book rotation',
    pattern: 'mobility',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'upper back rotation: undoes the stiffness of the riding position',
    howTo: [
      'Lie on your side, knees bent to 90 degrees and stacked, arms straight out in front of you, palms together.',
      'Keeping your knees together on the floor, open your top arm up and over to the other side, following your hand with your eyes.',
      'Let your upper back rotate as far as is comfortable, pause and breathe.',
      'Return slowly. Finish all reps, then switch sides.',
    ],
    cues: ['Knees stay together and down', 'Rotate through your upper back, not your lower back', 'Breathe out as you open'],
  },
  {
    id: 'hip-90-90',
    name: '90/90 hip switch',
    pattern: 'mobility',
    equipment: 'bodyweight',
    level: 'any',
    targets: 'hip rotation: mobility in both directions',
    howTo: [
      'Sit on the floor with both knees bent to 90 degrees, one leg in front of you and one to the side.',
      'Sit tall, using your hands behind you for support if needed.',
      'Lift both knees and rotate them over to the other side, so the legs swap positions.',
      'Move slowly side to side for the set reps.',
    ],
    cues: ['Sit tall', 'Move slowly and smoothly', 'Use your hands for support at first'],
  },
];

const BY_ID = new Map(STRENGTH_EXERCISES.map((e) => [e.id, e]));

export function exerciseById(id: string): StrengthExerciseInfo | undefined {
  return BY_ID.get(id);
}
