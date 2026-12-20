// Little on-screen games for the islands: arm wrestling (timing) and the crab races.
// Each takes over the screen for a few seconds and resolves a promise with the result.
// Keys and taps both work, so they play the same on a phone.
import { CRABS } from '../data/pastimes';
import { audio } from './audio';
import { isTouch } from './mobile';

const CSS = `
.pt-wrap { position: fixed; inset: 0; z-index: 45; display: flex; align-items: center; justify-content: center; background: rgba(8,10,14,0.55); font-family: system-ui, sans-serif; color: #f6ecd6; }
.pt-box { width: min(560px, 92vw); padding: 18px 22px 20px; border-radius: 14px; background: rgba(28,24,20,0.94); box-shadow: 0 16px 40px rgba(0,0,0,0.5); text-align: center; }
.pt-box h2 { margin: 0 0 4px; font: italic 600 24px Georgia, serif; }
.pt-box .sub { margin: 0 0 14px; opacity: 0.8; font-size: 14px; }
.pt-gauge { position: relative; height: 34px; border-radius: 17px; background: #3a3128; overflow: hidden; }
.pt-zone { position: absolute; top: 0; bottom: 0; background: rgba(110,200,110,0.75); }
.pt-needle { position: absolute; top: -4px; bottom: -4px; width: 6px; margin-left: -3px; background: #fff; border-radius: 3px; box-shadow: 0 0 8px #fff; }
.pt-score { display: flex; justify-content: space-between; margin: 12px 4px 0; font: 600 15px system-ui; }
.pt-pips span { display: inline-block; width: 14px; height: 14px; margin: 0 3px; border-radius: 7px; background: #4a4036; }
.pt-pips span.you { background: #6cc86c; }
.pt-pips span.them { background: #d0503a; }
.pt-btn { margin-top: 16px; padding: 14px 34px; border: 0; border-radius: 30px; background: #b8452e; color: #fff; font: 700 18px system-ui; letter-spacing: 1px; }
.pt-msg { min-height: 22px; margin-top: 10px; font: italic 600 16px Georgia, serif; color: #f0cf7a; }
.pt-track { position: relative; margin: 6px 0; height: 40px; border-radius: 8px; background: linear-gradient(90deg, #d9c48e, #e8d7a8); }
.pt-track .lane { position: absolute; left: 8px; top: 3px; font: 600 11px system-ui; color: #5a4628; }
.pt-track .finish { position: absolute; right: 26px; top: 0; bottom: 0; width: 4px; background: repeating-linear-gradient(#222 0 6px, #fff 6px 12px); }
.pt-crab { position: absolute; top: 6px; font-size: 26px; line-height: 28px; transition: none; }
.pt-crab.mine::after { content: '★'; position: absolute; left: 30px; top: -2px; font-size: 14px; color: #fff; }
`;

