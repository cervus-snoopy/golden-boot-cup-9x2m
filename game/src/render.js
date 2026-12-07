// Golden Boot Cup — PixiJS renderer: stadium, pitch, players, ball, HUD, effects.
// All visuals are drawn with PixiJS Graphics/Text from the match state (no image assets).
// PixiJS loads as a classic script (game/vendor/pixi.min.js) before this module runs.
const { Container, Graphics, Text } = window.PIXI;
import { PITCH_W, PITCH_H, GOAL_HALF } from './engine.js';
import { mulberry32 } from './data.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

const SCALE = 0.92;
const OFF_X = 157;
const OFF_Y = 72;
export const sx = (x) => OFF_X + x * SCALE;
export const sy = (y) => OFF_Y + y * SCALE;

function css(hex) { return '#' + hex.toString(16).padStart(6, '0'); }

export class GameRenderer {
  constructor(app) {
    this.app = app;
    this.stadium = null;
    this.root = new Container();
    app.stage.addChild(this.root);
    this.bgG = new Graphics(); this.root.addChild(this.bgG);
    this.crowdCalm = new Graphics(); this.root.addChild(this.crowdCalm);
    this.crowdJump = new Graphics(); this.root.addChild(this.crowdJump);
    this.pitchG = new Graphics(); this.root.addChild(this.pitchG);
    this.fxG = new Graphics(); this.root.addChild(this.fxG);
    this.playG = new Container(); this.root.addChild(this.playG);
    this.hudG = new Container(); this.root.addChild(this.hudG);
    this.bannerG = new Container(); this.root.addChild(this.bannerG);
    this.playerViews = [];
    this.ballView = null;
    this.ballShadow = null;
    this.particles = [];
    this.excitement = 0;
    this.crowdTimer = 0;
    this.bannerText = null; this.bannerSub = null; this.bannerT = 0;
    this.hud = {};
    this.buildHud();
  }

  // ---- stadium + pitch ----------------------------------------------------
  setStadium(st) {
    this.stadium = st;
    const g = this.bgG;
    g.clear();
    // Sky / backdrop.
    g.rect(0, 0, VIEW_W, VIEW_H).fill(st.sky);
    if (st.night) {
      // Floodlight glow cones.
      g.poly([60, 0, 320, 0, 620, 300, 240, 300], true).fill({ color: 0xfff6c9, alpha: 0.10 });
      g.poly([1220, 0, 960, 0, 660, 300, 1040, 300], true).fill({ color: 0xfff6c9, alpha: 0.10 });
    } else {
      g.circle(1120, 60, 34).fill(0xfff3a0);
      g.circle(1120, 60, 34).stroke({ width: 3, color: 0xffe27a });
    }
    // Stands: four rounded bands around the pitch.
    const px = sx(0), py = sy(0), pw = PITCH_W * SCALE, ph = PITCH_H * SCALE;
    const stand = (x, y, w, h) => {
      g.roundRect(x, y, w, h, 10).fill(st.stand);
      g.roundRect(x, y, w, h, 10).stroke({ width: 2, color: 0x000000, alpha: 0.25 });
    };
    stand(px - 52, py - 46, pw + 104, 34);   // top
    stand(px - 52, py + ph + 12, pw + 104, 34); // bottom
    stand(px - 52, py - 12, 40, ph + 24);   // left
    stand(px + pw + 12, py - 12, 40, ph + 24); // right
    this.drawCrowd(st);
    this.drawPitch(st);
  }

