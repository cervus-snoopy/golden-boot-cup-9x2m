// Golden Boot Cup — boot, input, screens, cup flow and screenshot staging.
// Entry point: game/src/main.js (loaded as a module after vendor/pixi.min.js).
const { Application } = window.PIXI;
import { TEAMS, STADIUMS, DIFFICULTIES, MODES, mulberry32 } from './data.js';
import { Match, Shootout, PITCH_W, PITCH_H } from './engine.js';
import { GameRenderer, VIEW_W, VIEW_H } from './render.js';
import { MenuUI, ShootoutView } from './ui.js';
import { ensureAudio, setMuted, isMuted, sfx, startCrowd, swellCrowd } from './audio.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');           // menu | match | goal | penalty | trophy
const SEED = parseInt(params.get('seed') || '42', 10);

const app = new Application();
await app.init({
  width: VIEW_W, height: VIEW_H,
  background: 0x0d1420, antialias: true,
  resolution: window.devicePixelRatio || 1, autoDensity: true,
  resizeTo: window,
});
document.body.appendChild(app.canvas);
app.canvas.id = 'game-canvas';

const renderer = new GameRenderer(app);
const shootView = new ShootoutView(app);

const state = {
  screen: 'menu',           // menu | match | pause | fulltime | bracket | shootout | trophy
  config: null,
  playerTeam: 0,            // team index the human picked on the menu
  match: null,
  shootout: null,
  cup: null,                // { teams:[idx...], qf:[], sf:[], f:null, stage:'qf'|'sf'|'f'|'done', playerTeam }
  paused: false,
  frozen: false,            // shot mode: render but never simulate
  aiShootTimer: 0,
  status: 'Golden Boot Cup loaded.',
};

// ---- input ---------------------------------------------------------------
const keys = new Set();
const edge = { pass: false, shoot: false, switch: false };
let shootHeld = false;

function readInput() {
  let mx = 0, my = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) my -= 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) my += 1;
  const input = {
    mx, my,
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    pass: edge.pass, shoot: edge.shoot, switch: edge.switch,
    shootHeld,
  };
  edge.pass = edge.shoot = edge.switch = false;
  return input;
}

window.addEventListener('keydown', (e) => {
  ensureAudio();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'KeyZ') { edge.shoot = true; shootHeld = true; }
  if (e.code === 'KeyX') edge.pass = true;
  if (e.code === 'KeyC') edge.switch = true;
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (state.screen === 'shootout' && state.shootout) {
    if (e.code === 'ArrowLeft') state.shootout.aimX = Math.max(0.03, state.shootout.aimX - 0.07);
    if (e.code === 'ArrowRight') state.shootout.aimX = Math.min(0.97, state.shootout.aimX + 0.07);
    if (e.code === 'ArrowUp') state.shootout.aimY = Math.min(0.9, state.shootout.aimY + 0.07);
    if (e.code === 'ArrowDown') state.shootout.aimY = Math.max(0.05, state.shootout.aimY - 0.07);
    if (e.code === 'Space' || e.code === 'Enter') state.shootout.playerShoot();
  }
  if (state.screen === 'match' && state.match && state.match.phase === 'fulltime' && e.code === 'Enter') {
    fulltimePrimary();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' || e.code === 'KeyZ') shootHeld = false;
});
window.addEventListener('pointerdown', () => ensureAudio(), { once: false });

function toggleMute() {
  setMuted(!isMuted());
  if (state.match) state.match.commentary = isMuted() ? 'Sound off. (M to unmute)' : 'Sound on — crowd is buzzing!';
}
function togglePause() {
  if (state.screen === 'match' && state.match && state.match.phase !== 'fulltime') {
    state.screen = 'pause';
    ui.show('pause');
    renderer.setHudVisible(false);
  } else if (state.screen === 'pause') {
    resumeMatch();
  }
}
function resumeMatch() {
  state.screen = 'match';
  ui.show('none');
  renderer.setHudVisible(true);
}