function shell(title: string, sub: string): { wrap: HTMLElement; box: HTMLElement } {
  if (!document.getElementById('pt-css')) {
    const st = document.createElement('style');
    st.id = 'pt-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const wrap = document.createElement('div');
  wrap.className = 'pt-wrap';
  const box = document.createElement('div');
  box.className = 'pt-box';
  box.innerHTML = `<h2>${title}</h2><p class="sub">${sub}</p>`;
  wrap.append(box);
  document.body.append(wrap);
  return { wrap, box };
}

/**
 * Arm wrestling: a needle sweeps a gauge; pull (Space, or tap PULL) while it's in the
 * green. Each good pull is a point to you, each miss a point to them; first to three.
 * The needle quickens as the bout goes on.
 */
export function armWrestle(opponent: string): Promise<boolean> {
  return new Promise((resolve) => {
    const { wrap, box } = shell(`Arm-wrestling ${opponent}`, isTouch ? 'Tap PULL when the needle is in the green. First to three.' : 'Press Space (or tap PULL) when the needle is in the green. First to three.');
    box.insertAdjacentHTML(
      'beforeend',
      `<div class="pt-gauge"><div class="pt-zone"></div><div class="pt-needle"></div></div>
       <div class="pt-score"><span>You <span class="pt-pips you-p"></span></span><span><span class="pt-pips them-p"></span> ${opponent}</span></div>
       <div class="pt-msg"></div><button class="pt-btn">PULL</button>`,
    );
    const zone = box.querySelector('.pt-zone') as HTMLElement;
    const needle = box.querySelector('.pt-needle') as HTMLElement;
    const msg = box.querySelector('.pt-msg') as HTMLElement;
    const youP = box.querySelector('.you-p') as HTMLElement;
    const themP = box.querySelector('.them-p') as HTMLElement;
    let you = 0;
    let them = 0;
    let zoneAt = 0.4;
    let zoneW = 0.2;
    let pos = 0;
    let dir = 1;
    let speed = 0.9;
    let pause = 0;
    let done = false;
    let last = performance.now();
    const newZone = () => {
      zoneW = Math.max(0.1, 0.2 - (you + them) * 0.015);
      zoneAt = 0.1 + Math.random() * (0.8 - zoneW);
      zone.style.left = `${zoneAt * 100}%`;
      zone.style.width = `${zoneW * 100}%`;
    };
    const pips = () => {
      youP.innerHTML = [0, 1, 2].map((i) => `<span class="${i < you ? 'you' : ''}"></span>`).join('');
      themP.innerHTML = [0, 1, 2].map((i) => `<span class="${i < them ? 'them' : ''}"></span>`).join('');
    };
    const finish = (won: boolean) => {
      done = true;
      msg.textContent = won ? `You slam ${opponent}'s arm to the table! The tavern roars.` : `${opponent} pins you. Laughter all round.`;
      audio.sfx(won ? 'treasure' : 'escape');
      window.removeEventListener('keydown', onKey, true);
      window.setTimeout(() => {
        wrap.remove();
        resolve(won);
      }, 1800);
    };
    const pull = () => {
      if (done || pause > 0) return;
      const hit = pos >= zoneAt && pos <= zoneAt + zoneW;
      if (hit) you++;
      else them++;
      audio.sfx(hit ? 'catch' : 'oarWeak');
      msg.textContent = hit ? 'Heave! Their arm bends...' : 'Slipped! They push back...';
      pips();
      speed += 0.25;
      pause = 0.5;
      if (you >= 3) return finish(true);
      if (them >= 3) return finish(false);
      newZone();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) pull();
      }
    };
    window.addEventListener('keydown', onKey, true);
    (box.querySelector('.pt-btn') as HTMLElement).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pull();
    });
    newZone();
    pips();
    const tick = (now: number) => {
      if (done) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      pause = Math.max(0, pause - dt);
      pos += dir * speed * dt;
      if (pos > 1) {
        pos = 1;
        dir = -1;
      } else if (pos < 0) {
        pos = 0;
        dir = 1;
      }
      needle.style.left = `${pos * 100}%`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** The crab races: four crabs scuttle for the line; `winner` was decided by the odds. */
export function crabRace(mine: number, winner: number): Promise<void> {
  return new Promise((resolve) => {
    const { wrap, box } = shell('The crab races', `Your coin is on ${CRABS[mine].name}. Off they go!`);
    box.insertAdjacentHTML(
      'beforeend',
      CRABS.map((c, i) => `<div class="pt-track"><span class="lane">${c.name}</span><div class="finish"></div><div class="pt-crab ${i === mine ? 'mine' : ''}" style="filter: drop-shadow(0 0 0 ${c.colour})">🦀</div></div>`).join('') + '<div class="pt-msg"></div>',
    );
    const crabs = [...box.querySelectorAll('.pt-crab')] as HTMLElement[];
    const msg = box.querySelector('.pt-msg') as HTMLElement;
    // Each crab's pace: the winner's is fastest overall, with sideways dithering along the way.
    const dur = CRABS.map((_, i) => (i === winner ? 4.2 : 4.6 + Math.random() * 1.2));
    const start = performance.now();
    audio.sfx('click');
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      let finished = false;
      crabs.forEach((el, i) => {
        const k = Math.min(1, t / dur[i]);
        const wobble = Math.sin(t * (5 + i) + i) * 0.03 * (1 - k);
        const x = Math.max(0, Math.min(1, k + wobble));
        el.style.left = `calc(${x * 88}% + 4px)`;
        el.style.transform = `scaleX(${Math.sin(t * 14 + i) > 0 ? 1 : -1})`;
        if (i === winner && k >= 1) finished = true;
      });
      if (finished) {
        const won = winner === mine;
        msg.textContent = won ? `${CRABS[winner].name} wins! You collect ${CRABS[winner].odds} times your stake.` : `${CRABS[winner].name} wins. Your crab is still thinking about it.`;
        audio.sfx(won ? 'coin' : 'escape');
        window.setTimeout(() => {
          wrap.remove();
          resolve();
        }, 1800);
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
