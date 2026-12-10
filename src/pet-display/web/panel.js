import { mountScene, treats, weatherNames } from './scene.js';

function moodText(scene) {
  if (scene.mood < 4) return scene.pet === 'hedgehog' ? 'Sleepy hedgehog' : 'Sleepy piglet';
  if (scene.weather < 4) return 'Waiting for clearer skies';
  return 'Exploring the grove';
}

export function scatterTreats(ids) {
  let size = 42;
  let slots;
  do {
    const spacing = size * 1.14;
    slots = [];
    for (let y = 330; y <= 428; y += spacing) {
      for (let x = size / 2 + 6; x + size / 2 <= 714; x += spacing) {
        const clearOfHut = y - size >= 373 || x + size / 2 <= 130 || x - size / 2 >= 361;
        const clearOfPet = y - size >= 374 || x + size / 2 <= 328 || x - size / 2 >= 486;
        if (clearOfHut && clearOfPet) slots.push([x, y]);
      }
    }
    if (slots.length >= ids.length) break;
    size *= 0.8;
  } while (true);

  const occupied = new Set();
  return ids.map(id => {
    let hash = 0;
    for (const character of id) hash = (Math.imul(hash, 31) + character.codePointAt(0)) >>> 0;
    let slot = hash % slots.length;
    while (occupied.has(slot)) slot = (slot + 1) % slots.length;
    occupied.add(slot);
    const [x, y] = slots[slot];
    const jitterX = ((hash >>> 8) % 7 - 3) * size / 50;
    const jitterY = ((hash >>> 16) % 7 - 3) * size / 50;
    return { id, index: hash % treats.length, x: x + jitterX, y: y + jitterY, size };
  });
}

export function createPetPanel(main, readScene) {
  let rewardName;
  let rewardAnimation;
  let treatScope;
  let visibleTime = 0;
  let rewardDates;
  let groundTreats = [];
  const earnedQueue = [];

  function readTreats(scene) {
    if (scene.treatScope !== treatScope) {
      treatScope = scene.treatScope;
      visibleTime = 0;
      rewardDates = undefined;
      groundTreats = [];
      earnedQueue.length = 0;
    }
    if (scene.treats !== rewardDates) {
      rewardDates = scene.treats;
      const ids = [...(rewardDates ?? [])].filter(([, date]) => date === scene.date).map(([id]) => id);
      groundTreats = scatterTreats(ids);
    }
    return groundTreats;
  }

  const feeding = {
    ground(scene) {
      return readTreats(scene).filter(treat => !earnedQueue.some(earned => earned.id === treat.id));
    },
    nextEarned() {
      return earnedQueue[0];
    },
    finishEarned(treat) {
      if (earnedQueue[0] === treat) earnedQueue.shift();
    },
    choose(elapsed, available) {
      visibleTime += elapsed;
      if (visibleTime < 60_000) return;
      visibleTime -= 60_000;
      if (Math.random() < 0.5) return available[Math.floor(Math.random() * available.length)];
    },
  };

  function render(previousCanvas) {
    const scene = readScene();
    main.querySelector('#weather').textContent = (scene.night ? '☾ ' : '☀ ') + weatherNames[scene.weather - 1];
    main.querySelector('#pet-state').textContent = rewardName || moodText(scene);
    if (previousCanvas) main.querySelector('canvas').replaceWith(previousCanvas);
    main.querySelector('canvas').setAttribute('aria-label',
      'An animated ' + (scene.pet === 'hedgehog' ? 'hedgehog' : 'piglet') + ' beside its hut in a meadow');
    if (!previousCanvas) rewardAnimation = mountScene(main.querySelector('canvas'), readScene, feeding, announceTreat, () => {
      rewardName = '';
      const status = main.querySelector('#pet-state');
      if (status) status.textContent = moodText(readScene());
    });
  }

  function announceTreat(index) {
    const status = main.querySelector('#pet-state');
    if (!status) return;
    rewardName = 'Enjoying ' + treats[index].name.toLowerCase();
    status.textContent = rewardName;
  }

  function play(index) {
    rewardAnimation?.(index);
  }

  function playEarned(id) {
    const treat = readTreats(readScene()).find(treat => treat.id === id);
    if (treat) earnedQueue.push(treat);
  }

  return { render, play, playEarned, reset() { rewardName = ''; } };
}