// ---- flow ------------------------------------------------------------------
function startMatch(config, opts = {}) {
  state.config = config;
  const diff = DIFFICULTIES[config.diff];
  const controlTeam = (state.playerTeam === config.home) ? 0 : 1;
  const match = new Match(config.home, config.away, diff, opts.seconds ?? 120, opts.seed ?? SEED, controlTeam);
  match.goldenGoal = !!opts.goldenGoal;
  if (opts.goldenGoal) { match.minuteBase = 90; match.matchSeconds = 60; match.clock = 60; }
  state.match = match;
  renderer.setStadium(STADIUMS[config.stadium]);
  renderer.buildMatchActors(match);
  const modeLabel = opts.label ?? (config.mode === 'cup' ? 'GOLDEN BOOT CUP' : config.mode === 'penalties' ? 'SHOOTOUT' : 'QUICK MATCH');
  renderer.setScoreboard(match, modeLabel, diff.label);
  renderer.setHudVisible(true);
  renderer.hideBanner();
  shootView.hide();
  ui.hideAll();
  state.screen = 'match';
  state.paused = false;
  startCrowd();
  sfx.whistle(false);
  state.status = `Match started: ${match.home.name} vs ${match.away.name}.`;
}

function startShootout(config, onDone) {
  const diff = DIFFICULTIES[config.diff];
  const playerSide = (state.playerTeam === config.home) ? 0 : 1;
  const so = new Shootout(config.home, config.away, diff, SEED + 3, playerSide);
  state.shootout = so;
  state.shootoutDone = onDone;
  state.screen = 'shootout';
  renderer.setHudVisible(false);
  shootView.show();
  ui.hideAll();
  state.aiShootTimer = 0;
  state.status = 'Penalty shootout started.';
}

function fulltimePrimary() {
  // Default primary action on the full-time screen.
  if (state.config?.mode === 'cup') advanceCup();
  else if (state.config?.mode === 'penalties') showMenu();
  else startMatch(state.config);
}

function handleFulltime(match) {
  renderer.hideBanner();
  state.screen = 'fulltime';
  const cfg = state.config;
  const [a, b] = match.score;
  const homeWon = a > b, draw = a === b;
  const title = draw ? 'FULL-TIME — DRAW' : homeWon ? `${match.home.short} WIN!` : `${match.away.short} WIN!`;
  const score = `${match.home.short} ${a} - ${b} ${match.away.short}`;
  const scorers = [0, 1].map(t => {
    const mins = match.scorers[t];
    const team = t === 0 ? match.home : match.away;
    return mins.length ? `${team.short}: ${mins.map(m => `${m}'`).join(', ')}` : '';
  }).filter(Boolean).join('   ');
  if (cfg.mode === 'cup') {
    if (draw) {
      if (!match.goldenGoal) {
        // Golden-goal extra time.
        ui.showFulltime({
          title: 'DRAW — GOLDEN GOAL', score, detail: 'Extra time: next goal wins the tie.',
          scorers,
          buttons: [{ text: 'Play extra time', fill: 0xd7263d, onTap: () => startMatch(cfg, { seconds: 60, goldenGoal: true, label: 'GOLDEN GOAL' }) }],
        });
        return;
      }
      // Still level after golden goal: penalties decide it.
      ui.showFulltime({
        title: 'STILL LEVEL', score, detail: 'Penalties will decide this cup tie.',
        scorers,
        buttons: [{ text: 'To penalties', fill: 0xd7263d, onTap: () => startShootout(cfg, (winner) => resolveCupTie(winner)) }],
      });
      return;
    }
    ui.showFulltime({
      title, score,
      detail: homeWon ? `${match.home.name} advance in the cup!` : `${match.away.name} advance in the cup.`,
      scorers,
      buttons: [{ text: 'Continue', fill: 0xd7263d, onTap: () => advanceCup() }],
    });
    return;
  }
  ui.showFulltime({
    title, score,
    detail: draw ? 'Honours even after two minutes of end-to-end football.' : `${(homeWon ? match.home : match.away).name} take the spoils.`,
    scorers,
    buttons: [
      { text: 'Rematch', fill: 0xd7263d, onTap: () => startMatch(cfg) },
      { text: 'Main menu', onTap: () => showMenu() },
    ],
  });
}

