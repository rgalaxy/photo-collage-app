import type Phaser from 'phaser';
import { DOLLS } from './art/fish';
import { COLORS, Look, anglerOf, hullOf } from './art/crew';
import { paintParts } from './art/paint';
import { BOAT, INK, PAINT, Part } from './art/parts';
import { FishDoll } from './bay-fish';
import { Bay, Box, Img, Spot, Spring, clamp, hex, lerp, popOut, smooth } from './bay-math';
import { ROD_LOOKS } from './art/rods';
import { CardId, FishId, STREAKS } from './fishing-data';
import { TEXT } from './fishing-text';
import { Mate, RoomEvent, isIdle, ranked } from './online/room';

const { sin, cos, PI, random, max, min } = Math;

/** Where the others are, from the first to the ninth: across the bay, and which sheet of water. They stay clear of the zones and of the big boat. */
const PLACES: Record<'tall' | 'wide', [number, number][]> = {
  tall: [[0.92, 2], [0.09, 2], [0.92, 4], [0.24, 1], [0.08, 4], [0.84, 1], [0.93, 3], [0.08, 1], [0.92, 5]],
  wide: [[0.89, 2], [0.12, 3], [0.87, 4], [0.05, 2], [0.2, 2], [0.96, 3], [0.05, 5], [0.95, 5], [0.12, 1]],
};
/** Boats are the same size as the big one, but far away. Never narrower than this many pixels. */
const FAR = { tall: 0.28, wide: 0.34 }, LEAST = 46, HULL = 252;
const SEAT = { x: -20, y: -48 };
/** Seconds of the cast, of the leap into the boat, and of a word above it. */
const THROW = 0.6, LEAP = 0.75, WORD = 1.9;
/** A seagull needs this long from the boat of the victim to the boat of the thief, in seconds. */
export const FLIGHT = 1.15;

interface Small {
  mate: Mate; color: number; box: Box; angler: Img; flame: Img; bubble: Img; star: Img; pest: Img; blot: Img; cup: Img; label: Phaser.GameObjects.Text;
  place: [number, number]; k: number; phase: number; lean: Spring; hop: Spring; look: Look; lookFor: number; fade: number; word: string; wordFor: number; inkFor: number;
  /** What the line does: since when, where to, and when the fish bites and is in. */
  line: { age: number; to: Spot; bite: number; long: number; splashed: boolean } | null;
  leap: { doll: FishDoll; age: number; from: Spot } | null;
  /** What was sent to them begins to work, so many seconds after their cast. */
  trick: { card: CardId; at: number; left: number } | null;
  /** A seagull pulls at their fish. */
  raided: number;
}

/** The other players. Between two events their boats play by themselves, so they cost no messages. */
export class CrewBoats {
  private boats = new Map<number, Small>();
  private pen!: Phaser.GameObjects.Graphics;
  private crown!: Img;
  private dolls = new Map<FishId, FishDoll>();
  private crownAt = { from: { x: 0, y: 0 }, age: 9, seat: 0 };
  private me = 0;
  /** A seagull on its way to the thief, with the loot. */
  private gull!: Img; private wing!: Img; private loot!: Phaser.GameObjects.Text;
  private flight: { from: number; to: number; age: number } | null = null;
  private starts: number | null = null;
  private all: Mate[] = [];
  /** Where the giant has its mouth, while all lines are on it. */
  giant: Spot | null = null;
  private round = 0;
  /** Of the paint, so that small boats are as sharp as big ones. */
  private sharp = 1;

  constructor(private bay: Bay, private now: () => number) {}

  build(dpr: number): void {
    this.sharp = dpr;
    this.pen = this.bay.stage.add.graphics().setDepth(156);
    this.crown = this.bay.part('crown').setDepth(181).setVisible(false);
    this.gull = this.bay.part('thief').setDepth(189).setVisible(false);
    this.wing = this.bay.part('thief-wing').setDepth(190).setVisible(false);
    this.loot = this.bay.stage.add.text(0, 0, '', { fontFamily: "'Baloo 2', sans-serif", fontStyle: '800', fontSize: '22px', color: INK, stroke: '#ffc94d', strokeThickness: 8 }).setOrigin(0.5, 0).setDepth(191).setResolution(dpr).setVisible(false);
  }

