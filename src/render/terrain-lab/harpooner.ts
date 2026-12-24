/** The simulation owns the launch. Clips can be replayed without applying damage. */
export const harpooner = {
  hp: 108,
  speed: 0.95,
  range: 3,
  aimTime: 1,
  shot: 2,
  contact: 3,
  stride: 1.26,
  release: 1,
  flight: 0.36,
};
export type Phase = "walk" | "aim" | "spent" | "cancelled" | "dead" | "arrived";
export class HarpoonRun {
  phase: Phase = "walk";
  aim = 0;
  damage = 0;
  hp = harpooner.hp;
  constructor(public remaining: number) {}

  hit(amount: number) {
    if (this.phase === "arrived") return;
    this.hp = Math.max(0, this.hp - amount);
    if (!this.hp) this.phase = "dead";
  }
  interrupt() {
    if (this.phase === "aim") this.phase = "cancelled";
  }
  advance(seconds: number, distance: number) {
    if (this.phase === "dead" || this.phase === "arrived") return;
    const before = this.remaining;
    this.remaining = Math.max(0, before - distance);
    if (this.remaining <= harpooner.range && this.phase === "walk")
      this.phase = "aim";
    if (this.phase === "aim") {
      // Count only time between the range crossing and the wall, even on a long frame.
      const inside = Math.min(before, harpooner.range) - this.remaining;
      this.aim += seconds * (distance > 0 ? inside / distance : 1);
      if (this.aim >= harpooner.aimTime - 1e-8) {
        this.phase = "spent";
        this.damage += harpooner.shot;
      }
    }
    if (!this.remaining) {
      this.phase = "arrived";
      this.damage += harpooner.contact;
    }
  }
}