  drawCrowd(st) {
    const rnd = mulberry32(99);
    const shirtColors = [0xffffff, 0xffd23f, 0xef476f, 0x118ab2, 0x06d6a0, 0xff8c42, 0xc77dff, 0x8ac926];
    const px = sx(0), py = sy(0), pw = PITCH_W * SCALE, ph = PITCH_H * SCALE;
    const dots = [];
    const band = (x0, y0, w, h) => {
      for (let x = x0 + 5; x < x0 + w - 4; x += 9) {
        for (let y = y0 + 5; y < y0 + h - 4; y += 9) {
          if (rnd() < 0.82) dots.push({ x, y, c: shirtColors[Math.floor(rnd() * shirtColors.length)] });
        }
      }
    };
    band(px - 48, py - 42, pw + 96, 26);
    band(px - 48, py + ph + 16, pw + 96, 26);
    band(px - 48, py - 8, 32, ph + 16);
    band(px + pw + 16, py - 8, 32, ph + 16);
    const draw = (g, lift) => {
      g.clear();
      for (const d of dots) {
        const jx = lift ? (rnd() - 0.5) * 3 : 0;
        const jy = lift ? -3 - rnd() * 6 : 0;
        g.circle(d.x + jx, d.y + jy, 2.6).fill(d.c);
      }
    };
    // Re-seed for the jump layer so dots differ slightly.
    draw(this.crowdCalm, false);
    draw(this.crowdJump, true);
    this.crowdJump.visible = false;
  }

