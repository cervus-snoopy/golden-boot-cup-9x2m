// Golden Boot Cup — match engine: physics, AI, rules, clock, penalties.
// Pure simulation (no rendering here); the renderer reads this state every frame.

import { TEAMS, FORMATION, mulberry32 } from './data.js';

export const PITCH_W = 1050;
export const PITCH_H = 640;
export const GOAL_HALF = 70;
export const GOAL_DEPTH = 26;
export const PLAYER_R = 16;
export const BALL_R = 9;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const lerp = (a, b, t) => a + (b - a) * t;

function makePlayer(team, idx, teamDef, x, y) {
  return {
    team, idx, role: idx === 0 ? 'GK' : idx < 3 ? 'DEF' : 'FWD',
    number: [1, 4, 5, 9, 10][idx],
    x, y, vx: 0, vy: 0, angle: team === 0 ? 0 : Math.PI,
    speed: 225 * (teamDef.speed / 80),
    stamina: 100, tackleCd: 0, diveT: 0, diveX: 0, diveY: 0,
    homeX: x, homeY: y,
  };
}

export class Match {
  constructor(homeIdx, awayIdx, difficulty, matchSeconds = 120, seed = 42, controlTeam = 0) {
    this.home = TEAMS[homeIdx];
    this.away = TEAMS[awayIdx];
    this.homeIdx = homeIdx; this.awayIdx = awayIdx;
    this.diff = difficulty;
    this.matchSeconds = matchSeconds;
    this.rnd = mulberry32(seed);
    this.controlTeam = controlTeam;   // the team the human plays (0 = home, 1 = away)
    this.players = [];
    this.resetPositions(0);
    this.ball = { x: PITCH_W / 2, y: PITCH_H / 2, vx: 0, vy: 0, z: 0, owner: null, lastTouch: 0, spin: 0 };
    this.score = [0, 0];
    this.clock = matchSeconds;      // seconds remaining
    this.elapsed = 0;
    this.phase = 'kickoff';         // kickoff | play | goal | out | halftime | fulltime
    this.phaseT = 0;
    this.celebrateTeam = -1;
    this.controlled = 3;            // index into players[] (controlled team's FWD)
    this.events = [];
    this.halfNoted = false;
    this.kickoffTeam = 0;
    this.commentary = 'Welcome to the match! Kick-off coming up.';
    this.shotCharge = 0;
    this.aiTimer = 0;
    this.goldenGoal = false;
    this.minuteBase = 0;
    this.scorers = [[], []];
    this.giveKickoff(0);
  }

  resetPositions(kickoffTeam) {
    this.players = [];
    for (let t = 0; t < 2; t++) {
      const def = t === 0 ? this.home : this.away;
      for (let i = 0; i < 5; i++) {
        const a = FORMATION[i];
        const x = t === 0 ? a.x * PITCH_W : PITCH_W - a.x * PITCH_W;
        const y = a.y * PITCH_H;
        this.players.push(makePlayer(t, i, def, x, y));
      }
    }
    // Kickoff: centre forward of the kicking team stands on the ball.
    const kicker = this.players[kickoffTeam * 5 + 3];
    kicker.x = PITCH_W / 2 - (kickoffTeam === 0 ? 26 : -26);
    kicker.y = PITCH_H / 2;
    // Control always follows the human's team, not the kicking team.
    this.controlled = this.controlTeam * 5 + 3;
  }

  giveKickoff(team) {
    this.kickoffTeam = team;
    this.resetPositions(team);
    this.ball.x = PITCH_W / 2; this.ball.y = PITCH_H / 2;
    this.ball.vx = 0; this.ball.vy = 0; this.ball.z = 0;
    this.ball.owner = this.players[team * 5 + 3];
    this.ball.lastTouch = team;
    this.phase = 'kickoff'; this.phaseT = 0;
  }

  goalX(team) { return team === 0 ? 0 : PITCH_W; }          // goal line a team defends
  attackDir(team) { return team === 0 ? 1 : -1; }