// ---- cup -------------------------------------------------------------------
function startCup(config) {
  // 8 teams, seeded bracket; player team placed in QF1.
  const order = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => i !== config.home);
  const rnd = mulberry32(SEED + 11);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const teams = [config.home, ...order];
  state.cup = {
    teams, stage: 'qf',
    qf: [
      { home: teams[0], away: teams[1], hs: null, as: null, winner: null, note: 'YOU' },
      { home: teams[2], away: teams[3], hs: null, as: null, winner: null },
      { home: teams[4], away: teams[5], hs: null, as: null, winner: null },
      { home: teams[6], away: teams[7], hs: null, as: null, winner: null },
    ],
    sf: [
      { home: null, away: null, hs: null, as: null, winner: null },
      { home: null, away: null, hs: null, as: null, winner: null },
    ],
    f: { home: null, away: null, hs: null, as: null, winner: null },
  };
  // Simulate the three QFs the player is not in.
  for (let i = 1; i < 4; i++) {
    const g = state.cup.qf[i];
    let [hs, as] = Match.simulateOther(g.home, g.away, SEED + 20 + i);
    if (hs === as) { hs += 1; }
    g.hs = hs; g.as = as; g.winner = hs > as ? 0 : 1;
  }
  showBracket('Quarter-finals — win your tie to advance.');
  state.status = 'Cup started.';
}

function showBracket(title) {
  const cup = state.cup;
  const rounds = [
    { name: 'Quarter-finals', games: cup.qf },
    { name: 'Semi-finals', games: cup.sf },
    { name: 'Final', games: [cup.f] },
  ];
  const stage = cup.stage;
  const nextLabel = stage === 'qf' ? 'Play quarter-final' : stage === 'sf' ? 'Play semi-final' : stage === 'f' ? 'Play the final' : null;
  ui.showBracket({
    title, rounds, nextLabel,
    onNext: () => playCupTie(),
    onMenu: () => showMenu(),
  });
  state.screen = 'bracket';
}

function playCupTie() {
  const cup = state.cup;
  const cfg = state.config;
  let game;
  if (cup.stage === 'qf') game = cup.qf[0];
  else if (cup.stage === 'sf') game = cup.sf.find(g => g.home === state.playerTeam || g.away === state.playerTeam);
  else game = cup.f;
  const label = cup.stage === 'qf' ? 'CUP — QUARTER-FINAL' : cup.stage === 'sf' ? 'CUP — SEMI-FINAL' : 'CUP — THE FINAL';
  startMatch({ ...cfg, home: game.home, away: game.away }, { label });
}

function recordCupResult(winnerTeam) {
  const cup = state.cup;
  const m = state.match;
  if (cup.stage === 'qf') {
    const g = cup.qf[0];
    g.hs = m.score[0]; g.as = m.score[1]; g.winner = m.score[0] > m.score[1] ? 0 : 1;
    cup.sf[0].home = cup.qf[0].winner === 0 ? cup.qf[0].home : cup.qf[0].away;
    cup.sf[0].away = cup.qf[1].winner === 0 ? cup.qf[1].home : cup.qf[1].away;
    cup.sf[1].home = cup.qf[2].winner === 0 ? cup.qf[2].home : cup.qf[2].away;
    cup.sf[1].away = cup.qf[3].winner === 0 ? cup.qf[3].home : cup.qf[3].away;
    cup.stage = 'sf';
  } else if (cup.stage === 'sf') {
    const g = cup.sf.find(x => x.home === state.config.home || x.away === state.config.home);
    g.hs = m.score[0]; g.as = m.score[1]; g.winner = m.score[0] > m.score[1] ? 0 : 1;
    // Simulate the other semi if it has not been played.
    const other = cup.sf.find(x => x !== g);
    if (other.hs === null) {
      let [hs, as] = Match.simulateOther(other.home, other.away, SEED + 40);
      if (hs === as) hs += 1;
      other.hs = hs; other.as = as; other.winner = hs > as ? 0 : 1;
    }
    cup.f.home = cup.sf[0].winner === 0 ? cup.sf[0].home : cup.sf[0].away;
    cup.f.away = cup.sf[1].winner === 0 ? cup.sf[1].home : cup.sf[1].away;
    cup.stage = 'f';
  } else {
    const g = cup.f;
    g.hs = m.score[0]; g.as = m.score[1]; g.winner = m.score[0] > m.score[1] ? 0 : 1;
    cup.stage = 'done';
  }
  void winnerTeam;
}

