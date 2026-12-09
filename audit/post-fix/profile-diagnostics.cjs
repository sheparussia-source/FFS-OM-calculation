'use strict';

function inspectProfile(F, st, g, folds) {
  const end = g.sumB;
  const span = F.filmSpan(st, g);
  const cuts = new Set([0, g.s1L, g.s2 - 10, g.s2, g.s2 + st.B2 / 2, g.s4,
    g.s5, g.s5 + st.B2 / 2, g.s7, g.s8, end, span]);
  if (g.b4Eff > st.B1) {
    for (let s = g.s7 + st.B1; s < g.s8 - 0.05; s += st.B1) cuts.add(s);
  }
  const stations = [...cuts].filter(s => s >= 0 && s <= span).sort((a, b) => a - b);
  const sections = [
    [g.s1L, 'T1'], [g.s2, 'B3'], [g.s2 + st.B2 / 2, 'B2-left-outer'],
    [g.s4, 'B2-left-inner'], [g.s5, 'B1'], [g.s5 + st.B2 / 2, 'B2-right-outer'],
    [g.s7, 'B2-right-inner'], [g.s8, 'B4'], [end, 'T2'], [span, 'web-tail']
  ];
  const segments = stations.slice(1).map((to, i) => ({
    from: stations[i], to,
    section: sections.find(([limit]) => (stations[i] + to) / 2 <= limit)[1]
  }));
  const results = new Map();
  for (const fold of folds) {
    const drawn = stations.map(s => F.evalProfile(s, fold, st, g));
    const geometry = drawn.map(p => ({ x: p.x, z: p.z - p.pictureZ }));
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 2; j < segments.length; j++) {
        const tail = segments[j].section === 'web-tail';
        const intersect = points => F.classifySegmentPair(points[i], points[i + 1], points[j], points[j + 1]);
        const calculated = tail ? null : intersect(geometry);
        const shown = intersect(drawn);
        const kind = calculated?.kind === 'cross' ? 'geometry'
          : shown?.kind === 'cross' && (tail ? 'webTail' : 'pictureWithinPackage');
        if (!kind) continue;
        const key = `${kind}:${i}:${j}`;
        const previous = results.get(key);
        if (previous) {
          previous.lastFold = fold;
          previous.sampleCount++;
        } else {
          const hit = kind === 'geometry' ? calculated : shown;
          results.set(key, {
            kind, segments: [segments[i], segments[j]], firstFold: fold, lastFold: fold,
            sampleCount: 1, firstPoint: { x: hit.x, z: hit.z }
          });
        }
      }
    }
  }
  return [...results.values()];
}

function inputFlags(F, st, g) {
  return {
    machineWidthExceeded: Boolean(F.machineWidthError(st.B)),
    widthBalanceError: F.assessWidthBalance(st.B, g.sumB).status === 'err',
    excessWeb: st.B - g.sumB >= 0.5,
    shortWeb: g.sumB - st.B >= 0.5,
    negativeB4: st.B4 < 0,
    gussetDoesNotFitFace: st.B2 >= st.B1,
    outerValveWiderThanFace: g.b3Net > st.B1,
    innerValveWiderThanFace: st.B4 > st.B1,
    backGap: F.assessBackClosure(g.backOverlap).status === 'err',
    seamsOutsideWeb: ['S1', 'S2', 'S3'].filter(name =>
      st[name] && (g['seam' + name] < 0 || g['seam' + name] > st.B)),
    outsideKnownPolytexTooling: F.evalPolytexTooling(st).text.includes('вне маленьких')
  };
}

module.exports = { inspectProfile, inputFlags };
