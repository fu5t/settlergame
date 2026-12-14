// Counter-offers for peace talks (village and world map): starting from a deal the other side refuses,
// find the nearest deal it would sign. First ask for less (drop or cut what you asked for), then give
// more in return. Pure: the same deal and world always give the same counter, so the pop-up can show it.

export interface Judged {
  accept: boolean;
  /** War score the deal is short of being signed (0 when they would sign). */
  want: number;
  /** Net war score the deal costs them: higher means a better deal for the side asking. */
  cost: number;
  problems: string[];
}

/**
 * The deal they would sign that stays closest to `start`, or null when there is none.
 * `drops(d)` lists the deal with one ask made smaller; `adds(d, want)` lists it with one more thing given.
 */
export function counterSearch<D>(start: D, judge: (d: D) => Judged, drops: (d: D) => D[], adds: (d: D, want: number) => D[]): D | null {
  let d = start;
  let v = judge(d);
  if (v.problems.length) return null;
  for (const step of [drops, adds]) {
    for (let i = 0; i < 24 && !v.accept; i++) {
      const options = step(d, v.want)
        .map((x) => ({ x, v: judge(x) }))
        .filter((o) => !o.v.problems.length);
      if (!options.length) break;
      const ok = options.filter((o) => o.v.accept);
      // Signable: keep as much as possible. Otherwise: close the gap the most.
      const pick = ok.length ? ok.reduce((a, b) => (b.v.cost > a.v.cost ? b : a)) : options.reduce((a, b) => (b.v.want < a.v.want ? b : a));
      if (!ok.length && pick.v.want >= v.want) break;
      d = pick.x;
      v = pick.v;
    }
  }
  return v.accept ? d : null;
}
