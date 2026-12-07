// Golden Boot Cup — menus, overlays and the penalty-shootout scene (PixiJS).
const { Container, Graphics, Text } = window.PIXI;
import { TEAMS, STADIUMS, DIFFICULTIES, MODES } from './data.js';
import { VIEW_W, VIEW_H } from './render.js';

const PANEL = 0x0d1420;

function label(text, size, fill = 0xffffff, bold = true) {
  return new Text({ text, style: { fontFamily: 'Arial, sans-serif', fontSize: size, fontWeight: bold ? 'bold' : 'normal', fill } });
}

export function makeButton(text, w, h, opts = {}) {
  const c = new Container();
  const bg = new Graphics();
  const fill = opts.fill ?? 0x1b6fd0;
  const draw = (hover) => {
    bg.clear();
    bg.roundRect(0, 0, w, h, 10).fill(hover ? (opts.hover ?? 0x2b8aee) : fill);
    bg.roundRect(0, 0, w, h, 10).stroke({ width: opts.selected ? 3 : 2, color: opts.selected ? 0xffd23f : 0xffffff, alpha: opts.selected ? 1 : 0.35 });
  };
  draw(false);
  const t = label(text, opts.fontSize ?? 16, opts.textColor ?? 0xffffff);
  t.anchor.set(0.5);
  t.position.set(w / 2, h / 2 + 1);
  c.addChild(bg, t);
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.on('pointerover', () => draw(true));
  c.on('pointerout', () => draw(false));
  c.on('pointertap', () => { if (opts.onTap) opts.onTap(); });
  c.userData = { draw, setSelected(s) { opts.selected = s; draw(false); } };
  return c;
}

function panel(x, y, w, h, alpha = 0.92) {
  const g = new Graphics()
    .roundRect(x, y, w, h, 16).fill({ color: PANEL, alpha })
    .roundRect(x, y, w, h, 16).stroke({ width: 2, color: 0xffffff, alpha: 0.3 });
  return g;
}

function teamChip(team, r = 12) {
  const g = new Graphics()
    .circle(0, 0, r).fill(team.color)
    .circle(0, 0, r).stroke({ width: 2, color: 0xffffff });
  return g;
}

export class MenuUI {
  constructor(app, cb) {
    this.app = app;
    this.cb = cb; // { onPlay(config), onQuit(), onResume(), onRestart(), onMenu(), onContinue(), onRematch() }
    this.root = new Container();
    app.stage.addChild(this.root);
    this.sel = { mode: 'quick', home: 0, away: 1, stadium: 0, diff: 1 };
    this.buildMenu();
    this.buildPause();
    this.buildFulltime();
    this.buildBracket();
    this.buildTrophy();
    this.show('menu');
  }

  show(which) {
    this.menuC.visible = which === 'menu';
    this.pauseC.visible = which === 'pause';
    this.fullC.visible = which === 'fulltime';
    this.bracketC.visible = which === 'bracket';
    this.trophyC.visible = which === 'trophy';
    this.current = which;
  }
  hideAll() { this.show('none'); }