  event(type, data = {}) { this.events.push({ type, ...data, t: this.elapsed }); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  minute() { return Math.min(90 + this.minuteBase, this.minuteBase + Math.floor((this.elapsed / this.matchSeconds) * 90) + 1); }

  // ---- actions -----------------------------------------------------------
  passBall(p) {
    const mates = this.players.filter(q => q.team === p.team && q !== p && q.role !== 'GK');
    if (!mates.length) return;
    // Best mate: most forward, reasonably open.
    let best = mates[0], bestScore = -1e9;
    for (const m of mates) {
      const fwd = (m.x - p.x) * this.attackDir(p.team);
      const open = Math.min(...this.players.filter(q => q.team !== p.team).map(q => dist(m.x, m.y, q.x, q.y)));
      const s = fwd * 1.2 + open * 0.8 - dist(m.x, m.y, p.x, p.y) * 0.3;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    const dx = best.x - this.ball.x, dy = best.y - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = clamp(420 + d * 0.55, 430, 640);
    this.ball.vx = (dx / d) * speed; this.ball.vy = (dy / d) * speed;
    this.ball.owner = null; this.ball.lastTouch = p.team;
    this.ball.target = best;
    p.dribble = null;
    this.event('pass', { team: p.team });
  }

  shootBall(p, power = 1) {
    const gx = this.goalX(1 - p.team);
    const gy = PITCH_H / 2 + (this.rnd() - 0.5) * (GOAL_HALF * 1.5);
    const dx = gx - this.ball.x, dy = gy - this.ball.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = 560 + power * 260 + (TEAMS[p.team === 0 ? this.homeIdx : this.awayIdx].shoot - 75) * 2;
    this.ball.vx = (dx / d) * speed; this.ball.vy = (dy / d) * speed;
    this.ball.z = 0.25 + power * 0.35;
    this.ball.owner = null; this.ball.lastTouch = p.team;
    this.ball.shot = { team: p.team, shooter: p, power };
    p.dribble = null;
    this.event('shoot', { team: p.team, power });
  }

  // ---- per-frame update --------------------------------------------------
  update(dt, input) {
    dt = Math.min(dt, 0.05);
    this.phaseT += dt;
    if (this.phase === 'kickoff' && this.phaseT > 0.9) {
      this.phase = 'play';
      this.event('whistle', { kind: 'kickoff' });
    } else if (this.phase === 'goal' && this.phaseT > 2.6) {
      this.giveKickoff(1 - this.celebrateTeam);
    } else if (this.phase === 'out' && this.phaseT > 0.9) {
      this.phase = 'play';
    } else if (this.phase === 'halftime' && this.phaseT > 1.6) {
      this.phase = 'play';
    }
    if (this.phase !== 'play' && this.phase !== 'kickoff') return;

    if (this.phase === 'play') {
      this.clock -= dt;
      this.elapsed += dt;
      if (!this.halfNoted && this.clock < this.matchSeconds / 2) {
        this.halfNoted = true;
        this.commentary = `Half-time approaches — ${this.home.short} ${this.score[0]}-${this.score[1]} ${this.away.short}.`;
        this.event('comment', { text: this.commentary });
      }
      if (this.clock <= 0) {
        this.clock = 0;
        this.phase = 'fulltime';
        this.event('whistle', { kind: 'fulltime' });
        this.event('fulltime', { score: [...this.score] });
        return;
      }
    }

    this.aiTimer -= dt;
    const ball = this.ball;
    const carrier = ball.owner;

    // --- controlled player ---
    const me = this.players[this.controlled];
    if (me && carrier !== me) {
      // Auto-switch to the closest outfield mate when the ball changes hands.
      if (ball.owner && ball.owner.team === this.controlTeam && ball.owner !== me) {
        const mates = this.players.filter(q => q.team === this.controlTeam && q.role !== 'GK');
        let best = mates[0], bd = 1e9;
        for (const m of mates) { const d = dist(m.x, m.y, ball.x, ball.y); if (d < bd) { bd = d; best = m; } }
        if (best !== me && bd < dist(me.x, me.y, ball.x, ball.y) - 40) this.controlled = this.players.indexOf(best);
      }
    }
    if (input && input.switch) {
      const mates = this.players.filter(q => q.team === this.controlTeam && q.role !== 'GK' && q !== me);
      let best = mates[0], bd = 1e9;
      for (const m of mates) { const d = dist(m.x, m.y, ball.x, ball.y); if (d < bd) { bd = d; best = m; } }
      if (best) this.controlled = this.players.indexOf(best);
    }

    // --- move every player ---
    for (const p of this.players) {
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      if (p.diveT > 0) p.diveT -= dt;
      let tx = p.x, ty = p.y, spd = p.speed;
      const isMe = p === this.players[this.controlled] && p.team === this.controlTeam;
      if (isMe && input) {
        const mx = input.mx || 0, my = input.my || 0;
        const mag = Math.hypot(mx, my);
        if (mag > 0.01) {
          let s = spd * (input.sprint && p.stamina > 1 ? 1.35 : 1);
          if (carrier === p) s *= 0.92;
          p.vx = lerp(p.vx, (mx / mag) * s, 1 - Math.exp(-12 * dt));
          p.vy = lerp(p.vy, (my / mag) * s, 1 - Math.exp(-12 * dt));
          p.angle = Math.atan2(my, mx);
          if (input.sprint) p.stamina = Math.max(0, p.stamina - 30 * dt);
        } else {
          p.vx = lerp(p.vx, 0, 1 - Math.exp(-8 * dt));
          p.vy = lerp(p.vy, 0, 1 - Math.exp(-8 * dt));
        }
        p.stamina = Math.min(100, p.stamina + (input.sprint ? 0 : 16 * dt));
      } else {
        // AI steering
        const target = this.aiTarget(p, dt);
        tx = target.x; ty = target.y; spd = target.speed ?? spd;
        const dx = tx - p.x, dy = ty - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 4) {
          p.vx = lerp(p.vx, (dx / d) * spd, 1 - Math.exp(-8 * dt));
          p.vy = lerp(p.vy, (dy / d) * spd, 1 - Math.exp(-8 * dt));
          p.angle = Math.atan2(dy, dx);
        } else {
          p.vx = lerp(p.vx, 0, 1 - Math.exp(-8 * dt));
          p.vy = lerp(p.vy, 0, 1 - Math.exp(-8 * dt));
        }
      }
      p.x = clamp(p.x + p.vx * dt, 14, PITCH_W - 14);
      p.y = clamp(p.y + p.vy * dt, 14, PITCH_H - 14);
      // Keep outfielders out of the goal mouth depth (they may enter the box).
      if (p.role !== 'GK') {
        // nothing special; goals are open
      }
    }

    // --- controlled actions ---
    const meNow = this.players[this.controlled];
    if (input && meNow && carrier === meNow) {
      if (input.pass) this.passBall(meNow);
      if (input.shoot) this.shootBall(meNow, 0.6 + Math.min(1, this.shotCharge) * 0.4);
    }
    if (input) this.shotCharge = input.shootHeld ? Math.min(1, this.shotCharge + dt * 1.4) : 0;

    // --- AI with the ball ---
    if (carrier && carrier.team !== this.controlTeam) this.aiWithBall(carrier, dt);

    // --- tackling: anyone close to the carrier can win it ---
    if (carrier) {
      for (const p of this.players) {
        if (p.team === carrier.team || p.tackleCd > 0) continue;
        if (dist(p.x, p.y, ball.x, ball.y) < 26) {
          const def = TEAMS[p.team === 0 ? this.homeIdx : this.awayIdx];
          const chance = (0.25 + def.defend / 400) * this.diff.ai;
          if (this.rnd() < chance * dt * 2.2) {
            ball.owner = p; ball.lastTouch = p.team;
            ball.vx = 0; ball.vy = 0;
            p.tackleCd = 0.7; carrier.tackleCd = 0.4;
            this.event('tackle', { team: p.team });
            if (p.team === this.controlTeam) {
              // switch control to the tackler
              this.controlled = this.players.indexOf(p);
            }
            break;
          }
        }
      }
    }

    // --- ball physics ---
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + Math.cos(o.angle) * 20;
      ball.y = o.y + Math.sin(o.angle) * 20;
      ball.vx = 0; ball.vy = 0;
    } else {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const drag = Math.exp(-1.05 * dt);
      ball.vx *= drag; ball.vy *= drag;
      ball.z = Math.max(0, ball.z - dt * 0.9);
      ball.spin += dt * 6;
      // Intercept: a player running onto a loose ball takes it; a keeper
      // parries a fast shot instead of trapping it.
      for (const p of this.players) {
        const speed = Math.hypot(ball.vx, ball.vy);
        if (p.role === 'GK') {
          // Parry only a genuine shot (ball.shot set, opponent's), not a pass
          // that happens to fly past the keeper.
          if (ball.shot && ball.shot.team !== p.team && speed > 320 && dist(p.x, p.y, ball.x, ball.y) < 30) {
            const away = p.team === 0 ? 1 : -1;
            ball.vx = away * (200 + this.rnd() * 160);
            ball.vy = (this.rnd() - 0.5) * 520;
            ball.z = 0.25;
            ball.shot = null;
            this.event('save', { team: p.team });
            break;
          }
          if (speed < 240 && dist(p.x, p.y, ball.x, ball.y) < 22) {
            ball.owner = p; ball.lastTouch = p.team; ball.vx = 0; ball.vy = 0; ball.target = null; ball.shot = null;
            this.event('trap', { team: p.team });
            break;
          }
          continue;
        }
        if (speed < 700 && dist(p.x, p.y, ball.x, ball.y) < 20) {
          // Only trap if roughly moving toward the ball or it is slow.
          if (speed < 260 || Math.hypot(p.vx, p.vy) > 60) {
            ball.owner = p; ball.lastTouch = p.team; ball.vx = 0; ball.vy = 0; ball.target = null; ball.shot = null;
            this.event('trap', { team: p.team });
            if (p.team === this.controlTeam) this.controlled = this.players.indexOf(p);
            break;
          }
        }
      }
      this.handleBallBounds();
    }
  }