  private get tall(): boolean { return this.bay.h > this.bay.w * 1.05; }

  /** Who is there now. New ones row in, the others keep what they are doing. */
  async show(mates: Mate[], me: number, starts: number | null): Promise<void> {
    this.me = me; this.starts = starts; this.all = mates;
    const round = ++this.round, others = mates.filter(m => m.s !== me);
    for (const [seat, b] of this.boats) if (!others.some(m => m.s === seat && m.c === b.color)) { this.sink(b); this.boats.delete(seat); }
    const parts: Record<string, Part> = { 'crew-back': BOAT['boat-back'] };
    for (const m of others) { parts[`crew-hull${m.c}`] = hullOf(m.c); for (const look of ['smile', 'laugh', 'oh'] as Look[]) parts[`crew-${look}${m.c}`] = anglerOf(m.c, look); }
    await paintParts(this.bay.stage.textures, clamp(FAR.wide * this.bay.u * this.sharp * 1.15, 0.3, 1.2), parts);
    if (round !== this.round || !this.bay.stage.sys?.isActive()) return;
    for (const m of others) { const b = this.boats.get(m.s); if (b) b.mate = m; else this.boats.set(m.s, this.launch(m)); }
    this.arrange();
  }
  leave(): void { this.round++; this.land(); this.boats.forEach(b => this.sink(b)); this.boats.clear(); this.all = []; this.pen.clear(); this.crown.setVisible(false); this.crownAt.seat = 0; this.dolls.forEach(d => d.root.setVisible(false)); }
  private sink(b: Small): void { b.box.destroy(); b.label.destroy(); b.leap?.doll.root.setVisible(false); }

  private piece(key: string, part: Part): Img { const { box: [x, y, w, h], pivot: [px, py] } = part; return this.bay.stage.add.image(px, py, key).setOrigin((px - x) / w, (py - y) / h).setDisplaySize(w, h); }
  private launch(mate: Mate): Small {
    const { stage } = this.bay, box = stage.add.container(0, 0), small = (key: string, x: number, y: number, size: number): Img => { const i = this.bay.part(key).setPosition(x, y).setVisible(false); i.setScale(i.scaleX * size, i.scaleY * size).setData('size', i.scaleX); box.add(i); return i; };
    const add = (key: string, part: Part): Img => { const i = this.piece(key, part); box.add(i); return i; };
    add('crew-back', BOAT['boat-back']);
    const flame = small('flame', -104, -60, 1.5), angler = add(`crew-smile${mate.c}`, anglerOf(mate.c, 'smile'));
    add(`crew-hull${mate.c}`, hullOf(mate.c));
    const cup = small('cup', 84, -92, 1.2), pest = small('duck', 96, -150, 1), blot = small('blot', -10, -130, 1.5), bubble = stage.add.image(0, -96, 'bubble').setDisplaySize(350, 350).setVisible(false), star = small('star', -2, -290, 2);
    box.addAt(bubble, box.length - 1);
    const label = stage.add.text(0, 0, '', { fontFamily: "'Baloo 2', sans-serif", fontStyle: '800', fontSize: '17px', color: INK, stroke: PAINT.foam, strokeThickness: 6 }).setOrigin(0.5, 0).setDepth(180).setResolution(this.sharp);
    return { mate, color: mate.c, box, angler, flame, bubble, star, pest, blot, cup, label, place: [0, 0], k: 1, phase: random() * 9, lean: new Spring(0, 90, 9), hop: new Spring(0, 240, 14), look: 'smile', lookFor: 0, fade: 0, word: '', wordFor: 0, inkFor: 0, line: null, leap: null, trick: null, raided: 0 };
  }

  arrange(): void {
    const { w, u, rows } = this.bay, shape = this.tall ? 'tall' : 'wide', places = PLACES[shape];
    // By seat and not by rank, so that nobody jumps around.
    [...this.boats.values()].sort((a, b) => a.mate.s - b.mate.s).forEach((b, i) => {
      const [x, row] = places[i % places.length], k = max(FAR[shape] * u * rows[row].k, LEAST / HULL);
      b.k = k; b.place = [clamp(x * w, HULL * k * 0.52, w - HULL * k * 0.55), row];
      b.box.setDepth(rows[row].depth - 1);
    });
  }