  drawPitch(st) {
    const g = this.pitchG;
    g.clear();
    const px = sx(0), py = sy(0), pw = PITCH_W * SCALE, ph = PITCH_H * SCALE;
    // Mowing stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      g.rect(px + (pw / stripes) * i, py, pw / stripes + 1, ph)
        .fill(i % 2 === 0 ? st.grassA : st.grassB);
    }
    // Outer border.
    g.rect(px, py, pw, ph).stroke({ width: 3, color: st.line });
    // Halfway line + centre circle + spot.
    g.moveTo(px + pw / 2, py).lineTo(px + pw / 2, py + ph).stroke({ width: 3, color: st.line });
    g.circle(px + pw / 2, py + ph / 2, 74).stroke({ width: 3, color: st.line });
    g.circle(px + pw / 2, py + ph / 2, 4).fill(st.line);
    // Penalty boxes + six-yard boxes + arcs + spots.
    const boxW = 132, boxH = 300, sixW = 52, sixH = 170;
    for (const side of [0, 1]) {
      const bx = side === 0 ? px : px + pw - boxW;
      const cy = py + ph / 2;
      g.rect(bx, cy - boxH / 2, boxW, boxH).stroke({ width: 3, color: st.line });
      const sx6 = side === 0 ? px : px + pw - sixW;
      g.rect(sx6, cy - sixH / 2, sixW, sixH).stroke({ width: 3, color: st.line });
      const spotX = side === 0 ? px + 96 : px + pw - 96;
      g.circle(spotX, cy, 4).fill(st.line);
      // Penalty-box arc as an explicit polyline: Graphics.arc() links from the
      // previous path point with a long stray line, so arcs are hand-built.
      const a0 = side === 0 ? -0.9 : Math.PI - 0.9;
      const a1 = side === 0 ? 0.9 : Math.PI + 0.9;
      const arcPts = [];
      for (let k = 0; k <= 16; k++) {
        const a = a0 + ((a1 - a0) * k) / 16;
        arcPts.push(spotX + 62 * Math.cos(a), cy + 62 * Math.sin(a));
      }
      g.poly(arcPts, false).stroke({ width: 3, color: st.line });
      g.circle(spotX, cy, 4).fill(st.line);
    }
    // Goals: frame + net.
    for (const side of [0, 1]) {
      const gx = side === 0 ? px - 24 : px + pw;
      const gy0 = py + ph / 2 - GOAL_HALF * SCALE;
      const gy1 = py + ph / 2 + GOAL_HALF * SCALE;
      g.rect(gx, gy0, 24, gy1 - gy0).fill({ color: 0xffffff, alpha: 0.16 });
      g.rect(gx, gy0, 24, gy1 - gy0).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
      for (let y = gy0 + 8; y < gy1; y += 10) {
        g.moveTo(gx, y).lineTo(gx + 24, y).stroke({ width: 1, color: 0xffffff, alpha: 0.35 });
      }
      for (let x = gx + 8; x < gx + 24; x += 8) {
        g.moveTo(x, gy0).lineTo(x, gy1).stroke({ width: 1, color: 0xffffff, alpha: 0.35 });
      }
      // Posts.
      g.circle(px + (side === 0 ? 0 : pw), gy0, 5).fill(0xffffff);
      g.circle(px + (side === 0 ? 0 : pw), gy1, 5).fill(0xffffff);
    }
    // Corner arcs (explicit polylines — see the penalty-arc note above).
    for (const [cx, cy, a0, a1] of [
      [px, py, 0, Math.PI / 2], [px + pw, py, Math.PI / 2, Math.PI],
      [px, py + ph, -Math.PI / 2, 0], [px + pw, py + ph, Math.PI, Math.PI * 1.5],
    ]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const a = a0 + ((a1 - a0) * k) / 8;
        pts.push(cx + 12 * Math.cos(a), cy + 12 * Math.sin(a));
      }
      g.poly(pts, false).stroke({ width: 3, color: st.line });
    }
  }

  // ---- match actors --------------------------------------------------------
  buildMatchActors(match) {
    // Clear old.
    for (const v of this.playerViews) v.destroy({ children: true });
    this.playerViews = [];
    if (this.ballView) { this.ballView.destroy({ children: true }); this.ballView = null; }
    if (this.ballShadow) { this.ballShadow.destroy(); this.ballShadow = null; }
    for (const p of match.players) {
      const team = p.team === 0 ? match.home : match.away;
      const c = new Container();
      const shadow = new Graphics().ellipse(0, 12, 14, 5).fill({ color: 0x000000, alpha: 0.28 });
      const body = new Graphics()
        .circle(0, 0, 15).fill(team.color)
        .circle(0, 0, 15).stroke({ width: 2.5, color: team.dark });
      const ring = new Graphics().circle(0, 0, 20).stroke({ width: 2.5, color: 0xffffff, alpha: 0.9 });
      ring.visible = false;
      const num = new Text({ text: String(p.number), style: { fontFamily: 'Arial, sans-serif', fontSize: 12, fontWeight: 'bold', fill: 0xffffff, stroke: { color: 0x000000, width: 3 } } });
      num.anchor.set(0.5);
      // Direction tick.
      const tick = new Graphics().moveTo(0, 0).lineTo(20, 0).stroke({ width: 3, color: 0xffffff, alpha: 0.85 });
      tick.visible = false;
      c.addChild(shadow, body, tick, num, ring);
      c.userData = { shadow, body, ring, num, tick, team };
      this.playG.addChild(c);
      this.playerViews.push(c);
    }
    this.ballShadow = new Graphics().ellipse(0, 0, 9, 3.5).fill({ color: 0x000000, alpha: 0.3 });
    this.playG.addChild(this.ballShadow);
    this.ballView = new Container();
    const ballBody = new Graphics()
      .circle(0, 0, 8.5).fill(0xffffff)
      .circle(0, 0, 8.5).stroke({ width: 1.5, color: 0x9aa0a6 });
    const spots = new Graphics()
      .circle(-3, -2, 1.8).fill(0x222222)
      .circle(3, 2, 1.8).fill(0x222222)
      .circle(2, -3.5, 1.4).fill(0x222222);
    this.ballView.addChild(ballBody, spots);
    this.ballView.userData = { spots };
    this.playG.addChild(this.ballView);
  }

  syncMatch(match, dt) {
    // Players.
    for (let i = 0; i < match.players.length; i++) {
      const p = match.players[i];
      const v = this.playerViews[i];
      if (!v) continue;
      v.position.set(sx(p.x), sy(p.y));
      const u = v.userData;
      const isControlled = i === match.controlled && p.team === match.controlTeam && match.phase !== 'fulltime';
      u.ring.visible = isControlled;
      u.tick.visible = isControlled;
      u.tick.rotation = p.angle;
      // GK dive lean.
      v.rotation = p.diveT > 0 ? (p.team === 0 ? -0.35 : 0.35) * (p.diveT / 0.4) : 0;
      v.scale.set(1);
    }
    // Ball.
    if (this.ballView) {
      const b = match.ball;
      const lift = b.z * 34;
      this.ballView.position.set(sx(b.x), sy(b.y) - lift);
      const s = 1 + b.z * 0.35;
      this.ballView.scale.set(s);
      this.ballView.userData.spots.rotation = b.spin;
      this.ballShadow.position.set(sx(b.x), sy(b.y) + 6);
      this.ballShadow.scale.set(Math.max(0.5, 1 - b.z));
    }
    // Crowd excitement.
    this.excitement = Math.max(0, this.excitement - dt * 0.45);
    this.crowdTimer += dt;
    if (this.excitement > 0.25 && this.crowdTimer > 0.12) {
      this.crowdTimer = 0;
      this.crowdJump.visible = !this.crowdJump.visible;
      this.crowdCalm.visible = !this.crowdJump.visible;
    } else if (this.excitement <= 0.25) {
      this.crowdJump.visible = false;
      this.crowdCalm.visible = true;
    }
    this.updateParticles(dt);
    this.updateBanner(dt);
  }

  goalBurst(teamColor) {
    this.excitement = 1;
    const rnd = mulberry32((Math.random() * 1e9) | 0);
    const colors = [0xffd23f, 0xef476f, 0x06d6a0, 0x118ab2, 0xffffff, teamColor];
    for (let i = 0; i < 150; i++) {
      this.particles.push({
        x: VIEW_W / 2 + (rnd() - 0.5) * 500,
        y: 180 + (rnd() - 0.5) * 60,
        vx: (rnd() - 0.5) * 320, vy: 40 + rnd() * 160,
        rot: rnd() * Math.PI, vr: (rnd() - 0.5) * 8,
        life: 1.6 + rnd() * 0.8, color: colors[i % colors.length],
        w: 5 + rnd() * 5, h: 3 + rnd() * 4,
      });
    }
  }

  updateParticles(dt) {
    if (!this.particles.length) { this.fxG.clear(); return; }
    const g = this.fxG;
    g.clear();
    this.particles = this.particles.filter(pt => {
      pt.life -= dt;
      if (pt.life <= 0) return false;
      pt.vy += 260 * dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.rot += pt.vr * dt;
      g.save();
      g.translateTransform(pt.x, pt.y);
      g.rotateTransform(pt.rot);
      g.rect(-pt.w / 2, -pt.h / 2, pt.w, pt.h).fill({ color: pt.color, alpha: Math.min(1, pt.life) });
      g.restore();
      return true;
    });
  }

  // ---- HUD ------------------------------------------------------------------
  buildHud() {
    const g = this.hudG;
    // Top bar.
    const bar = new Graphics()
      .roundRect(VIEW_W / 2 - 260, 8, 520, 46, 12).fill({ color: 0x0d1420, alpha: 0.88 })
      .roundRect(VIEW_W / 2 - 260, 8, 520, 46, 12).stroke({ width: 2, color: 0xffffff, alpha: 0.25 });
    g.addChild(bar);
    const mk = (text, size, fill, bold = true) => new Text({ text, style: { fontFamily: 'Arial, sans-serif', fontSize: size, fontWeight: bold ? 'bold' : 'normal', fill } });
    this.hud.homeName = mk('HOME', 18, 0xffffff); this.hud.homeName.anchor.set(1, 0.5); this.hud.homeName.position.set(VIEW_W / 2 - 108, 31);
    this.hud.awayName = mk('AWAY', 18, 0xffffff); this.hud.awayName.anchor.set(0, 0.5); this.hud.awayName.position.set(VIEW_W / 2 + 108, 31);
    this.hud.score = mk('0 - 0', 24, 0xffd23f); this.hud.score.anchor.set(0.5); this.hud.score.position.set(VIEW_W / 2, 31);
    this.hud.clock = mk("00:00", 15, 0xbfe3ff); this.hud.clock.anchor.set(0.5); this.hud.clock.position.set(VIEW_W / 2, 43);
    this.hud.score.position.set(VIEW_W / 2, 25);
    this.hud.mode = mk('', 13, 0x9fb4c8, false); this.hud.mode.anchor.set(0, 0.5); this.hud.mode.position.set(16, 31);
    this.hud.diff = mk('', 13, 0x9fb4c8, false); this.hud.diff.anchor.set(1, 0.5); this.hud.diff.position.set(VIEW_W - 16, 31);
    // Home/away colour chips.
    this.hud.homeChip = new Graphics(); this.hud.homeChip.position.set(VIEW_W / 2 - 140, 31);
    this.hud.awayChip = new Graphics(); this.hud.awayChip.position.set(VIEW_W / 2 + 140, 31);
    g.addChild(this.hud.homeChip, this.hud.awayChip, this.hud.homeName, this.hud.awayName, this.hud.score, this.hud.clock, this.hud.mode, this.hud.diff);
    // Stamina bar (bottom-left).
    const stamBg = new Graphics().roundRect(16, VIEW_H - 34, 150, 10, 5).fill({ color: 0x000000, alpha: 0.55 });
    this.hud.stam = new Graphics();
    this.hud.stamLabel = mk('SPRINT', 11, 0xffffff, false);
    this.hud.stamLabel.position.set(16, VIEW_H - 52);
    g.addChild(stamBg, this.hud.stam, this.hud.stamLabel);
    // Commentary ticker (bottom centre).
    const tickBg = new Graphics().roundRect(VIEW_W / 2 - 330, VIEW_H - 36, 660, 26, 13).fill({ color: 0x0d1420, alpha: 0.85 });
    this.hud.comment = mk('', 13, 0xffffff, false);
    this.hud.comment.anchor.set(0.5);
    this.hud.comment.position.set(VIEW_W / 2, VIEW_H - 23);
    g.addChild(tickBg, this.hud.comment);
    // Banner (goal / kickoff / full-time).
    this.bannerText = mk('', 64, 0xffd23f);
    this.bannerText.anchor.set(0.5);
    this.bannerText.position.set(VIEW_W / 2, VIEW_H / 2 - 30);
    this.bannerSub = mk('', 22, 0xffffff);
    this.bannerSub.anchor.set(0.5);
    this.bannerSub.position.set(VIEW_W / 2, VIEW_H / 2 + 22);
    this.bannerG.addChild(this.bannerText, this.bannerSub);
    this.bannerG.visible = false;
  }

  setScoreboard(match, modeLabel, diffLabel) {
    const h = this.hud;
    h.homeName.text = match.home.short;
    h.awayName.text = match.away.short;
    h.score.text = `${match.score[0]} - ${match.score[1]}`;
    h.mode.text = modeLabel;
    h.diff.text = diffLabel;
    h.homeChip.clear();
    h.homeChip.circle(0, 0, 9).fill(match.home.color);
    h.homeChip.circle(0, 0, 9).stroke({ width: 2, color: 0xffffff });
    h.awayChip.clear();
    h.awayChip.circle(0, 0, 9).fill(match.away.color);
    h.awayChip.circle(0, 0, 9).stroke({ width: 2, color: 0xffffff });
  }

  updateHud(match) {
    const h = this.hud;
    const s = `${match.score[0]} - ${match.score[1]}`;
    if (h.score.text !== s) h.score.text = s;
    const total = Math.max(0, Math.ceil(match.clock));
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    const clockStr = `${mm}:${ss}`;
    if (h.clock.text !== clockStr) h.clock.text = clockStr;
    if (h.comment.text !== match.commentary) h.comment.text = match.commentary;
    const me = match.players[match.controlled];
    const stam = me ? me.stamina / 100 : 1;
    h.stam.clear();
    h.stam.roundRect(16, VIEW_H - 34, 150 * stam, 10, 5).fill(stam > 0.3 ? 0x06d6a0 : 0xef476f);
    h.stam.visible = match.phase !== 'fulltime';
  }

  showBanner(text, sub, color = 0xffd23f) {
    this.bannerText.text = text;
    this.bannerText.style.fill = color;
    this.bannerSub.text = sub || '';
    this.bannerG.visible = true;
    this.bannerT = 0;
  }
  hideBanner() { this.bannerG.visible = false; }
  updateBanner(dt) {
    if (!this.bannerG.visible) return;
    this.bannerT += dt;
    const pop = this.bannerT < 0.25 ? 0.6 + (this.bannerT / 0.25) * 0.5 : 1.1 - Math.min(0.1, (this.bannerT - 0.25) * 0.05);
    this.bannerText.scale.set(pop);
    this.bannerSub.alpha = Math.min(1, this.bannerT * 4);
  }

  setHudVisible(v) { this.hudG.visible = v; }
}