  handleBallBounds() {
    const b = this.ball;
    // Goal posts (two circles at each mouth).
    for (const gx of [0, PITCH_W]) {
      for (const gy of [PITCH_H / 2 - GOAL_HALF, PITCH_H / 2 + GOAL_HALF]) {
        const d = dist(b.x, b.y, gx, gy);
        if (d < BALL_R + 6 && d > 0.01) {
          const nx = (b.x - gx) / d, ny = (b.y - gy) / d;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) {
            b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny;
            b.vx *= 0.8; b.vy *= 0.8;
            this.event('post', {});
          }
          b.x = gx + nx * (BALL_R + 6); b.y = gy + ny * (BALL_R + 6);
        }
      }
    }
    // Goal?
    if (b.x < 6 && Math.abs(b.y - PITCH_H / 2) < GOAL_HALF - 2) return this.goalScored(1);
    if (b.x > PITCH_W - 6 && Math.abs(b.y - PITCH_H / 2) < GOAL_HALF - 2) return this.goalScored(0);
    // Touchlines.
    if (b.y < 4 || b.y > PITCH_H - 4) {
      if (Math.hypot(b.vx, b.vy) < 30) return;
      const team = 1 - b.lastTouch;
      b.y = clamp(b.y, 10, PITCH_H - 10);
      this.restartDeadBall(team, b.x, b.y, 'throw-in');
      return;
    }
    // Goal lines outside the mouth.
    if (b.x < 4 || b.x > PITCH_W - 4) {
      if (Math.hypot(b.vx, b.vy) < 30) return;
      const defending = b.x < PITCH_W / 2 ? 0 : 1;
      const team = b.lastTouch === defending ? 1 - defending : defending;
      const spotX = b.x < PITCH_W / 2 ? 60 : PITCH_W - 60;
      this.restartDeadBall(team, spotX, b.y < PITCH_H / 2 ? 90 : PITCH_H - 90, b.lastTouch === defending ? 'corner' : 'goal kick');
    }
  }

  restartDeadBall(team, x, y, kind) {
    const b = this.ball;
    b.vx = 0; b.vy = 0; b.z = 0;
    const taker = this.players
      .filter(p => p.team === team && p.role !== 'GK')
      .sort((a, c) => dist(a.x, a.y, x, y))[0];
    taker.x = clamp(x, 30, PITCH_W - 30);
    taker.y = clamp(y, 30, PITCH_H - 30);
    b.x = taker.x + (team === 0 ? 20 : -20);
    b.y = taker.y;
    b.owner = taker; b.lastTouch = team;
    if (team === this.controlTeam) this.controlled = this.players.indexOf(taker);
    this.phase = 'out'; this.phaseT = 0;
    this.event('deadball', { kind, team });
    this.commentary = `${kind[0].toUpperCase() + kind.slice(1)} — ${TEAMS[team === 0 ? this.homeIdx : this.awayIdx].short} take it.`;
  }

  goalScored(team) {
    this.score[team]++;
    this.celebrateTeam = team;
    this.phase = 'goal'; this.phaseT = 0;
    const scorer = this.ball.shot ? this.ball.shot.shooter : this.players[team * 5 + 4];
    const names = ['Falcons', 'Sharks', 'Lions', 'Vipers', 'Storm', 'Wolves', 'Comets', 'Owls'];
    const teamDef = TEAMS[team === 0 ? this.homeIdx : this.awayIdx];
    this.scorers[team].push(this.minute());
    this.commentary = `GOAL! ${teamDef.name} strike in the ${this.minute()}th minute — ${this.home.short} ${this.score[0]}-${this.score[1]} ${this.away.short}!`;
    this.event('goal', { team, score: [...this.score], minute: this.minute() });
    this.ball.owner = null;
    this.ball.vx = 0; this.ball.vy = 0;
    if (this.goldenGoal) {
      this.phase = 'fulltime';
      this.event('whistle', { kind: 'fulltime' });
      this.event('fulltime', { score: [...this.score], goldenGoal: true });
    }
  }

  // ---- AI ---------------------------------------------------------------
  aiTarget(p, dt) {
    const b = this.ball;
    const dir = this.attackDir(p.team);
    const ownGoalX = this.goalX(p.team);
    const oppGoalX = this.goalX(1 - p.team);
    const anchorX = p.homeX + (b.x - PITCH_W / 2) * 0.32 * dir;
    const anchorY = p.homeY + (b.y - PITCH_H / 2) * 0.3;
    if (p.role === 'GK') {
      // Track the ball along the line, dive at shots.
      let gx = ownGoalX + (p.team === 0 ? 22 : -22);
      let gy = clamp(PITCH_H / 2 + (b.y - PITCH_H / 2) * 0.55, PITCH_H / 2 - GOAL_HALF + 6, PITCH_H / 2 + GOAL_HALF - 6);
      let spd = p.speed * 0.85;
      if (!b.owner && b.shot && b.shot.team !== p.team) {
        const tGoal = Math.abs((ownGoalX - b.x) / (b.vx || 1));
        if (tGoal < 0.55) {
          // Dive toward the ball's crossing point.
          const crossY = b.y + b.vy * tGoal;
          gy = clamp(crossY, PITCH_H / 2 - GOAL_HALF, PITCH_H / 2 + GOAL_HALF);
          spd = p.speed * 1.9;
          p.diveT = 0.4;
        }
      }
      return { x: gx, y: gy, speed: spd };
    }
    const carrier = b.owner;
    if (carrier === p && p.dribble) {
      // Dribbling toward a chosen spot (set by aiWithBall).
      if (dist(p.x, p.y, p.dribble.x, p.dribble.y) < 30) p.dribble = null;
      else return { x: p.dribble.x, y: p.dribble.y, speed: p.speed * 0.95 };
    }
    if (carrier && carrier.team !== p.team) {
      // Press: closest two outfielders chase the carrier.
      const mates = this.players.filter(q => q.team === p.team && q.role !== 'GK');
      const sorted = [...mates].sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
      if (sorted[0] === p || sorted[1] === p) {
        const lead = 0.25;
        return { x: b.x + (b.vx || 0) * lead * 0.2, y: b.y + (b.vy || 0) * lead * 0.2, speed: p.speed * (0.92 + this.diff.ai * 0.14) };
      }
      return { x: anchorX, y: anchorY, speed: p.speed * 0.8 };
    }
    if (carrier && carrier.team === p.team) {
      // Support: spread out, offer a lane.
      const fwd = p.role === 'FWD' ? 0.62 : 0.42;
      const tx = clamp(p.homeX * (1 - fwd) + (oppGoalX * fwd + (p.homeX - PITCH_W / 2) * 0.2), 40, PITCH_W - 40);
      const ty = clamp(anchorY + (p.idx % 2 === 0 ? -70 : 70), 40, PITCH_H - 40);
      return { x: tx, y: ty, speed: p.speed * 0.75 };
    }
    // Loose ball: nearest outfielder chases it.
    const mates = this.players.filter(q => q.team === p.team && q.role !== 'GK');
    const nearest = mates.sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y))[0];
    if (nearest === p) return { x: b.x, y: b.y, speed: p.speed * 1.05 };
    return { x: anchorX, y: anchorY, speed: p.speed * 0.8 };
  }

  aiWithBall(p, dt) {
    // AI decision every ~0.5s of possession.
    p.aiCd = (p.aiCd ?? 0) - dt;
    if (p.aiCd > 0) return;
    p.aiCd = 0.45 + this.rnd() * 0.3;
    const oppGoalX = this.goalX(1 - p.team);
    const dGoal = Math.abs(oppGoalX - this.ball.x);
    const def = TEAMS[p.team === 0 ? this.homeIdx : this.awayIdx];
    const shootBias = (def.shoot / 100) * this.diff.ai;
    // Shoot when close, or when the lane is open.
    if (dGoal < 340 && this.rnd() < 0.35 + shootBias * 0.5) {
      this.shootBall(p, 0.5 + this.rnd() * 0.5);
      return;
    }
    if (dGoal < 220) { this.shootBall(p, 0.7 + this.rnd() * 0.3); return; }
    // Pass if pressed.
    const presser = this.players.filter(q => q.team !== p.team && dist(q.x, q.y, p.x, p.y) < 70)[0];
    if (presser && this.rnd() < 0.55) { this.passBall(p); return; }
    // Dribble toward goal.
    const targetY = PITCH_H / 2 + (this.rnd() - 0.5) * 220;
    p.dribble = { x: clamp(oppGoalX - this.attackDir(p.team) * 120, 60, PITCH_W - 60), y: clamp(targetY, 40, PITCH_H - 40) };
  }

  // ---- penalty shootout ---------------------------------------------------
  static simulateOther(homeIdx, awayIdx, seed) {
    const rnd = mulberry32(seed);
    const a = TEAMS[homeIdx], b = TEAMS[awayIdx];
    const strength = (t) => (t.speed + t.shoot + t.pass + t.defend) / 4;
    const sa = strength(a), sb = strength(b);
    const goalsA = Math.max(0, Math.round((rnd() * 2.4 + (sa - sb) / 40)));
    const goalsB = Math.max(0, Math.round((rnd() * 2.4 + (sb - sa) / 40)));
    return [goalsA, goalsB];
  }
}

