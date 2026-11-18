/**
 * Road navigation: every road, street and walkway is sampled into a graph and
 * A* finds the way along it, so the guide trail follows the paths instead of
 * cutting through fields, fences and rivers.
 */
import { ROADS, type Road, STREETS, WALKWAYS } from "./world";

type P = [number, number];
const SPACING = 2;

interface Graph { pts: P[]; edges: number[][] }
let graph: Graph | null = null;

function build(): Graph {
  const pts: P[] = [];
  const edges: number[][] = [];
  const link = (a: number, b: number) => {
    edges[a].push(b);
    edges[b].push(a);
  };
  const add = (p: P) => {
    pts.push(p);
    edges.push([]);
    return pts.length - 1;
  };
  const roads: Road[] = [...ROADS, ...STREETS, ...WALKWAYS];
  for (const { pts: line } of roads) {
    let prev = -1;
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / SPACING));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const id = add([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
        if (prev >= 0) link(prev, id);
        prev = id;
      }
    }
  }
  // junctions: samples of different roads that touch are connected
  for (let a = 0; a < pts.length; a++)
    for (let b = a + 1; b < pts.length; b++)
      if (Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]) < SPACING * 1.1 && !edges[a].includes(b)) link(a, b);
  return { pts, edges };
}

function nearest(g: Graph, [x, z]: P) {
  let best = 0, bd = Infinity;
  g.pts.forEach(([px, pz], i) => {
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Path from `from` to `to` along the roads (first and last legs are straight). */
export function route(from: P, to: P): P[] {
  graph ??= build();
  const g = graph;
  const s = nearest(g, from), t = nearest(g, to);
  const dist = (i: number, j: number) => Math.hypot(g.pts[i][0] - g.pts[j][0], g.pts[i][1] - g.pts[j][1]);
  const gScore = new Map<number, number>([[s, 0]]);
  const came = new Map<number, number>();
  const open = new Set([s]);
  const f = new Map<number, number>([[s, dist(s, t)]]);
  while (open.size) {
    let cur = -1, cf = Infinity;
    for (const o of open) if ((f.get(o) ?? Infinity) < cf) cf = f.get((cur = o))!;
    if (cur === t) break;
    open.delete(cur);
    for (const nb of g.edges[cur]) {
      const tentative = gScore.get(cur)! + dist(cur, nb);
      if (tentative < (gScore.get(nb) ?? Infinity)) {
        came.set(nb, cur);
        gScore.set(nb, tentative);
        f.set(nb, tentative + dist(nb, t));
        open.add(nb);
      }
    }
  }
  const path: P[] = [to];
  let c: number | undefined = t;
  while (c !== undefined) {
    path.push(g.pts[c]);
    c = came.get(c);
  }
  path.push(from);
  return path.reverse();
}

/** Length of a polyline. */
export const pathLength = (p: P[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