  /** Where somebody's boat is, for the crown and for what is thrown at them. */
  spot(seat: number): Spot | null { const b = this.boats.get(seat); return b ? { x: b.box.x, y: b.box.y - 110 * b.k } : null; }

  // ------------------------------------------------------------------ events
  handle(e: RoomEvent): void {
    if (e.p) for (const p of e.p) { const b = this.boats.get(p.s); if (b) b.mate = p; this.all = this.all.map(m => (m.s === p.s ? p : m)); }
    if (e.event === 'cast') {
      const b = this.boats.get(e.s), { zones, rows } = this.bay;
      if (!b) return;
      const { x, rows: list } = zones[e.z], y = rows[list[Math.floor(random() * list.length)]].y;
      b.line = { age: 0, to: { x: lerp(x[0], x[1], random()), y: y + 6 * this.bay.u }, bite: (e.b - this.now()) / 1000, long: e.r, splashed: false };
      b.lean.kick(2.6);
      b.trick = e.hit === 'scare' || e.hit === 'tangle' ? { card: e.hit, at: e.hit === 'scare' ? THROW : max(THROW, b.line.bite) + 0.4, left: 1.7 } : null;
    } else if (e.event === 'catch') {
      const b = this.boats.get(e.s), rare = !!DOLLS[e.f] && ['moonjelly', 'seahorse', 'lanternray'].includes(e.f);
      if (!b) return;
      b.trick = null;
      if (e.by && e.wants) b.raided = 5;
      const from = b.line?.to ?? { x: b.box.x, y: b.box.y }, doll = this.doll(e.f);
      b.line = null;
      if (doll) b.leap = { doll, age: 0, from };
      this.bay.splash(from.x, from.y, 0.35);
      b.hop.kick(-420); this.face(b, e.by ? 'oh' : 'laugh', 1.4); this.say(b, `+${e.pts}`);
      if (rare) this.bay.sparkle(b.box.x, b.box.y - 60 * b.k, 18);
    } else if (e.event === 'sab') {
      const by = this.boats.get(e.by), to = this.boats.get(e.to);
      if (by && e.by !== e.to) { this.face(by, 'laugh', 2); by.hop.kick(-300); }
      if (!to || e.by === e.to) return;
      this.face(to, 'oh', 1.6); to.hop.kick(-260);
      const at = this.spot(e.to)!;
      if (e.blocked) this.bay.sparkle(at.x, at.y, 14); else { this.bay.splash(at.x, at.y + 80 * to.k, 0.6); if (e.card === 'ink') to.inkFor = e.long ?? 4; }
    } else if (e.event === 'gull') {
      const b = this.boats.get(e.s);
      if (b) { b.raided = 0; this.face(b, e.stolen ? 'oh' : 'laugh', 1.6); b.hop.kick(-300); if (e.stolen) { this.flight = { from: e.s, to: e.by, age: 0 }; this.loot.setText(`+${e.stolen}`); } else { this.say(b, TEXT.online.shoo); this.bay.sparkle(b.box.x, b.box.y - 160 * b.k, 10); } }
      else { const thief = this.boats.get(e.by); if (thief) { this.face(thief, e.stolen ? 'laugh' : 'oh', 2); if (e.stolen) this.say(thief, `+${e.stolen}`); } }
    } else if (e.event === 'duel') { e.won.forEach((w, i) => { const b = this.boats.get(w.s); if (!b || !w.prize) return; this.say(b, `+${w.prize}`); this.face(b, i ? 'smile' : 'laugh', 2.4); if (!i) b.hop.kick(-480); }); }
    else if (e.event === 'hunt') { for (const w of e.won) { const b = this.boats.get(w.s); if (b) { this.say(b, `+${w.prize}`); this.face(b, 'laugh', 2); b.hop.kick(-420); } } }
    else if (e.event === 'pick') this.boats.get(e.s)?.hop.kick(-260);
  }
  /** Where a seagull lands: on a small boat, or on the big one. */
  private nest(seat: number): Spot & { size: number } {
    const { boatAt, u } = this.bay, b = this.boats.get(seat);
    return b ? { x: b.box.x, y: b.box.y - 170 * b.k, size: max(0.5 * u, 1.3 * b.k) } : { x: boatAt.x + 70 * u, y: boatAt.y - 210 * u, size: 0.86 * u };
  }
  private land(): void { this.flight = null; for (const i of [this.gull, this.wing, this.loot]) i.setVisible(false); }
  private fly(dt: number, t: number): void {
    const f = this.flight;
    if (!f) return;
    const { bay } = this, from = this.nest(f.from), to = this.nest(f.to), age = (f.age += dt), p = smooth((age - 0.2) / (FLIGHT - 0.2)), way = to.x < from.x ? -1 : 1;
    if (age >= FLIGHT) {
      bay.sparkle(to.x, to.y, 12);
      const thief = this.boats.get(f.to);
      if (thief) { this.face(thief, 'laugh', 1.8); this.say(thief, this.loot.text); thief.hop.kick(-300); }
      this.land();
      return;
    }
    const x = lerp(from.x, to.x, p), y = lerp(from.y, to.y, p) - sin(p * PI) * 70 * bay.u, size = lerp(from.size, to.size, p), flap = sin(t * 22);
    bay.fitPart(this.gull, 'thief', size); bay.fitPart(this.wing, 'thief-wing', size);
    this.gull.setVisible(true).setPosition(x, y).setRotation(way * -0.08); this.gull.scaleX *= way;
    this.wing.setVisible(true).setPosition(x - way * 2 * bay.u, y - 4 * bay.u); this.wing.scaleX *= way; this.wing.scaleY *= lerp(-0.55, 1, flap * 0.5 + 0.5);
    this.loot.setVisible(true).setPosition(x, y + 26 * size);
  }
  private face(b: Small, look: Look, long: number): void { b.look = look; b.lookFor = long; }
  private say(b: Small, word: string): void { b.word = word; b.wordFor = WORD; }
  /** One doll of each kind is enough. When it is in the air already, there is only a splash. */
  private doll(id: FishId): FishDoll | null {
    let d = this.dolls.get(id);
    if (!d) { d = new FishDoll(this.bay, id); this.dolls.set(id, d); }
    return d.root.visible ? null : d;
  }