function advanceCup() {
  const cup = state.cup;
  const m = state.match;
  if (!cup || !m) { showMenu(); return; }
  // Did the human's team win its tie?
  const playerIsHome = state.playerTeam === m.homeIdx;
  const playerScore = playerIsHome ? m.score[0] : m.score[1];
  const oppScore = playerIsHome ? m.score[1] : m.score[0];
  recordCupResult(state.playerTeam);
  if (playerScore > oppScore) {
    if (cup.stage === 'done') {
      ui.showTrophy(TEAMS[state.playerTeam].name, `Cup winners — ${TEAMS[state.playerTeam].name} lift the Golden Boot!`);
      state.screen = 'trophy';
      sfx.goalCheer();
      return;
    }
    showBracket(cup.stage === 'sf' ? 'Semi-finals — one win from the final.' : 'The final — one match for the cup.');
  } else {
    showBracket('Knocked out — the cup goes on without you.');
  }
}

function resolveCupTie(shootoutWinner) {
  // shootoutWinner is the winning side (0 = home, 1 = away) of the shootout.
  const cup = state.cup;
  const m = state.match;
  const playerSide = state.shootout ? state.shootout.playerSide : 0;
  const playerWon = shootoutWinner === playerSide;
  recordCupResult(state.playerTeam);
  if (playerWon) {
    if (cup.stage === 'done') {
      ui.showTrophy(TEAMS[state.playerTeam].name, `Cup winners on penalties — ${TEAMS[state.playerTeam].name} lift the Golden Boot!`);
      state.screen = 'trophy';
      return;
    }
    showBracket(cup.stage === 'sf' ? 'Semi-finals — one win from the final.' : 'The final — one match for the cup.');
  } else {
    showBracket('Lost on penalties — the cup goes on without you.');
  }
  void m;
}

function showMenu() {
  state.screen = 'menu';
  state.match = null;
  state.shootout = null;
  renderer.setHudVisible(false);
  shootView.hide();
  ui.show('menu');
}

// ---- UI callbacks ------------------------------------------------------------
const ui = new MenuUI(app, {
  onPlay: (sel) => {
    const cfg = { mode: sel.mode, home: sel.home, away: sel.away, stadium: sel.stadium, diff: sel.diff };
    state.config = cfg;
    state.playerTeam = sel.home;
    if (sel.mode === 'penalties') startShootout(cfg, () => showMenu());
    else if (sel.mode === 'cup') startCup(cfg);
    else startMatch(cfg);
  },
  onResume: () => resumeMatch(),
  onRestart: () => { if (state.config) startMatch(state.config); },
  onMute: () => toggleMute(),
  onMenu: () => showMenu(),
  onContinue: () => advanceCup(),
  onRematch: () => { if (state.config) startMatch(state.config); },
});

// Shootout aiming with the mouse.
app.canvas.addEventListener('pointermove', (e) => {
  if (state.screen !== 'shootout' || !state.shootout) return;
  const r = app.canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  const gx0 = (VIEW_W / 2 - 260) / VIEW_W, gw = 520 / VIEW_W;
  const gy0 = 240 / VIEW_H, gh = 190 / VIEW_H;
  if (x > gx0 && x < gx0 + gw && y > gy0 && y < gy0 + gh) {
    state.shootout.aimX = (x - gx0) / gw;
    state.shootout.aimY = 1 - (y - gy0) / gh;
  }
});
app.canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (state.screen === 'shootout' && state.shootout && state.shootout.turn === 0) {
    state.shootout.playerShoot();
  }
});

// ---- main loop ---------------------------------------------------------------
app.ticker.add((ticker) => {
  const dt = Math.min(ticker.deltaMS / 1000, 0.05);
  if (state.screen === 'match' && state.match && !state.frozen) {
    const m = state.match;
    const input = readInput();
    m.update(dt, input);
    for (const ev of m.drainEvents()) {
      if (ev.type === 'goal') {
        sfx.goalCheer(); swellCrowd();
        const team = ev.team === 0 ? m.home : m.away;
        renderer.goalBurst(team.color);
        renderer.showBanner('GOAL!', `${team.name} — ${m.score[0]}-${m.score[1]}  ·  ${ev.minute}'`, 0xffd23f);
      } else if (ev.type === 'shoot') sfx.kick(0.7);
      else if (ev.type === 'pass') sfx.pass();
      else if (ev.type === 'save') sfx.save();
      else if (ev.type === 'post') sfx.post();
      else if (ev.type === 'tackle') sfx.bounce();
      else if (ev.type === 'whistle') sfx.whistle(ev.kind === 'fulltime');
      else if (ev.type === 'fulltime') handleFulltime(m);
      else if (ev.type === 'goal' || ev.type === 'comment') { /* commentary via match.commentary */ }
    }
    if (m.phase === 'goal' && m.phaseT > 2.6) renderer.hideBanner();
    if (m.phase === 'kickoff' && m.phaseT < 0.9 && !renderer.bannerG.visible) renderer.showBanner('KICK-OFF', `${m.home.name} vs ${m.away.name}`, 0xffffff);
    else if (m.phase === 'kickoff') renderer.hideBanner();
    renderer.syncMatch(m, dt);
    renderer.updateHud(m);
  } else if (state.screen === 'shootout' && state.shootout) {
    const so = state.shootout;
    so.update(dt);
    for (const ev of so.drainEvents()) {
      if (ev.type === 'goal') { sfx.goalCheer(); swellCrowd(); }
      else if (ev.type === 'save') sfx.save();
      else if (ev.type === 'miss') sfx.bounce();
    }
    if (so.phase === 'aim' && so.turn === 1) {
      state.aiShootTimer += dt;
      if (state.aiShootTimer > 0.9) { state.aiShootTimer = 0; so.aiShoot(); }
    }
    if (so.phase === 'done' && !so.doneHandled) {
      so.doneHandled = true;
      const done = state.shootoutDone;
      setTimeout(() => { if (done) done(so.winner); }, 1600);
    }
    shootView.render(state);
  }
});

