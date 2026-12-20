// Crop the transparent padding so each treat can sit at the same ground anchor.
export const treats = [
  { name: 'Ramen', file: 'ramen.png', bounds: [276, 371, 671, 600] },
  { name: 'Strawberry cheesecake', file: 'cheesecake.png', bounds: [322, 326, 608, 599] },
  { name: 'Chocolate mousse', file: 'chocolate-mousse.png', bounds: [331, 314, 587, 645] },
  { name: 'Pumpkin soup', file: 'pumpkin-soup.png', bounds: [294, 244, 652, 742] },
  { name: 'Soft tofu stew', file: 'soft-tofu-stew.png', bounds: [276, 396, 694, 558] },
  { name: 'Shortbread cookie', file: 'shortbread-cookie.png', bounds: [265, 326, 700, 628] },
  { name: 'Ice cream', file: 'icecream.png', bounds: [378, 246, 483, 786] },
  { name: 'Meat skewers', file: 'meat-skewers.png', bounds: [263, 294, 754, 678] },
  { name: 'Chocolate truffles', file: 'chocolate-truffles.png', bounds: [306, 377, 647, 574] },
  { name: 'Braised short rib', file: 'shortrib.png', bounds: [280, 376, 677, 527] },
];
export const weatherNames = ['Thunderstorm', 'Heavy rain', 'Light rain', 'Overcast', 'Clearing skies', 'Sunny', 'Radiant skies'];
const overlayLevels = [6, 5, 4, 3, 2, 1, 0];
const weatherOverlays = new Map();

export function weatherOverlayFile(level, night) {
  const available = overlayLevels.find(candidate => candidate < level);
  if (available === 0) return 'weather-level0-day.png';
  if (available === 1) return 'weather-level1.png';
  return available === undefined ? undefined : 'weather-level' + available + '-' + (night ? 'night' : 'day') + '.png';
}

const skies = ['#414966', '#626d86', '#8194a7', '#b5c9d1', '#aad9ec', '#91d8ec', '#8ddfee'];
// Houses are ordered left to right across the top row, then the bottom row.
const housingFrames = [
  [27, 102, 373, 331], [415, 100, 361, 333], [786, 94, 375, 337], [1166, 88, 409, 345],
  [52, 509, 446, 391], [517, 501, 491, 406], [1027, 481, 552, 428],
];
let housingSprite;
const animal = { x: 407, y: 366, food: [79, 1] };
const petCell = { width: 448, height: 320, anchorX: 216, anchorY: 310 };
const walkFrameCount = 6;
const pets = {
  pig: { file: 'pig-sprites.png', scale: 0.36, walkScale: 0.40,
    activities: { file: 'pig-activities.png', scale: 0.54, anchorsX: [163, 155, 143, 139], groundY: [274, 274, 243, 257] } },
  hedgehog: { file: 'hedgehog-sprites.png', scale: 0.66, walkScale: 0.61,
    activities: { file: 'hedgehog-activities.png', scale: 0.50, anchorsX: [157, 154, 147, 148], groundY: [289, 280, 256, 271] } },
};
export const petNames = { pig: 'Pig', hedgehog: 'Hedgehog' };
const walkFrameMs = 165;
const walkDuration = walkFrameCount * walkFrameMs * 5;
const restDuration = 1800;
const walkDistance = 100;
const moodRestMs = [46000, 38000, 31000, 25000, 20000, 15500, 11500];
const activityRows = { sniff: 0, hop: 1, stretch: 2, splash: 3 };
const activityFrameMs = 340;
const activityCooldownMs = 15000;
const puddleDurationMs = 6500;

function walkPose(time) {
  const legDuration = restDuration + walkDuration;
  const returning = Math.floor(time / legDuration) % 2 === 1;
  const elapsed = time % legDuration - restDuration;
  const progress = Math.max(0, elapsed / walkDuration);
  return {
    x: animal.x + walkDistance * (returning ? 1 - progress : progress),
    facing: returning ? -1 : 1,
    frame: elapsed < 0 ? undefined : Math.floor(elapsed / walkFrameMs) % walkFrameCount,
  };
}

function petPose({ mood, night }, time, rewardAge) {
  if (rewardAge !== undefined) {
    if (!time) return [2, 1];
    if (rewardAge < 400) return [6, 0];
    return Math.floor(rewardAge / 180) % 2 ? [2, 1] : [5, 0];
  }
  if (night && mood <= 2) return [3, 1];
  if (mood < 4 && time % 6900 > 5720) return [1, 1];
  if (mood >= 4 && time % 4300 > 4135) return [0, 1];
  return [mood - 1, 0];
}