  // ------------------------------------------------------------------ frames
  /** `crownFor` is where the crown sits on the big boat. */
  update(dt: number, t: number, crownFor: Spot): void {
    const { bay } = this, now = this.now(), g = this.pen.clear();
    if (!this.all.length) return;
    for (const b of this.boats.values()) this.move(b, dt, t, now, g);
    this.fly(dt, t);

    const top = ranked(this.all)[0], c = this.crownAt, seat = top.score > 0 ? top.s : 0, home = seat === this.me ? crownFor : this.boats.get(seat), big = seat === this.me ? 1.05 * bay.u : 0;
    if (seat !== c.seat) { c.from = c.seat ? { x: this.crown.x, y: this.crown.y } : { x: bay.w / 2, y: bay.horizon * 0.4 }; c.age = 0; c.seat = seat; }
    this.crown.setVisible(!!home);
    if (!home) return;
    c.age += dt;
    const p = smooth(c.age / 0.9), to = 'box' in home ? { x: home.box.x - 6 * home.k, y: home.box.y - 268 * home.k + min(0, home.hop.x) * home.k } : home, size = big || (home as Small).k * 1.9;
    this.crown.setPosition(lerp(c.from.x, to.x, p), lerp(c.from.y, to.y, p) - sin(p * PI) * 90 * bay.u).setRotation(p < 1 ? p * PI * 2 : sin(t * 1.4) * 0.05);
    bay.fitPart(this.crown, 'crown', size);
    if (c.age > 0.88 && c.age - dt <= 0.88) bay.sparkle(to.x, to.y, 12);
  }