  // ---- main menu ----------------------------------------------------------
  buildMenu() {
    const c = new Container();
    this.root.addChild(c);
    this.menuC = c;
    // Backdrop: green gradient bands + big ball.
    const bg = new Graphics();
    for (let i = 0; i < 12; i++) bg.rect(0, i * 60, VIEW_W, 60).fill(i % 2 ? 0x1e6b34 : 0x22803c);
    bg.circle(VIEW_W - 180, 150, 110).fill({ color: 0xffffff, alpha: 0.08 });
    bg.circle(VIEW_W - 180, 150, 110).stroke({ width: 3, color: 0xffffff, alpha: 0.25 });
    bg.moveTo(0, 0).lineTo(VIEW_W, VIEW_H).stroke({ width: 2, color: 0xffffff, alpha: 0.06 });
    c.addChild(bg);

    const title = label('GOLDEN BOOT CUP', 58, 0xffd23f);
    title.anchor.set(0.5, 0);
    title.position.set(VIEW_W / 2, 26);
    const sub = label('Street to stadium soccer — pick a team, pick a stage, lift the cup.', 17, 0xffffff, false);
    sub.anchor.set(0.5, 0);
    sub.position.set(VIEW_W / 2, 96);
    c.addChild(title, sub);

    // Mode buttons.
    this.modeBtns = [];
    MODES.forEach((m, i) => {
      const b = makeButton(m.name, 250, 46, { fill: 0x14532d, onTap: () => { this.sel.mode = m.id; this.refreshMenu(); } });
      b.position.set(VIEW_W / 2 - 390 + i * 265, 140);
      b.userData.setMode = (on) => b.userData.setSelected(on);
      this.modeBtns.push(b);
      c.addChild(b);
    });
    this.modeDesc = label('', 14, 0xd7e6f5, false);
    this.modeDesc.anchor.set(0.5, 0);
    this.modeDesc.position.set(VIEW_W / 2, 192);
    c.addChild(this.modeDesc);

    // Team pickers: two columns of 4.
    const mkTeamRow = (side, x0) => {
      const head = label(side === 'home' ? 'YOUR TEAM' : 'OPPONENT', 14, 0xffd23f);
      head.position.set(x0, 226);
      c.addChild(head);
      const btns = [];
      TEAMS.forEach((t, i) => {
        const b = makeButton(`${t.short}  ${t.name}`, 300, 34, {
          fill: 0x1c2b4a, fontSize: 14,
          onTap: () => { this.sel[side] = i; if (this.sel.home === this.sel.away) this.sel[side === 'home' ? 'away' : 'home'] = (i + 1) % 8; this.refreshMenu(); },
        });
        const chip = teamChip(t, 9);
        chip.position.set(18, 17);
        b.addChild(chip);
        b.position.set(x0, 252 + i * 40);
        btns.push(b);
        c.addChild(b);
      });
      return btns;
    };
    this.homeBtns = mkTeamRow('home', 90);
    this.awayBtns = mkTeamRow('away', 890);

    // Centre: stadium + difficulty + play.
    const cx = VIEW_W / 2;
    const stadHead = label('STADIUM', 14, 0xffd23f);
    stadHead.anchor.set(0.5, 0);
    stadHead.position.set(cx, 226);
    c.addChild(stadHead);
    this.stadBtns = [];
    STADIUMS.forEach((s, i) => {
      const b = makeButton(s.name, 210, 34, { fill: 0x1c2b4a, fontSize: 14, onTap: () => { this.sel.stadium = i; this.refreshMenu(); } });
      b.position.set(cx - 105, 252 + i * 40);
      this.stadBtns.push(b);
      c.addChild(b);
    });
    this.stadDesc = label('', 13, 0xd7e6f5, false);
    this.stadDesc.anchor.set(0.5, 0);
    this.stadDesc.position.set(cx, 416);
    c.addChild(this.stadDesc);

    const diffHead = label('DIFFICULTY', 14, 0xffd23f);
    diffHead.anchor.set(0.5, 0);
    diffHead.position.set(cx, 446);
    c.addChild(diffHead);
    this.diffBtns = [];
    DIFFICULTIES.forEach((d, i) => {
      const b = makeButton(d.name, 120, 34, { fill: 0x1c2b4a, fontSize: 14, onTap: () => { this.sel.diff = i; this.refreshMenu(); } });
      b.position.set(cx - 190 + i * 135, 472);
      this.diffBtns.push(b);
      c.addChild(b);
    });
    this.diffDesc = label('', 13, 0xd7e6f5, false);
    this.diffDesc.anchor.set(0.5, 0);
    this.diffDesc.position.set(cx, 512);
    c.addChild(this.diffDesc);

    const play = makeButton('▶  KICK OFF', 260, 54, { fill: 0xd7263d, hover: 0xef476f, fontSize: 22, onTap: () => this.cb.onPlay({ ...this.sel }) });
    play.position.set(cx - 130, 548);
    c.addChild(play);

    const foot = label('WASD / arrows move · SPACE shoot · X pass · SHIFT sprint · C switch player · P pause · M mute', 13, 0xcfe0ee, false);
    foot.anchor.set(0.5, 0);
    foot.position.set(cx, 622);
    c.addChild(foot);
    const foot2 = label('Quick Match 2:00 · Cup: quarters → semis → final · Shootout: best of five', 13, 0x9fb4c8, false);
    foot2.anchor.set(0.5, 0);
    foot2.position.set(cx, 648);
    c.addChild(foot2);

    this.refreshMenu();
  }