// ---- deterministic screenshot staging (?shot=...) -----------------------------
function stageShot() {
  if (!SHOT) return;
  state.frozen = true;
  if (SHOT === 'menu') {
    showMenu();
    return;
  }
  if (SHOT === 'trophy') {
    ui.showTrophy(TEAMS[0].name, 'Cup winners — Crimson Falcons lift the Golden Boot!');
    state.screen = 'trophy';
    return;
  }
  if (SHOT === 'penalty') {
    const cfg = { mode: 'penalties', home: 0, away: 1, stadium: 1, diff: 1 };
    state.config = cfg;
    startShootout(cfg, () => {});
    const so = state.shootout;
    so.kicks = [['goal', 'miss'], ['goal', 'goal']];
    so.round = 3; so.turn = 0; so.phase = 'aim';
    so.aimX = 0.82; so.aimY = 0.72;
    so.keeperX = 0.5;
    shootView.render(state);
    return;
  }
  // match / goal: scripted mid-match scene (real engine state, frozen).
  const stadIdx = parseInt(params.get('stadium') ?? '1', 10);
  const cfg = { mode: 'quick', home: 0, away: 1, stadium: stadIdx, diff: 1 };
  state.config = cfg;
  startMatch(cfg, { seconds: 120, seed: SEED });
  const m = state.match;
  m.score = [2, 1];
  m.clock = 32; m.elapsed = 88;
  m.phase = 'play'; m.phaseT = 0;
  // Attacking shape: home pressing the away goal (right side).
  const spots = [
    [0.10, 0.50], [0.30, 0.20], [0.30, 0.80], [0.62, 0.30], [0.70, 0.62],
    [0.88, 0.50], [0.68, 0.25], [0.68, 0.75], [0.45, 0.42], [0.50, 0.68],
  ];
  m.players.forEach((p, i) => {
    const s = spots[i];
    p.x = s[0] * PITCH_W; p.y = s[1] * PITCH_H;
    p.angle = p.team === 0 ? 0 : Math.PI;
  });
  m.ball.owner = null;
  m.ball.x = 830; m.ball.y = 300; m.ball.vx = 320; m.ball.vy = -40; m.ball.z = 0.3;
  m.ball.lastTouch = 0;
  m.controlled = 4; // home FWD near the ball
  m.commentary = "67' — Falcons pouring forward, Sharks hanging on at 2-1!";
  renderer.setScoreboard(m, 'QUICK MATCH', 'PRO');
  renderer.updateHud(m);
  renderer.syncMatch(m, 0);
  if (SHOT === 'goal') {
    m.phase = 'goal'; m.phaseT = 0.4; m.celebrateTeam = 0;
    renderer.goalBurst(m.home.color);
    renderer.showBanner('GOAL!', `${m.home.name} — 2-1  ·  67'`, 0xffd23f);
    renderer.excitement = 1;
    // Frozen mode never ticks, so advance the confetti by hand.
    renderer.updateParticles(0.45);
    renderer.updateParticles(0.45);
  }
}

stageShot();
window.__goldenBoot = { app, state, renderer, ui, version: '1.0.0' };
document.title = 'Golden Boot Cup — Make the best soccer game';