  private move(b: Small, dt: number, t: number, now: number, g: Phaser.GameObjects.Graphics): void {
    const { bay } = this, { rows, u, calm } = bay, { mate, k } = b, swell = calm ? 0.4 : 1, a = t + b.phase;
    b.lean.step(dt); b.hop.step(dt);
    b.fade = lerp(b.fade, isIdle(mate, this.starts, now) ? 0.42 : 1, 1 - Math.exp(-dt * 4));
    const x = b.place[0], y = rows[b.place[1]].y + (6 + sin(a * 1.3) * 3 * swell) * u * rows[b.place[1]].k;
    b.box.setPosition(x, y).setScale(k).setRotation(sin(a * 1.05) * 0.03 * swell + b.lean.x * 0.12).setAlpha(b.fade);
    if ((b.lookFor -= dt) <= 0) b.look = 'smile';
    const key = `crew-${b.look}${b.color}`;
    if (b.angler.texture.key !== key) b.angler.setTexture(key);
    b.angler.setPosition(SEAT.x, SEAT.y + min(2, b.hop.x)).setRotation(b.lean.x * 0.5 + sin(a * 2.1) * 0.012);

    const line = b.line;
    let rod = 0.9, pull = 0;
    if (this.giant && !mate.gone) {
      // Everybody is on the same fish.
      const to = this.giant, tip = this.tip(b, rod, 0.6);
      b.line = null; pull = 0.8 + sin(a * 3) * 0.3; rod = 0.75;
      g.lineStyle(max(1, 1.5 * u), 0xfffdf7, 0.85 * b.fade).lineBetween(tip.x, tip.y, to.x + sin(a * 24) * 1.4 * u, to.y);
    } else if (line) {
      line.age += dt;
      const p = clamp(line.age / THROW), into = line.age - line.bite;
      rod = p < 0.4 ? 2 : 0.75;
      const tip = this.tip(b, rod, into > 0 ? 0.6 : 0), out = smooth((p - 0.35) / 0.65), reel = clamp((into - 0.6) / line.long);
      // It comes closer while they reel. Without a catch the line just comes in.
      const at = { x: lerp(lerp(tip.x, line.to.x, out), x, reel * 0.7), y: lerp(lerp(tip.y, line.to.y, out) - sin(out * PI) * 30 * u, y, reel * 0.7) + (into > 0 ? sin(a * 20) * 1.5 * u : sin(a * 2.4) * u) };
      if (p === 1 && !line.splashed) { line.splashed = true; bay.ripple(line.to.x, line.to.y, 0.4, 0.8); }
      if (into > 0 && into - dt <= 0) bay.splash(at.x, at.y, 0.25);
      pull = into > 0 && reel < 1 ? 1 : 0;
      const k2 = bay.perspective(at.y) * u;
      g.lineStyle(max(1, 1.3 * u), 0xfffdf7, 0.75 * b.fade).lineBetween(tip.x, tip.y, at.x, at.y - 5 * k2);
      g.fillStyle(hex(INK), b.fade).fillCircle(at.x, at.y - 4 * k2, 7.4 * k2).fillStyle(hex(COLORS[b.color]), b.fade).fillCircle(at.x, at.y - 4 * k2, 5.4 * k2);
      if (into > line.long * 1.9 + 3) b.line = null;
    }
    // Everybody can see what a trick does, not only the two who are in it.
    if (b.trick && line && line.age >= b.trick.at) {
      if (line.age - dt < b.trick.at) { this.say(b, TEXT.online.shout[b.trick.card] ?? ''); this.face(b, 'oh', 1.7); b.hop.kick(-300); b.lean.kick(3); bay.splash(b.trick.card === 'scare' ? line.to.x : x, b.trick.card === 'scare' ? line.to.y : y, 0.5); }
      if ((b.trick.left -= dt) <= 0) b.trick = null;
    }
    this.drawRod(g, b, rod, pull * 0.6);
    b.lean.to = pull * -0.16;

    const show = (img: Img, on: boolean, grow = 1): void => { img.setVisible(on); if (on) { const s = (img.getData('size') as number) * grow; img.setScale(s, s); } };
    show(b.flame, mate.k >= STREAKS[0][0], (mate.k >= STREAKS[1][0] ? 1.3 : 1) * (1 + sin(t * 17 + b.phase) * 0.07));
    show(b.cup, mate.ch);
    show(b.star, (mate.im ?? 0) > now && !mate.sh, 1 + sin(t * 5) * 0.08);
    b.bubble.setVisible(mate.sh).setAlpha(0.95).setDisplaySize(350 + sin(t * 3) * 8, 350 - sin(t * 3) * 8);
    // What waits for them: the gull circles, the duck and the bow swim along.
    b.raided = max(0, b.raided - dt);
    const sent = b.raided ? 'seagull' : mate.ef ?? b.trick?.card, pest = sent && sent !== 'ink' && sent !== 'shield' ? { seagull: 'thief', tangle: 'bow', scare: 'duck' }[sent] : null;
    b.pest.setVisible(!!pest);
    if (pest) {
      if (b.pest.texture.key !== pest) { b.pest.setTexture(pest); bay.fitPart(b.pest, pest, 1.05); }
      if (b.raided) b.pest.setPosition(70 + sin(t * 17) * 8, -196 + Math.abs(sin(t * 9)) * -14); else if (pest === 'thief') { const way = -sin(t * 1.6) > 0 ? 1 : -1; b.pest.setPosition(cos(t * 1.6) * 120, -250 + sin(t * 3.2) * 16); b.pest.scaleX = Math.abs(b.pest.scaleX) * way; } else b.pest.setPosition(112, -130 + sin(t * 3) * 8);
    }
    b.inkFor = max(0, b.inkFor - dt);
    b.blot.setVisible(b.inkFor > 0).setAlpha(clamp(b.inkFor * 1.5));

    if (b.leap) {
      const { doll, from } = b.leap, p = (b.leap.age += dt) / LEAP, size = k * 1.15;
      doll.root.setVisible(p < 1).setPosition(lerp(from.x, x, p), lerp(from.y, y - 70 * k, p) - sin(p * PI) * 110 * u).setScale(size).setRotation(lerp(-1, 5.4, p)).setDepth(182);
      doll.flap(t, 1);
      if (p >= 1) b.leap = null;
    }

    // On a wide screen everybody has their name. On a phone the list has it, and only what happens is written here.
    b.wordFor = max(0, b.wordFor - dt);
    const roomy = bay.w >= 900 && bay.h >= 560, text = b.wordFor > 0 ? b.word : roomy ? mate.name : '';
    if (b.label.text !== text) b.label.setText(text);
    b.label.setVisible(!!text);
    if (!text) return;
    const up = b.wordFor > 0 ? popOut((WORD - b.wordFor) / 0.25) : 1, half = b.label.width / 2;
    b.label.setScale(b.wordFor > 0 ? 1.15 * up : 1).setPosition(clamp(x, half + 6, bay.w - half - 6), b.wordFor > 0 ? y - (this.crownAt.seat === mate.s ? 350 : 250) * k - 26 * up : y + 12 * k).setAlpha(b.wordFor > 0 ? clamp(b.wordFor * 4) : b.fade);
  }

  private tip(b: Small, rod: number, bend: number): Spot { const long = 170 * b.k, a = rod - bend * 0.5; return { x: b.box.x + 20 * b.k + cos(a) * long, y: b.box.y - 86 * b.k - sin(a) * long + min(0, b.hop.x) * b.k }; }
  private drawRod(g: Phaser.GameObjects.Graphics, b: Small, rod: number, bend: number): void {
    const from = { x: b.box.x + 14 * b.k, y: b.box.y - 82 * b.k + min(0, b.hop.x) * b.k }, to = this.tip(b, rod, bend), mid = { x: lerp(from.x, to.x, 0.55), y: lerp(from.y, to.y, 0.55) - bend * 26 * b.k };
    const { wide: [thick], body } = ROD_LOOKS[b.mate.rod], inner = thick * 0.75;
    for (const [wide, color] of [[inner + 6, hex(INK)], [inner, hex(body)]]) g.lineStyle(max(wide === inner ? 1 : 2.4, wide * b.k), color, b.fade).lineBetween(from.x, from.y, mid.x, mid.y).lineBetween(mid.x, mid.y, to.x, to.y);
  }
}