  refreshMenu() {
    const s = this.sel;
    this.modeBtns.forEach((b, i) => b.userData.setSelected(MODES[i].id === s.mode));
    this.modeDesc.text = MODES.find(m => m.id === s.mode).desc;
    this.homeBtns.forEach((b, i) => b.userData.setSelected(i === s.home));
    this.awayBtns.forEach((b, i) => b.userData.setSelected(i === s.away));
    this.stadBtns.forEach((b, i) => b.userData.setSelected(i === s.stadium));
    this.stadDesc.text = STADIUMS[s.stadium].sub;
    this.diffBtns.forEach((b, i) => b.userData.setSelected(i === s.diff));
    this.diffDesc.text = DIFFICULTIES[s.diff].desc;
  }

  // ---- pause ---------------------------------------------------------------
  buildPause() {
    const c = new Container();
    this.root.addChild(c);
    this.pauseC = c;
    const dim = new Graphics().rect(0, 0, VIEW_W, VIEW_H).fill({ color: 0x000000, alpha: 0.55 });
    c.addChild(dim, panel(VIEW_W / 2 - 220, 190, 440, 330));
    const t = label('PAUSED', 40, 0xffd23f);
    t.anchor.set(0.5, 0); t.position.set(VIEW_W / 2, 210);
    c.addChild(t);
    const mk = (text, y, fn, fill) => {
      const b = makeButton(text, 280, 44, { fill: fill ?? 0x1b6fd0, onTap: fn });
      b.position.set(VIEW_W / 2 - 140, y);
      c.addChild(b);
    };
    mk('Resume', 280, () => this.cb.onResume());
    mk('Restart match', 336, () => this.cb.onRestart());
    mk('Mute / unmute  (M)', 392, () => this.cb.onMute(), 0x14532d);
    mk('Quit to menu', 448, () => this.cb.onMenu(), 0x5b2333);
  }

  // ---- full-time ------------------------------------------------------------
  buildFulltime() {
    const c = new Container();
    this.root.addChild(c);
    this.fullC = c;
    const dim = new Graphics().rect(0, 0, VIEW_W, VIEW_H).fill({ color: 0x000000, alpha: 0.55 });
    c.addChild(dim, panel(VIEW_W / 2 - 300, 130, 600, 430));
    this.fullTitle = label('', 44, 0xffd23f);
    this.fullTitle.anchor.set(0.5, 0);
    this.fullTitle.position.set(VIEW_W / 2, 152);
    this.fullScore = label('', 40, 0xffffff);
    this.fullScore.anchor.set(0.5, 0);
    this.fullScore.position.set(VIEW_W / 2, 210);
    this.fullDetail = label('', 16, 0xd7e6f5, false);
    this.fullDetail.anchor.set(0.5, 0);
    this.fullDetail.position.set(VIEW_W / 2, 272);
    this.fullScorers = label('', 14, 0x9fb4c8, false);
    this.fullScorers.anchor.set(0.5, 0);
    this.fullScorers.position.set(VIEW_W / 2, 306);
    c.addChild(this.fullTitle, this.fullScore, this.fullDetail, this.fullScorers);
    this.fullBtns = new Container();
    c.addChild(this.fullBtns);
  }

  showFulltime({ title, score, detail, scorers, buttons }) {
    this.fullTitle.text = title;
    this.fullScore.text = score;
    this.fullDetail.text = detail;
    this.fullScorers.text = scorers || '';
    this.fullBtns.removeChildren();
    buttons.forEach((b, i) => {
      const btn = makeButton(b.text, 220, 48, { fill: b.fill ?? 0x1b6fd0, fontSize: 17, onTap: b.onTap });
      btn.position.set(VIEW_W / 2 - 240 + i * 250, 470);
      this.fullBtns.addChild(btn);
    });
    this.show('fulltime');
  }

