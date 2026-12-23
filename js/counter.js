// The time, on number wheels. One value drives them all, and each wheel nudges the next as it comes round.
const gsap = window.gsap;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function createCounter(turn) {
  const dial = { at: 0 };
  let goal = 0;
  // Right to left: seconds, tens of seconds, minutes, tens of minutes.
  function show() {
    const v = Math.max(0, dial.at), wheels = [];
    let carry = v % 10;
    wheels.push(carry);
    let push = Math.max(0, carry - 9), left = Math.floor(v / 10);
    for (const base of [6, 10, 10]) {
      const n = left % base;
      wheels.push(n + push);
      push = n === base - 1 ? push : 0;
      left = Math.floor(left / base);
    }
    turn(wheels);
  }
  return {
    show,
    set(seconds) {
      const to = Math.floor(seconds + 0.02);
      if (to === goal) return;
      const far = Math.abs(to - dial.at);
      goal = to;
      if (calm.matches) { gsap.killTweensOf(dial); dial.at = to; show(); return; }
      // One second clicks over. Anything longer spins, like the wheels do when a tape winds.
      gsap.to(dial, { at: to, duration: far <= 1.6 ? 0.3 : Math.min(0.95, 0.4 + far * 0.006), ease: far <= 1.6 ? 'back.out(1.7)' : 'power2.inOut', overwrite: true, onUpdate: show });
    },
  };
}