const petSprites = new Map();
const treatSprites = new Map();

function loadSprite(file) {
  const sprite = new Image();
  sprite.src = new URL('./assets/' + file, import.meta.url).href;
  return sprite;
}

function treatSprite(index) {
  if (!treatSprites.has(index)) treatSprites.set(index, loadSprite('treats/' + treats[index].file));
  return treatSprites.get(index);
}

function weatherSprite(file) {
  if (!weatherOverlays.has(file)) weatherOverlays.set(file, loadSprite('weather/' + file));
  return weatherOverlays.get(file);
}

export function mountScene(canvas, readState, feeding, onEat, onFinish) {
  const ctx = canvas.getContext('2d');
  treatSprite(0);
  housingSprite ??= loadSprite('housing/housing.png');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let reward;
  let meal;
  let inView = false;
  const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; });
  observer.observe(canvas);
  let walkTime = 0;
  let activity;
  let puddle;
  let activityCooldown = 0;
  let pendingStretch = false;
  let wasSleeping = false;
  let activityPet;
  let previousFrame;
  const oval = (x, y, rx, ry, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  function line(points, color, width = 2, fill = false) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }
  function landscape({ weather, night }) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 440);
    gradient.addColorStop(0, night ? '#24324f' : skies[weather - 1]);
    gradient.addColorStop(1, night ? '#728091' : '#f8e4b9');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 720, 440);
    if (night) {
      oval(588, 85, 38, 38, '#e5e2c3');
      for (let i = 0; i < 36; i++) oval((i * 131 + 27) % 720, 18 + (i * 59) % 172, 1.4, 1.4, '#e5e2c3');
    }
    oval(120, 284, 330, 101, night ? '#526666' : '#819d86');
    oval(616, 280, 370, 111, night ? '#4a6561' : '#a2b695');
    oval(432, 312, 460, 93, night ? '#536957' : '#bac893');
    ctx.fillStyle = night ? '#435746' : '#a6ba7c';
    ctx.fillRect(0, 333, 720, 107);
    oval(337, 368, 185, 37, night ? '#7c7a68' : '#d8c593');
    for (let i = 0; i < 51; i++) {
      const x = (i * 157 + 21) % 720;
      const y = 290 + i * 29 % 145;
      if (x > 157 && x < 520 && y < 396) continue;
      line([[x - 5, y - 6], [x, y], [x + 4, y - 8]], night ? '#778968' : '#7d9b65', 2);
      if (i % 4 === 0) oval(x + 4, y - 10, 3, 3, i % 3 ? '#f9ebbc' : '#edaf99');
    }
  }

  function hut(level) {
    if (!housingSprite.naturalWidth) return;
    const [sx, sy, width, height] = housingFrames[level - 1];
    const scale = Math.min(270 / width, 220 / height);
    const drawnWidth = width * scale;
    const drawnHeight = height * scale;
    const anchorX = 224;
    const groundY = 377;
    oval(anchorX, groundY - 3, drawnWidth * 0.46, 8, '#62503b52');
    ctx.drawImage(housingSprite, sx, sy, width, height,
      anchorX - drawnWidth / 2, groundY - drawnHeight, drawnWidth, drawnHeight);
  }

  function drawPet(state, art, sprite, time, pose, eating, rewardAge) {
    if (!sprite.naturalWidth) return;
    const { x, y = animal.y, facing, frame } = pose;
    const walking = frame !== undefined;
    const [column, row] = walking ? [frame, 2] : petPose(state, time, rewardAge);
    const { width, height, anchorX, anchorY } = petCell;
    const scale = walking ? art.walkScale : art.scale;
    const phase = time / (state.mood < 4 ? 560 : 380);
    const verticalScale = walking ? scale : scale * (1 + Math.sin(phase) * 0.01);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    if (!walking && state.pet === 'pig') oval(0, -2, 47, 6, '#62503b52');
    ctx.drawImage(sprite, column * width, row * height, width, height,
      -anchorX * scale, -anchorY * verticalScale, width * scale, height * verticalScale);
    if (eating) food(...animal.food, eating);
    ctx.restore();
  }

  function drawActivity(sprite, art, pose, activity) {
    const row = activityRows[activity.name];
    const column = Math.floor(activity.age / activityFrameMs);
    const width = Math.floor(sprite.naturalWidth / 4);
    const height = Math.floor(sprite.naturalHeight / 4);
    const { scale, anchorsX, groundY } = art;
    ctx.save();
    ctx.translate(pose.x, animal.y);
    ctx.scale(pose.facing, 1);
    ctx.drawImage(sprite, column * width, row * height, width, height,
      -anchorsX[column] * scale, -groundY[row] * scale, width * scale, height * scale);
    ctx.restore();
  }
  function food(x, y, { index, sprite }, size = 56) {
    if (!sprite.naturalWidth) return;
    const [sx, sy, width, height] = treats[index].bounds;
    const scale = size / Math.max(width, height);
    ctx.drawImage(sprite, sx, sy, width, height, x - width * scale / 2, y - height * scale,
      width * scale, height * scale);
  }
  function stormFrame(sprite, frame, x, y, width, height) {
    if (!sprite.naturalWidth) return;
    const frameWidth = Math.floor(sprite.naturalWidth / 2);
    const frameHeight = Math.floor(sprite.naturalHeight / 2);
    ctx.drawImage(sprite, frame % 2 * frameWidth, Math.floor(frame / 2) * frameHeight,
      frameWidth, frameHeight, x, y, width, height);
  }
  function draw(time) {
    if (!canvas.isConnected) {
      observer.disconnect();
      return;
    }
    const t = reduced.matches ? 0 : time;
    const state = readState();
    const art = pets[state.pet] ?? pets.pig;
    if (!petSprites.has(art.file)) petSprites.set(art.file, loadSprite('pet/' + art.file));
    const sprite = petSprites.get(art.file);
    const activityArt = art.activities;
    if (activityArt && !petSprites.has(activityArt.file)) {
      petSprites.set(activityArt.file, loadSprite('pet/' + activityArt.file));
    }
    const activitySprite = activityArt && petSprites.get(activityArt.file);
    if (activityPet !== state.pet) {
      activityPet = state.pet;
      activity = undefined;
      pendingStretch = false;
      wasSleeping = false;
    }
    // Refresh the queue for this profile and date before choosing an animation.
    let groundTreats = feeding.ground(state);
    if (reward?.earned && reward.earned !== feeding.nextEarned()) {
      reward = undefined;
      onFinish();
    }
    if (reward?.start !== undefined && time - reward.start > 3200) {
      if (reward.earned) {
        feeding.finishEarned(reward.earned);
        groundTreats = feeding.ground(state);
      }
      reward = undefined;
      onFinish();
    }
    const earned = feeding.nextEarned();
    if (earned && !reward?.earned) {
      meal = undefined;
      reward = { index: earned.index, sprite: treatSprite(earned.index), earned };
    }
    if (reward?.sprite.complete && reward.start === undefined) {
      reward.start = time;
      onEat(reward.index);
    }
    const elapsed = !document.hidden && inView && previousFrame !== undefined ? Math.min(time - previousFrame, 100) : 0;
    previousFrame = time;
    if (puddle) {
      puddle.remaining -= elapsed;
      if (puddle.remaining <= 0) puddle = undefined;
    }
    if (meal && (meal.scope !== state.treatScope || !groundTreats.some(treat => treat.id === meal.treat.id))) {
      if (meal.age >= meal.travel) onFinish();
      meal = undefined;
    }
    const treat = groundTreats.length && elapsed ? feeding.choose(elapsed, groundTreats) : undefined;
    if (!reward && !meal && treat) {
      const x = walkPose(walkTime).x;
      const facing = treat.x < 160 ? -1 : 1;
      const destination = treat.x - facing * animal.food[0];
      meal = { treat, x, destination, facing, age: 0, scope: state.treatScope,
        travel: reduced.matches ? 0 : Math.max(350, Math.hypot(destination - x, treat.y - animal.y) * 16) };
    }
    let eating = reward?.start !== undefined ? reward : undefined;
    let rewardAge = eating ? time - eating.start : undefined;
    let pose = walkPose(walkTime);
    const sleeping = state.night && state.mood <= 2;
    const canRoam = !reduced.matches && !sleeping && !reward && !meal;
    activityCooldown = Math.max(0, activityCooldown - elapsed);
    if (!canRoam) activity = undefined;
    if (sleeping || reduced.matches) pendingStretch = false;
    if (canRoam && wasSleeping) pendingStretch = true;
    if (canRoam && pendingStretch && !activityCooldown && activitySprite?.naturalWidth) {
      activity = { name: 'stretch', age: 0 };
      activityCooldown = activityCooldownMs;
      pendingStretch = false;
    }
    wasSleeping = sleeping;
    if (meal) {
      meal.age += elapsed;
      if (meal.age < meal.travel) {
        const progress = meal.age / meal.travel;
        pose = { x: meal.x + (meal.destination - meal.x) * progress,
          y: animal.y + (meal.treat.y - animal.y) * progress,
          facing: meal.destination < meal.x ? -1 : 1,
          frame: Math.floor(meal.age / walkFrameMs) % walkFrameCount };
      } else {
        rewardAge = meal.age - meal.travel;
        if (!meal.eating && rewardAge < 3200) {
          meal.eating = true;
          onEat(meal.treat.index);
        }
        pose = { x: meal.destination, y: meal.treat.y, facing: meal.facing };
        if (rewardAge >= 3200) {
          const progress = reduced.matches ? 1 : Math.min(1, (rewardAge - 3200) / meal.travel);
          pose = { x: meal.destination + (meal.x - meal.destination) * progress,
            y: meal.treat.y + (animal.y - meal.treat.y) * progress,
            facing: meal.x < meal.destination ? -1 : 1,
            frame: progress < 1 ? Math.floor(meal.age / walkFrameMs) % walkFrameCount : undefined };
          rewardAge = undefined;
          if (meal.eating) {
            meal.eating = false;
            onFinish();
          }
          if (progress === 1) meal = undefined;
        }
      }
    } else if (canRoam) {
      if (activity) {
        activity.age += elapsed;
        if (activity.age >= 4 * activityFrameMs) {
          if (activity.name === 'splash') {
            puddle = { x: pose.x + pose.facing * 5, remaining: puddleDurationMs };
          }
          activity = undefined;
        }
      } else {
        const legDuration = restDuration + walkDuration;
        const leg = Math.floor(walkTime / legDuration);
        const phase = walkTime % legDuration;
        const pace = phase < restDuration ? restDuration / moodRestMs[state.mood - 1] : 1;
        walkTime += elapsed * pace;
        if (!activityCooldown && activitySprite?.naturalWidth &&
          phase < restDuration * 0.75 && phase + elapsed * pace >= restDuration * 0.75) {
          const name = leg % 2 === 0 ? 'sniff' : (state.weather <= 3 ? 'splash' : 'hop');
          activity = { name, age: 0 };
          activityCooldown = activityCooldownMs;
        }
        pose = walkPose(walkTime);
      }
    } else {
      pose.frame = undefined;
    }
    landscape(state);
    const overlayFile = weatherOverlayFile(state.weather, state.night);
    if (overlayFile) {
      const overlay = weatherSprite(overlayFile);
      if (overlay.naturalWidth) ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
    }
    hut(state.hut);
    if (puddle) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, puddle.remaining / 1500);
      oval(puddle.x, animal.y - 3, 54, 10, '#537f93');
      oval(puddle.x, animal.y - 5, 50, 7, '#78b3ce');
      oval(puddle.x - 8, animal.y - 6, 27, 2, '#9fc9db');
      ctx.restore();
    }
    for (const treat of groundTreats) {
      food(treat.x, treat.y, { ...treat, sprite: treatSprite(treat.index) }, treat.size);
    }
    if (activity) drawActivity(activitySprite, activityArt, pose, activity);
    else drawPet(state, art, sprite, t, pose, eating, rewardAge);
    if (state.weather === 1 || state.weather === 2) {
      const rain = weatherSprite('weather-level' + (state.weather - 1) + '-rain-animation.png');
      ctx.save();
      ctx.globalAlpha = state.weather === 1 ? 0.8 : 0.55;
      stormFrame(rain, Math.floor(t / 140) % 4, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      const strikeAge = t % 7500 - 2100;
      if (state.weather === 1 && !reduced.matches && strikeAge >= 0 && strikeAge < 640) {
        const thunder = weatherSprite('weather-level0-thunder-animation.png');
        ctx.save();
        ctx.globalAlpha = 0.65 * Math.sin(Math.PI * strikeAge / 640);
        stormFrame(thunder, Math.floor(strikeAge / 160), 155, 0, 410, 230);
        ctx.restore();
      }
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