  // ---- cup bracket ----------------------------------------------------------
  buildBracket() {
    const c = new Container();
    this.root.addChild(c);
    this.bracketC = c;
    c.addChild(new Graphics().rect(0, 0, VIEW_W, VIEW_H).fill({ color: 0x0b1026, alpha: 0.96 }));
    const t = label('GOLDEN BOOT CUP', 40, 0xffd23f);
    t.anchor.set(0.5, 0); t.position.set(VIEW_W / 2, 30);
    c.addChild(t);
    this.bracketTitle = label('', 18, 0xffffff, false);
    this.bracketTitle.anchor.set(0.5, 0);
    this.bracketTitle.position.set(VIEW_W / 2, 84);
    c.addChild(this.bracketTitle);
    this.bracketBox = new Container();
    c.addChild(this.bracketBox);
    this.bracketBtns = new Container();
    c.addChild(this.bracketBtns);
  }

  showBracket({ title, rounds, nextLabel, onNext, onMenu }) {
    this.bracketTitle.text = title;
    const box = this.bracketBox;
    box.removeChildren();
    const colW = 300, x0 = 90;
    rounds.forEach((round, ri) => {
      const head = label(round.name, 16, 0xffd23f);
      head.position.set(x0 + ri * colW, 130);
      box.addChild(head);
      round.games.forEach((g, gi) => {
        const y = 160 + gi * 64;
        const row = new Graphics().roundRect(x0 + ri * colW, y, 270, 52, 8).fill({ color: 0x1c2b4a, alpha: 0.9 });
        box.addChild(row);
        const hn = g.home === null || g.home === undefined ? 'TBD' : TEAMS[g.home].short;
        const an = g.away === null || g.away === undefined ? 'TBD' : TEAMS[g.away].short;
        const ht = label(`${hn} ${g.hs ?? '–'}`, 14, g.winner === 0 ? 0xffd23f : 0xffffff);
        ht.position.set(x0 + ri * colW + 12, y + 5);
        const at = label(`${an} ${g.as ?? '–'}`, 14, g.winner === 1 ? 0xffd23f : 0xffffff);
        at.position.set(x0 + ri * colW + 12, y + 28);
        box.addChild(ht, at);
        if (g.note) {
          const nt = label(g.note, 11, 0x9fb4c8, false);
          nt.position.set(x0 + ri * colW + 150, y + 18);
          box.addChild(nt);
        }
      });
    });
    this.bracketBtns.removeChildren();
    if (nextLabel) {
      const b = makeButton(nextLabel, 300, 52, { fill: 0xd7263d, hover: 0xef476f, fontSize: 19, onTap: onNext });
      b.position.set(VIEW_W / 2 - 310, 600);
      this.bracketBtns.addChild(b);
    }
    const m = makeButton('Back to menu', 220, 52, { fill: 0x1c2b4a, fontSize: 17, onTap: onMenu });
    m.position.set(VIEW_W / 2 + 10, 600);
    this.bracketBtns.addChild(m);
    this.show('bracket');
  }

  // ---- trophy ----------------------------------------------------------------
  buildTrophy() {
    const c = new Container();
    this.root.addChild(c);
    this.trophyC = c;
    c.addChild(new Graphics().rect(0, 0, VIEW_W, VIEW_H).fill({ color: 0x0b1026, alpha: 0.96 }));
    const cup = new Graphics();
    // Trophy: cup body + handles + stem + base.
    cup.moveTo(520, 180).lineTo(760, 180).lineTo(730, 330).lineTo(550, 330).closePath().fill(0xffd23f);
    cup.moveTo(520, 200).bezierCurveTo(430, 200, 430, 300, 530, 300).stroke({ width: 14, color: 0xffd23f });
    cup.moveTo(760, 200).bezierCurveTo(850, 200, 850, 300, 750, 300).stroke({ width: 14, color: 0xffd23f });
    cup.rect(620, 330, 40, 60).fill(0xffd23f);
    cup.roundRect(560, 390, 160, 26, 6).fill(0xffd23f);
    cup.star(640, 255, 5, 42, 18).fill(0xfff3a0);
    c.addChild(cup);
    const t = label('CHAMPIONS!', 54, 0xffd23f);
    t.anchor.set(0.5, 0); t.position.set(VIEW_W / 2, 440);
    this.trophyTeam = label('', 26, 0xffffff);
    this.trophyTeam.anchor.set(0.5, 0);
    this.trophyTeam.position.set(VIEW_W / 2, 510);
    this.trophyDetail = label('', 16, 0xd7e6f5, false);
    this.trophyDetail.anchor.set(0.5, 0);
    this.trophyDetail.position.set(VIEW_W / 2, 550);
    c.addChild(t, this.trophyTeam, this.trophyDetail);
    const again = makeButton('Play again', 220, 50, { fill: 0x1b6fd0, fontSize: 18, onTap: () => this.cb.onMenu() });
    again.position.set(VIEW_W / 2 - 110, 600);
    c.addChild(again);
  }

