/**
 * The icons of the Model city theme: one 48 × 48 set, solid shapes and 2.6 px
 * lines in one colour, drawn for this game. F = filled. A name is the tile's
 * ("amber-hill") or the kind of tile. Drawn by CityIcon.tsx.
 */
const F = 'fill="currentColor" stroke="none"', E = `${F} fill-rule="evenodd"`;
const c = (x: number, y: number, r: number, f = "") => `<circle cx="${x}" cy="${y}" r="${r}" ${f}></circle>`;
const p = (d: string, f = "") => `<path d="${d}" ${f}></path>`;
const wave = (y: number, a = 6, b = 42) => p(`M${a} ${y} q4.5 -4 9 0 t9 0 t9 0 t${b - a - 27} 0`);
const rot = (n: number, s: string, cx = 24, cy = 24) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(360 / n) * i} ${cx} ${cy})">${s}</g>`).join("");
const canopy = [5, 12.6, 20.2, 27.8, 35.4, 43], q = (x: number) => `Q${x < 24 ? x + 2 : x - 2} 9`;
export const ICONS: Record<string, string> = {
  holiday: `<g transform="rotate(-17 24 22)">${[0, 2, 4].map((i) => p(`M24 5 ${q(canopy[i]!)} ${canopy[i]} 24 q3.8 3 7.6 0 ${q(canopy[i + 1]!)} 24 5Z`, F)).join("")}${p("M5 24 Q7 5 24 5 Q41 5 43 24 q-3.8 3 -7.6 0 q-3.8 3 -7.6 0 q-3.8 3 -7.6 0 q-3.8 3 -7.6 0 q-3.8 3 -7.6 0Z")}${p("M24 26 V40", 'stroke-width="3.4"')}</g>${p("M8 43 q8 -5 16 -1 t16 -1")}`,
  surprise: p("M15.5 15.5 Q16 7 24.5 7 Q33.5 7 33.5 15 Q33.5 20 28 23 Q24 25.5 24 31", 'stroke-width="6" stroke-linecap="butt"') + c(24, 39.5, 3.8, F),
  treasure: p("M6 21 V17 Q6 9 14 9 H34 Q42 9 42 17 V21Z") + p("M6 21 H42 V39 H6Z") + p("M14 9 V39 M34 9 V39") + p("M19 18 H29 V27 Q29 30 24 31 Q19 30 19 27Z", F) + `<circle cx="24" cy="23.5" r="1.9" fill="var(--hole)" stroke="none"></circle>`,
  power: p("M29 3 L9 27 H21 L17 45 L39 19 H27Z", F),
  water: p("M24 4 Q38 21 38 30 A14 14 0 0 1 10 30 Q10 21 24 4Z") + p("M17 30 A7 7 0 0 0 24 37", 'stroke-width="3"'),
  income: p("M10 5 H30 L38 13 V43 H10Z") + p("M30 5 V13 H38") + p("M16 33 L30 20", 'stroke-width="3"') + c(18, 21.5, 2.6) + c(29, 32, 2.6) + p("M16 38.5 H32"),
  luxury: p("M13 9 H35 L44 20 L24 42 L4 20Z") + p("M4 20 H44 M13 9 L17 20 L24 42 L31 20 L35 9 M17 20 L24 9 L31 20"),
  start: p("M3 24 L19 9 V17.5 H45 L43.5 21.5 H31 L30 25.5 H42 L40.5 29.5 H28.5 L27.5 30.5 H19 V39Z", F),
  jail: p("M7 8 H41 M7 40 H41", 'stroke-width="4"') + p("M11 8 V40 M18.5 8 V40 M29.5 8 V40 M37 8 V40", 'stroke-width="3"') + p("M18 23 H30 V33 H18Z", F) + p("M20.5 23 V20 A3.5 3.5 0 0 1 27.5 20 V23"),
  gotojail: c(12.5, 30, 8.5, 'stroke-width="3.6"') + c(35.5, 30, 8.5, 'stroke-width="3.6"') + p("M8.5 17.5 H16.5 V23 H8.5Z M31.5 17.5 H39.5 V23 H31.5Z", F) + p("M12.5 17 Q12 10 18 9.5 M35.5 17 Q36 10 30 9.5", 'stroke-width="2.4"') + `<ellipse cx="24" cy="9" rx="4.4" ry="2.6"></ellipse>`,
  house: p("M24 5 L44 23 H38 V43 H28 V31 H20 V43 H10 V23 H4Z", F),
  hotel: p("M15 3 H19 V7 H29 V3 H33 V14 H29 V10.5 H19 V14 H15Z", F) + p("M8 16 H40 V45 H28 V37 H20 V45 H8Z M13 20.5 V25.5 H18 V20.5Z M21.5 20.5 V25.5 H26.5 V20.5Z M30 20.5 V25.5 H35 V20.5Z M13 29 V34 H18 V29Z M21.5 29 V34 H26.5 V29Z M30 29 V34 H35 V29Z", E),
  auction: `<g transform="rotate(-45 20 17)">${p("M12 10 H28 V24 H12Z M7.5 7 H10.5 V27 H7.5Z M29.5 7 H32.5 V27 H29.5Z", F)}${p("M20 25 V46", 'stroke-width="5"')}</g>${p("M4 45 V41 H8 V37 H23 V41 H27 V45Z", F)}`,
  swap: p("M6 21 Q9 13.5 17 13.5 H33", 'stroke-width="4.4"') + p("M31 5 L44 13.5 L31 22Z", F) + p("M42 27 Q39 34.5 31 34.5 H15", 'stroke-width="4.4"') + p("M17 26 L4 34.5 L17 43Z", F),
  send: p("M4 25 L44 5 L34 42 L20.5 30.5Z M20.5 30.5 L44 5 M20.5 30.5 V43 L26.5 35.5"),
  coins: [[31, 12], [31, 19], [31, 26]].map(([x, y]) => p(`M${x! - 13} ${y} a13 5 0 0 1 26 0 v4.5 a13 5 0 0 1 -26 0Z`, F)).join("") + [[17, 27], [17, 34]].map(([x, y]) => p(`M${x! - 13} ${y} a13 5 0 0 1 26 0 v4.5 a13 5 0 0 1 -26 0Z`, 'fill="currentColor" stroke="var(--hole)" stroke-width="1.8"')).join("") + [[31, 12], [17, 27]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="8.5" ry="2.5" stroke="var(--hole)" stroke-width="1.8"></ellipse>`).join(""),
  lock: p("M10 21 H38 V42 H10Z", F) + p("M16 21 V15 A8 8 0 0 1 32 15 V21", 'stroke-width="4"'),
  star: p("M24 3 L30.2 17.2 L45.5 18.7 L34 28.9 L37.4 44 L24 36.1 L10.6 44 L14 28.9 L2.5 18.7 L17.8 17.2Z", F),
  build: p("M4 25 L21 9 L38 25 M31 18 V10 H36 V23 M9 21 V41 H23") + c(35, 35, 9.5) + p("M35 30.5 V39.5 M30.5 35 H39.5"),
  sellBuilding: p("M4 25 L21 9 L38 25 M31 18 V10 H36 V23 M9 21 V41 H23") + c(35, 35, 9.5) + p("M30.5 35 H39.5"),
  mortgage: p("M3 17 L20 6 L37 17Z M3 41 H24 M6 36 H25 M9 20 V33 M16 20 V33 M24 20 V28 M31 20 V22") + c(36, 35, 9.5) + p("M39 32 Q36 30 34 31.8 Q32.6 34 36 35 Q39.5 36 38 38.2 Q36 40 33 38 M36 29 V41", 'stroke-width="1.9"'),
  unmortgage: p("M3 17 L20 6 L37 17Z M3 41 H24 M6 36 H25 M9 20 V33 M16 20 V33 M24 20 V28 M31 20 V22") + c(36, 35, 9.5) + p("M31.5 35.5 L35 39 L40.5 31.5"),
  station: p("M27 12 H43 V15 H41 V33 H9 Q6 33 6 30 V25 Q6 22 9 22 H11 V14.5 H9 V12 H18 V14.5 H16 V22 H20 V19 H25 V22 H29 V15 H27Z M32.5 17.5 V23.5 H38 V17.5Z", E) + p("M6 33 L1.5 39 H9Z", F) + c(14, 38, 3.6) + c(24, 38, 3.6) + c(36, 36.4, 5.2) + p("M14 8 q2 -4 6 -2.5 q3 -4 7 -1.5 q4 -2 7 .5", 'stroke-width="3.4"'),
  mudbrook: c(24, 21, 13.5) + c(24, 21, 3.4, F) + rot(8, p("M24 17 V4"), 24, 21) + wave(41),
  "clayton-row": p("M4 41 V21 L11 12 L18 21 V41 M17.5 41 V21 L24 12 L31 21 V41 M30.5 41 V21 L37 12 L44 21 V41Z") + p("M3 41.5 H45", 'stroke-width="3.2"') + p("M9 31 H13 V41 H9Z M22 31 H26 V41 H22Z M35 31 H39 V41 H35Z", F) + p("M9 21 H13 M22 21 H26 M35 21 H39"),
  seabreeze: p("M19 17 H29 L32 39 H16Z") + p("M18.3 23 H29.8 L30.6 29 H17.4Z", F) + p("M20 17 V10 H28 V17 M18 10 L24 4 L30 10Z") + p("M15 12 L6 9 M15 15.5 L6 18.5 M33 12 L42 9 M33 15.5 L42 18.5") + p("M8 42 q8 -4 16 0 t16 0"),
  "coral-bay": p("M24 43 V22 M24 33 Q14 32 13 20 M24 29 Q34 28 35 15 M13.5 24 Q8 23 7 16 M18 31 Q19 25 18 13 M24 22 Q24 12 28 7 M34 21 Q40 20 42 13", 'stroke-width="4"') + p("M12 43.5 H36", 'stroke-width="3"'),
  "lagoon-street": p("M23 5 V32 H7 Q18 22 23 5Z", F) + p("M28 11 Q38 20 40 32 H28Z") + p("M6 36 H42 L37 42 H11Z", F),
  rosewood: c(24, 15, 11) + p("M24 15 q-4 -4 0 -6 q7 0 6 7 q-2 7 -9 5 q-6 -3 -4 -9") + p("M24 26 V45") + p("M24 38 Q13 38 11 28 Q22 28 24 38Z M24 41 Q35 41 37 31 Q26 31 24 41Z", F),
  "blossom-avenue": rot(5, p("M24 20 Q13 12 20 5 L24 8.5 L28 5 Q35 12 24 20Z")) + c(24, 24, 3.6, F),
  "petal-park": p("M12 8 L18 15 L24 6 L30 15 L36 8 V19 Q36 29 24 29 Q12 29 12 19Z") + p("M24 29 V44") + p("M24 43 Q10 42 8 29 Q21 31 24 43Z M24 43 Q38 42 40 29 Q27 31 24 43Z", F),
  "amber-hill": p("M2 43 Q9 33 18 31 Q32 27 46 43Z", F) + p("M15 16 L27 9 L39 16 V19 H37 V31 H17 V19 H15Z M21 20 V25 H24.5 V20Z M29.5 20 V25 H33 V20Z", E) + p("M9 8 Q13 18 11 30 H7 Q5 18 9 8Z M43 16 Q46 24 44.5 33 H41.5 Q40 24 43 16Z", F),
  "sunset-boulevard": p("M11 31 A13 13 0 0 1 37 31Z", F) + p("M24 13 V6 M11.5 18.5 L6.5 13.5 M36.5 18.5 L41.5 13.5 M6.5 29 H3 M41.5 29 H45") + p("M4 36 H44 M11 41.5 H37"),
  "citrus-court": c(24, 24, 19) + rot(8, p("M24 21 L19.5 9.5 Q24 7.5 28.5 9.5Z", F)),
  "ember-road": p("M25 3 Q27 12 34 18 Q41 25 38 34 Q34 45 24 45 Q13 45 10 34 Q8 25 15 18 Q16 23 19 24 Q18 12 25 3Z") + p("M24 25 Q31 32 29 38 Q27 42 24 42 Q19 41 19 36 Q19 31 24 25Z", F),
  "scarlet-square": p("M10 29 H38 Q37 38 24 38 Q11 38 10 29Z", F) + p("M24 27 V10 M24 10 Q13 6 13 22 M24 10 Q35 6 35 22 M24 12 Q19 13 18.5 22 M24 12 Q29 13 29.5 22") + p("M13 43 H35", 'stroke-width="3.6"'),
  "ruby-lane": p("M16 5 H32 L42 15 V33 L32 43 H16 L6 33 V15Z") + p("M19 13 H29 L34 18 V30 L29 35 H19 L14 30 V18Z", F) + p("M16 5 L19 13 M32 5 L29 13 M42 15 L34 18 M42 33 L34 30 M32 43 L29 35 M16 43 L19 35 M6 33 L14 30 M6 15 L14 18"),
  goldfield: p("M24 45 V14") + p("M24 3 Q29 8 24 14 Q19 8 24 3Z", F) + [12, 20, 28].map((y) => p(`M24 ${y + 8} Q24 ${y} 34 ${y - 1} Q34 ${y + 7} 24 ${y + 8}Z M24 ${y + 8} Q24 ${y} 14 ${y - 1} Q14 ${y + 7} 24 ${y + 8}Z`, F)).join(""),
  "honey-way": p("M24 3.5 L33 8.7 V19 L24 24.2 L15 19 V8.7Z", F) + p("M13.8 22 L22.8 27.2 V37.6 L13.8 42.8 L4.8 37.6 V27.2Z M34.2 22 L43.2 27.2 V37.6 L34.2 42.8 L25.2 37.6 V27.2Z"),
  "sunbeam-avenue": c(24, 24, 9, F) + rot(8, p("M24 10.5 V4", 'stroke-width="3.2"')),
  evergreen: p("M24 3 L33 15 H29 L37 26 H32 L41 37 H7 L16 26 H11 L19 15 H15Z", F) + p("M24 37 V45", 'stroke-width="4"'),
  "fern-gully": p("M13 45 Q17 22 36 5") + [[33, 9, 12], [28, 14, 14], [23, 20.5, 15], [19, 28, 14], [16, 36, 11]].map(([x, y, l]) => p(`M${x} ${y} q${-l! * 0.35} ${-l! * 0.6} ${-l!} ${-l! * 0.3} q${l! * 0.35} ${l! * 0.65} ${l!} ${l! * 0.3}Z M${x} ${y! + 1} q${l! * 0.3} ${-l! * 0.35} ${l!} ${l! * 0.15} q${-l! * 0.5} ${l! * 0.55} ${-l!} ${-l! * 0.15}Z`, F)).join(""),
  "jade-plaza": p("M24 3 V8") + p("M24 7 Q29 14 40 16 H8 Q19 14 24 7Z M15 22 H33 Q37 28 45 30 H3 Q11 28 15 22Z", F) + p("M16 16 V22 M32 16 V22 M11 30 V42 M37 30 V42 M20 42 V35 H28 V42 M6 42.5 H42"),
  "sapphire-bay": c(24, 8.5, 4) + p("M24 12.5 V43 M14 19 H34 M7 28 Q9 43 24 43 Q39 43 41 28", 'stroke-width="3.4"') + p("M2.5 32 L7 23.5 L13 31Z M45.5 32 L41 23.5 L35 31Z", F),
  "royal-heights": p("M15 21 Q15 11 24 10 Q33 11 33 21Z", F) + p("M24 10 V3 L31 5 L24 7.5") + p("M9 10 L13.5 20 H4.5Z M39 10 L43.5 20 H34.5Z", F) + p("M5.5 22 H42.5 V38 H28 V32 Q28 28 24 28 Q20 28 20 32 V38 H5.5Z M9.5 26 V31 H13.5 V26Z M34.5 26 V31 H38.5 V26Z", E) + p("M3 42.5 H45", 'stroke-width="3.2"'),
};