// Penalty shootout: player shoots for their team; AI keeper dives; AI shoots too.
export class Shootout {
  constructor(homeIdx, awayIdx, difficulty, seed = 7, playerSide = 0) {
    this.home = TEAMS[homeIdx];
    this.away = TEAMS[awayIdx];
    this.diff = difficulty;
    this.rnd = mulberry32(seed);
    this.playerSide = playerSide;   // which side the human shoots for (0 = home, 1 = away)
    this.round = 1;                 // 1..5 then sudden death
    this.kicks = [[], []];          // per-team results: 'goal' | 'save' | 'miss'
    this.turn = 0;                  // 0 = player's kick, 1 = AI's kick
    this.phase = 'aim';             // aim | kick | result | done
    this.phaseT = 0;
    this.aimX = 0.5; this.aimY = 0.35;
    this.keeperX = 0.5; this.keeperDive = 0;
    this.result = null;
    this.events = [];
    this.winner = -1;
  }
  event(type, data = {}) { this.events.push({ type, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }
  score() { return [this.kicks[0].filter(k => k === 'goal').length, this.kicks[1].filter(k => k === 'goal').length]; }

  playerShoot() {
    if (this.phase !== 'aim' || this.turn !== 0) return;
    const diff = this.diff;
    const side = this.playerSide;
    // Keeper guesses a spot; better keepers read the aim more often.
    const read = 0.25 + diff.keeper * 0.55;
    let kx;
    if (this.rnd() < read) kx = clamp(this.aimX + (this.rnd() - 0.5) * 0.22, 0.06, 0.94);
    else kx = this.rnd();
    this.keeperX = kx; this.keeperDive = kx < 0.5 ? -1 : 1;
    const distAim = Math.abs(kx - this.aimX);
    let outcome;
    if (this.aimX < 0.05 || this.aimX > 0.95 || this.aimY < 0.04) outcome = 'miss';
    else if (distAim < 0.09 && this.aimY > 0.18) outcome = 'save';
    else outcome = 'goal';
    this.result = outcome;
    this.kicks[side].push(outcome);
    this.phase = 'kick'; this.phaseT = 0;
    this.event(outcome === 'goal' ? 'goal' : outcome === 'save' ? 'save' : 'miss', { team: side });
  }

  aiShoot() {
    if (this.phase !== 'aim' || this.turn !== 1) return;
    const side = 1 - this.playerSide;
    // AI picks a corner; player keeper (difficulty-scaled) guesses.
    const ax = this.rnd() < 0.5 ? 0.08 + this.rnd() * 0.2 : 0.72 + this.rnd() * 0.2;
    const ay = 0.15 + this.rnd() * 0.5;
    const guess = 0.3 + this.diff.keeper * 0.45;
    const kx = this.rnd() < guess ? clamp(ax + (this.rnd() - 0.5) * 0.2, 0.06, 0.94) : this.rnd();
    this.keeperX = kx; this.keeperDive = kx < 0.5 ? -1 : 1;
    this.aimX = ax; this.aimY = ay;
    let outcome;
    if (this.rnd() < 0.08) outcome = 'miss';
    else if (Math.abs(kx - ax) < 0.1 && ay > 0.18) outcome = 'save';
    else outcome = 'goal';
    this.result = outcome;
    this.kicks[side].push(outcome);
    this.phase = 'kick'; this.phaseT = 0;
    this.event(outcome === 'goal' ? 'goal' : outcome === 'save' ? 'save' : 'miss', { team: side });
  }

  update(dt) {
    this.phaseT += dt;
    if (this.phase === 'kick' && this.phaseT > 1.4) {
      this.phase = 'result'; this.phaseT = 0;
      // Decide winner / next turn.
      const [a, b] = this.score();
      const played = [this.kicks[0].length, this.kicks[1].length];
      const remaining = [5 - played[0], 5 - played[1]];
      if (this.turn === 0) { this.turn = 1; this.phase = 'aim'; this.phaseT = 0; this.keeperX = 0.5; this.keeperDive = 0; this.result = null; return; }
      // Both kicked this round.
      if (this.round >= 5) {
        if (a !== b) { this.winner = a > b ? 0 : 1; this.phase = 'done'; return; }
        if (played[0] >= 5 && played[1] >= 5 && a === b) {
          // Sudden death continues.
          this.round++;
          this.turn = 0; this.phase = 'aim'; this.phaseT = 0; this.keeperX = 0.5; this.keeperDive = 0; this.result = null;
          return;
        }
      }
      if (this.round < 5) {
        if (a > b + remaining[1]) { this.winner = 0; this.phase = 'done'; return; }
        if (b > a + remaining[0]) { this.winner = 1; this.phase = 'done'; return; }
      }
      this.round++;
      this.turn = 0; this.phase = 'aim'; this.phaseT = 0; this.keeperX = 0.5; this.keeperDive = 0; this.result = null;
    }
  }
}