  showTrophy(teamName, detail) {
    this.trophyTeam.text = teamName;
    this.trophyDetail.text = detail;
    this.show('trophy');
  }
}

// ---- penalty shootout scene -------------------------------------------------
export class ShootoutView {
  constructor(app) {
    this.app = app;
    this.root = new Container();
    app.stage.addChild(this.root);
    this.root.visible = false;
    this.build();
  }

  build() {
    const g = new Graphics();
    // Night backdrop + stands.
    g.rect(0, 0, VIEW_W, VIEW_H).fill(0x0b1026);
    g.roundRect(60, 60, VIEW_W - 120, 120, 12).fill(0x1c2b4a);
    const rnd = (seed => { let a = seed; return () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; }; })(5);
    const cols = [0xffffff, 0xffd23f, 0xef476f, 0x06d6a0, 0x118ab2];
    for (let x = 80; x < VIEW_W - 80; x += 10) {
      for (let y = 80; y < 170; y += 10) {
        if (rnd() < 0.8) g.circle(x, y, 2.6).fill(cols[Math.floor(rnd() * cols.length)]);
      }
    }
    // Pitch strip.
    g.rect(60, 200, VIEW_W - 120, 460).fill(0x2f7d32);
    for (let i = 0; i < 8; i++) g.rect(60 + i * 145, 200, 145, 460).fill(i % 2 ? 0x2a702c : 0x2f7d32);
    g.rect(60, 200, VIEW_W - 120, 460).stroke({ width: 3, color: 0xffffff });
    this.root.addChild(g);
    // Goal (front view).
    this.goalG = new Graphics();
    const gx0 = VIEW_W / 2 - 260, gy0 = 240, gw = 520, gh = 190;
    this.goalG.rect(gx0, gy0, gw, gh).fill({ color: 0xffffff, alpha: 0.14 });
    this.goalG.rect(gx0, gy0, gw, gh).stroke({ width: 6, color: 0xffffff });
    for (let x = gx0 + 26; x < gx0 + gw; x += 26) this.goalG.moveTo(x, gy0).lineTo(x, gy0 + gh).stroke({ width: 1, color: 0xffffff, alpha: 0.4 });
    for (let y = gy0 + 24; y < gy0 + gh; y += 24) this.goalG.moveTo(gx0, y).lineTo(gx0 + gw, y).stroke({ width: 1, color: 0xffffff, alpha: 0.4 });
    this.root.addChild(this.goalG);
    // Keeper (circle + gloves), shooter, ball.
    this.keeper = new Container();
    const kb = new Graphics().circle(0, 0, 20).fill(0xffd23f).circle(0, 0, 20).stroke({ width: 3, color: 0x8a6d00 });
    const kn = new Text({ text: '1', style: { fontFamily: 'Arial, sans-serif', fontSize: 16, fontWeight: 'bold', fill: 0x111111 } });
    kn.anchor.set(0.5);
    this.keeper.addChild(kb, kn);
    this.root.addChild(this.keeper);
    this.shooter = new Container();
    const sb = new Graphics().circle(0, 0, 18).fill(0xd7263d).circle(0, 0, 18).stroke({ width: 3, color: 0x8f1626 });
    const sn = new Text({ text: '9', style: { fontFamily: 'Arial, sans-serif', fontSize: 15, fontWeight: 'bold', fill: 0xffffff } });
    sn.anchor.set(0.5);
    this.shooter.addChild(sb, sn);
    this.shooter.position.set(VIEW_W / 2, 600);
    this.root.addChild(this.shooter);
    this.ball = new Graphics().circle(0, 0, 10).fill(0xffffff).circle(0, 0, 10).stroke({ width: 2, color: 0x9aa0a6 });
    this.ball.position.set(VIEW_W / 2, 566);
    this.root.addChild(this.ball);
    // Aim reticle.
    this.reticle = new Graphics();
    this.root.addChild(this.reticle);
    // HUD texts.
    this.title = label('', 30, 0xffffff);
    this.title.anchor.set(0.5, 0);
    this.title.position.set(VIEW_W / 2, 668 - 660);
    this.title.position.set(VIEW_W / 2, 8);
    this.root.addChild(this.title);
    this.dots = label('', 22, 0xffd23f);
    this.dots.anchor.set(0.5, 0);
    this.dots.position.set(VIEW_W / 2, 44);
    this.root.addChild(this.dots);
    this.hint = label('Move mouse / arrows to aim · CLICK or SPACE to shoot', 14, 0xd7e6f5, false);
    this.hint.anchor.set(0.5, 0);
    this.hint.position.set(VIEW_W / 2, 690);
    this.root.addChild(this.hint);
    this.result = label('', 44, 0xffd23f);
    this.result.anchor.set(0.5);
    this.result.position.set(VIEW_W / 2, 480);
    this.root.addChild(this.result);
    // Click anywhere to shoot.
    this.root.eventMode = 'static';
    this.root.hitArea = { contains: () => true };
  }

  show() { this.root.visible = true; }
  hide() { this.root.visible = false; }

  render(state) {
    // state: { shootout, shooting: bool, aimX, aimY, phase }
    const so = state.shootout;
    const gx0 = VIEW_W / 2 - 260, gw = 520, gy0 = 240, gh = 190;
    const kx = gx0 + so.keeperX * gw;
    const ky = gy0 + gh - 26 - (so.keeperDive !== 0 ? 10 : 0);
    this.keeper.position.set(kx, ky);
    this.keeper.rotation = so.keeperDive * 0.5;
    // Ball flies toward the aim point while kicking.
    if (so.phase === 'kick') {
      const t = Math.min(1, so.phaseT / 0.6);
      const ax = gx0 + so.aimX * gw;
      const ay = gy0 + (1 - so.aimY) * gh;
      this.ball.position.set(VIEW_W / 2 + (ax - VIEW_W / 2) * t, 566 + (ay - 566) * t);
      this.ball.scale.set(1 - t * 0.45);
    } else {
      this.ball.position.set(VIEW_W / 2, 566);
      this.ball.scale.set(1);
    }
    // Reticle at aim point.
    const ax = gx0 + so.aimX * gw;
    const ay = gy0 + (1 - so.aimY) * gh;
    const r = this.reticle;
    r.clear();
    if (so.phase === 'aim' && so.turn === 0) {
      r.circle(ax, ay, 14).stroke({ width: 3, color: 0xffd23f });
      r.circle(ax, ay, 3).fill(0xffd23f);
      r.moveTo(ax - 22, ay).lineTo(ax - 8, ay).stroke({ width: 2, color: 0xffd23f });
      r.moveTo(ax + 8, ay).lineTo(ax + 22, ay).stroke({ width: 2, color: 0xffd23f });
      r.moveTo(ax, ay - 22).lineTo(ax, ay - 8).stroke({ width: 2, color: 0xffd23f });
      r.moveTo(ax, ay + 8).lineTo(ax, ay + 22).stroke({ width: 2, color: 0xffd23f });
    }
    const [a, b] = so.score();
    const dots = (arr) => arr.map(k => (k === 'goal' ? '●' : k === 'save' ? '◐' : '○')).join(' ');
    const shootingSide = so.turn === 0 ? so.playerSide : 1 - so.playerSide;
    const shootingTeam = shootingSide === 0 ? so.home : so.away;
    this.title.text = so.phase === 'done'
      ? `${so.winner === 0 ? so.home.name : so.away.name} win the shootout!`
      : `${shootingTeam.short} to shoot — Round ${Math.min(so.round, 5)}${so.round > 5 ? ' (sudden death)' : ''}`;
    this.dots.text = `${so.home.short}: ${dots(so.kicks[0]) || '—'}    ${so.away.short}: ${dots(so.kicks[1]) || '—'}`;
    this.result.text = so.phase === 'kick' || so.phase === 'result'
      ? (so.result === 'goal' ? 'GOAL!' : so.result === 'save' ? 'SAVED!' : 'MISSED!')
      : '';
    this.result.style.fill = so.result === 'goal' ? 0x06d6a0 : so.result === 'save' ? 0xffd23f : 0xef476f;
    this.hint.visible = so.phase === 'aim' && so.turn === 0;
  }
}
