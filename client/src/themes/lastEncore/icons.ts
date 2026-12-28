/**
 * The icons of the Last Encore theme: one 48 × 48 set, solid shapes and 2.6 px
 * lines in one colour, drawn for this game. F = filled, `hole` = the colour of
 * what is behind. A place's icon is named by its tile's place on the board.
 */
const F = 'fill="currentColor" stroke="none"', HOLE = 'fill="var(--hole, #1e2434)" stroke="none"';
const c = (x: number, y: number, r: number, f = "") => `<circle cx="${x}" cy="${y}" r="${r}" ${f}></circle>`;
const p = (d: string, f = "") => `<path d="${d}" ${f}></path>`;
const bolt = (x: number, y: number, s = 1, f = F) => `<g transform="translate(${x} ${y}) scale(${s})">${p("M3 -10 L-6 2 H-1 L-3 10 L6 -2 H1Z", f)}</g>`;
const note = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="-3" cy="8" rx="5" ry="3.8" transform="rotate(-18 -3 8)" ${F}></ellipse>${p("M1.4 7 V-9 Q8 -7 8.5 -1")}</g>`;

export const ICONS: Record<string, string> = {
  // Garage Years
  "1": p("M4 20 L24 6 L44 20 V43 H4Z") + p("M11 43 V24 H37 V43 M11 30 H37 M11 36.5 H37") + bolt(24, 17, 0.55),
  "3": p("M6 18 L36 8 L43 15 V43 H9 V20") + p("M4 19 L37 8", 'stroke-width="4"') + p("M18 43 V28 H29 V43") + p("M36 21 q4.5 6 0 8.4 q-4.5 -2.4 0 -8.4Z M36 33 q3.4 4.6 0 6.4 q-3.4 -1.8 0 -6.4Z", F),
  // Club Circuit
  "6": p("M5 43 V18 A19 14 0 0 1 43 18 V43") + p("M12 43 H20 V37 H28 V31 H36 V25 H43", 'stroke-width="3.2"') + note(20, 20, 0.95),
  "8": p("M7 34 Q7 21 20 19 Q22 10 30 11 Q35 12 34 19 Q41 24 44 31 Q40 36 31 36 H14 Q7 38 7 34Z", F) + c(35, 25.5, 2, HOLE) + p("M10 35 Q2 37 5 42 Q8 45 20 43") + p("M37 32 L45 35 M38 30 L46 29", 'stroke-width="1.8"') + p("M4 12 L8 15 M12 6 L14 11 M22 4 V8", 'stroke-width="2.4"'),
  "9": p("M5 10 H43 V36 H5Z M17 43 H31 M24 36 V43") + p("M10 23 H14 L17 16 L21 31 L25 15 L29 30 L32 23 H38", 'stroke-width="3"'),
  // College Halls
  "11": p("M3 19 L24 6 L45 19Z", F) + p("M8 24 V38 M17 24 V38 M31 24 V38 M40 24 V38", 'stroke-width="4"') + p("M4 42 H44", 'stroke-width="4"') + note(24, 30, 0.8),
  "13": p("M9 11 H39 Q42 11 42 14 V41 H6 V14 Q6 11 9 11Z M17 11 Q17 5 24 5 Q31 5 31 11 M6 20 H42") + c(24, 30.5, 7.6, F) + c(24, 30.5, 2.6, HOLE) + c(12, 15.5, 1.5, F) + c(18, 15.5, 1.5, F) + c(36, 15.5, 1.5, F),
  "14": p("M4 9 H44", 'stroke-width="4"') + p("M9 9 V43 H39 V9") + p("M24 9 V16") + p("M17 24 Q17 16 24 16 Q31 16 31 24Z", F) + p("M17 28 L13 38 M24 28 V38 M31 28 L35 38", 'stroke-width="2.2"'),
  // Summer Festivals
  "16": c(33, 14, 6.5, F) + p("M3 41 Q14 30 24 36 T45 32 M3 34 Q9 28 15 30") + p("M13 27 V13 M13 22 Q7 22 7 16 M13 19 Q19 19 19 13", 'stroke-width="4.4"'),
  "18": Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${i * 45} 24 17)">${p("M24 15 Q18.5 9 24 4 Q29.5 9 24 15Z", F)}</g>`).join("") + c(24, 17, 4.6, HOLE) + c(24, 17, 2.8, F) + p("M24 29 V44 M24 40 Q15 41 13 33 Q22 32 24 40 Q26 32 35 33 Q33 41 24 40", 'stroke-width="2.4"'),
  "19": p("M24 4 Q37 15 35 25 Q34 34 24 34 Q14 34 13 25 Q12.5 19 17 15 Q18 20 21 20 Q19 11 24 4Z", F) + p("M24 21 Q30 26 28 30 Q26.5 32.5 24 32.5 Q21 32.5 20 29.5 Q19.5 26 24 21Z", HOLE) + p("M8 43 L40 34 M8 34 L40 43", 'stroke-width="4.6"'),
  // Theatre Run
  "21": p("M4 7 H44", 'stroke-width="4"') + p("M7 9 H23 Q22 26 8 32 V43 H7Z M41 9 H25 Q26 26 40 32 V43 H41Z", F) + p("M4 43 H44", 'stroke-width="3.4"') + p("M19 40 H29", 'stroke-width="4"'),
  "23": p("M7 43 V20 Q7 6 24 6 Q41 6 41 20 V43Z") + p("M14 43 V22 Q14 13 24 13 Q34 13 34 22 V43") + p("M24 13 V43 M4 43 H44") + c(20.5, 30, 1.6, F) + c(27.5, 30, 1.6, F) + p("M24 2.5 V6", 'stroke-width="4"'),
  "24": p("M4 9 Q14 13 24 9 V22 Q24 33 14 35 Q4 33 4 22Z", F) + p("M9 18 H12 M17 17.5 H20 M9 25 Q14 30 19 25", 'stroke="var(--hole, #1e2434)" stroke-width="2.4"') + p("M28 15 Q36 18 44 14 V27 Q44 39 35 41 Q28.5 40 26 34") + p("M31 24 H34 M39 23.5 H41 M32 34 Q36 29 40 33", 'stroke-width="2.4"'),
  // Coast Arenas
  "26": c(24, 9, 4) + p("M24 13 V42 M15 19 H33", 'stroke-width="3.6"') + p("M7 28 Q8 42 24 42 Q40 42 41 28", 'stroke-width="3.6"') + p("M3 32 L7 25 L13 31Z M45 32 L41 25 L35 31Z", F),
  "27": p("M5 34 Q5 12 24 12 Q43 12 43 34Z", F) + p("M24 12 V34 M14 15 Q12 24 12 34 M34 15 Q36 24 36 34", 'stroke="var(--hole, #1e2434)" stroke-width="2.2"') + p("M3 39 H45", 'stroke-width="4"') + p("M24 12 V5 L31 7.5 L24 10"),
  "29": p("M19 18 H29 L32 43 H16Z", F) + p("M18.3 26 H30 M17 35 H31.5", 'stroke="var(--hole, #1e2434)" stroke-width="2.6"') + p("M18 17 V9 H30 V17Z") + p("M17 9 L24 3 L31 9Z", F) + p("M14 10 L4 6 M14 14 L4 18 M34 10 L44 6 M34 14 L44 18", 'stroke-width="2.4"') + p("M10 44 H38", 'stroke-width="3.6"'),
  // World Stadiums
  "31": p("M24 5 L37 13 V21 L24 29 L11 21 V13Z") + p("M11 13 L24 18 L37 13 M24 18 V29", 'stroke-width="2.2"') + p("M4 30 Q24 41 44 30 V39 Q24 49 4 39Z", F),
  "32": p("M5 24 V14 H11 V24 M14 24 V7 H21 V24 M24 24 V11 H31 V24 M34 24 V16 H42 V24", 'stroke-width="2.6"') + p("M3 28 Q24 38 45 28 V38 Q24 48 3 38Z", F),
  "34": p("M13 22 Q5 22 5 15.5 Q5 9.5 12 9.5 Q14 3.5 21.5 4 Q28 4 30 9 Q42 7 43 15.5 Q43 22 35 22Z", F) + p("M15 26 L13 30 M24 26 L22 30 M33 26 L31 30") + p("M4 32 Q24 41 44 32 L40 42 Q24 48 8 42Z"),
  // Grand Finale
  "37": p("M5 43 V17 H9 V21 H13 V17 H17 V25 H20 V11 H28 V25 H31 V17 H35 V21 H39 V17 H43 V43 H28 V35 Q28 31 24 31 Q20 31 20 35 V43Z", F) + p("M18.5 10 L24 3 L29.5 10Z", F) + p("M39 4 A5 5 0 1 0 44 10 A4 4 0 0 1 39 4Z", F),
  "39": p("M8 9 L18 34 M40 9 L30 34 M24 7 V20", 'stroke-width="2.2"') + p("M4 7 H44", 'stroke-width="4"') + p("M24 17 L26.5 23 L33 23.4 L28 27.5 L29.7 34 L24 30.4 L18.3 34 L20 27.5 L15 23.4 L21.5 23Z", F) + p("M3 38 H45 V44 H3Z", F),

  // The four stations: the band's own ways to travel.
  "5": p("M4 14 Q4 10 8 10 H36 Q41 10 42 15 L44.5 26 V36 H4Z") + p("M9 15 H16 V22 H9Z M19 15 H26 V22 H19Z M31 15 H37.5 L39.5 24 H31Z", F) + p("M4 28 H31") + c(13, 37, 5, F) + c(35, 37, 5, F) + c(13, 37, 1.7, HOLE) + c(35, 37, 1.7, HOLE),
  "15": p("M12 32 V12 Q12 5 24 5 Q36 5 36 12 V32 Q36 36 32 36 H16 Q12 36 12 32Z") + p("M16 12 H32 V21 H16Z", F) + c(18, 29, 2.4, F) + c(30, 29, 2.4, F) + p("M17 37 L10 45 M31 37 L38 45 M14.5 41 H33.5") + p("M42 5 A5 5 0 1 0 46 12 A4.4 4.4 0 0 1 42 5Z", F),
  "25": p("M3 27 Q3 23 8 23 H15 L23 9 H28 L25 23 H36 L41 16 H45 L43 27 Q42 31 37 31 H25 L20 41 H15.5 L17 31 H8 Q3 31 3 27Z", F) + p("M8 26 H12", 'stroke="var(--hole, #1e2434)" stroke-width="2.4"') + p("M4 40 H11 M30 38 H42", 'stroke-width="2.4"'),
  "35": p("M3 11 H29 V35 H3Z") + p("M29 18 H38 L45 26 V35 H29Z", F) + p("M33 21.5 H37 L40.5 26 H33Z", HOLE) + bolt(16, 23, 0.95) + c(12, 37, 5, F) + c(37, 37, 5, F) + c(12, 37, 1.7, HOLE) + c(37, 37, 1.7, HOLE),
  // The two utilities.
  "12": p("M5 15 H43 V38 H5Z M12 15 V9 H22 V15 M10 38 V43 M38 38 V43") + bolt(17, 26.5, 0.95) + p("M29 21 H38 M29 26.5 H38 M29 32 H38"),
  "28": p("M11 4 H37 V44 H11Z") + c(24, 30, 8.5) + c(24, 30, 3.4, F) + c(24, 13, 4.2, F) + p("M6 24 Q2.5 30 6 36 M42 24 Q45.5 30 42 36", 'stroke-width="2.4"'),
  // The two taxes.
  income: p("M7 15 H41 V41 H7Z M17 15 V9 H31 V15", 'stroke-width="3"') + p("M7 26 H19 M29 26 H41") + `<circle cx="24" cy="27.5" r="7.2" ${HOLE}></circle>` + p("M27.5 23.5 Q24 21 21.5 23.5 Q20.5 26.5 24 27.5 Q28 28.5 26.5 31.5 Q24 34 20.5 31.5 M24 20.5 V34.5", 'stroke-width="2.4"'),
  luxury: `<g transform="rotate(40 24 24)">${p("M21.5 -1 H26.5 V15 L22.5 19 L21.5 17Z", F)}${p("M26 22 L22 26 H20.5 Q15 25 14.5 30 Q15 34 13 37 Q11 47 24 47 Q37 47 35 37 Q33 34 33.5 30 Q33 25 27.5 26Z", F)}${p("M19 36 H29", 'stroke="var(--hole, #1e2434)" stroke-width="3"')}</g>` + p("M36 22 L43 19 M34 29 L41 32 M12 15 L6 12 M19 8 L17 3", 'stroke-width="2.6"'),
  // The two decks.
  chance: p("M15 13 H33 Q36 13 36 16 V41 Q36 44 33 44 H15 Q12 44 12 41 V16 Q12 13 15 13Z") + p("M16 3 L24 13 L32 3") + p("M21 16.5 H27", 'stroke-width="2.4"') + p("M24 21 L26.3 26.3 L32 26.7 L27.6 30.4 L29 36 L24 33 L19 36 L20.4 30.4 L16 26.7 L21.7 26.300Z", F),
  chest: p("M4 17 H44 V41 H4Z", 'stroke-width="3"') + p("M4 17 L9 9 H39 L44 17") + p("M18 9 V17 M30 9 V17 M4 25 H16 M32 25 H44") + p("M18 21 L22 19 Q24 21 26 19 L30 21 L33 26 L30 28 L29 27 V36 H19 V27 L18 28 L15 26Z", F),
  // The four corners.
  start: p("M13 40 L3 8 L14 5Z M35 40 L45 8 L34 5Z", `${F} opacity=".5"`) + p("M24 5 L27.7 14.3 L37.7 15 L30 21.4 L32.5 31 L24 25.7 L15.5 31 L18 21.4 L10.3 15 L20.3 14.300Z", F) + p("M8 38 L18 36 L19 44 H7Z M40 38 L30 36 L29 44 H41Z", F) + p("M2 45.5 H46", 'stroke-width="3"'),
  jail: c(24, 10, 6.5, F) + p("M9 43 V31 Q9 20 20 20 H28 Q39 20 39 31 V43Z", F) + p("M13.5 32 H34.5", 'stroke="var(--hole, #1e2434)" stroke-width="2.6"') + p("M24 24 L26 26 V29 H22 V26Z", HOLE) + p("M16 9 H32", 'stroke="var(--hole, #1e2434)" stroke-width="2"') + p("M3 24 V43 M45 24 V43", 'stroke-width="3.4"'),
  holiday: p("M4 6 V40 M44 14 V40", 'stroke-width="3.4"') + p("M4 17 Q24 43 44 19") + p("M4 19 Q22 47 44 21 L42 26 Q24 45 6 25Z", F) + c(30, 24, 4, F) + p("M12 5 H18 L12 11 H18 M22 3 H30 L22 11 H30", 'stroke-width="2.4"'),
  goToJail: p("M4 5 H25 V43 H4Z") + c(20.5, 25, 1.7, F) + c(37.5, 14, 4, F) + p("M31 22 L38 20.5 L42 28 L46 30 M36 23 L34 32 L40 37 L38 45 M34 32 L29 38 L24 37 M32 22 L28 29", 'stroke-width="3.6"'),

  // Buildings: a stack of two amps, and the main stage.
  house: p("M12 3 H36 V22 H12Z M9 24 H39 V46 H9Z", F) + c(24, 14.5, 5.4, HOLE) + c(24, 14.5, 2, F) + c(17, 35.5, 5.6, HOLE) + c(31, 35.5, 5.6, HOLE) + c(17, 35.5, 2, F) + c(31, 35.5, 2, F) + p("M15.5 6.5 H32.5 M13 27.2 H35", 'stroke="var(--hole, #1e2434)" stroke-width="1.8"'),
  hotel: p("M2 12 L24 2 L46 12 V17 H2Z", F) + p("M5 15 V38 M43 15 V38", 'stroke-width="4.4"') + p("M1 36 H47 V46 H1Z", F) + p("M14 17 L20 34 H28 L34 17Z", `${F} opacity=".45"`) + c(24, 24.5, 3, F) + p("M20 36 V31 Q20 28.5 24 28.5 Q28 28.5 28 31 V36Z", F) + p("M8 41 H40", 'stroke="var(--hole, #1e2434)" stroke-width="2"'),
  // What the owner does with them.
  build: p("M12 5 H30 V16 H12Z M34 24 V18 H8 V42 H22") + c(21, 10.5, 2) + c(17, 30, 5.2) + c(35, 35, 9.5) + p("M35 30.5 V39.5 M30.5 35 H39.5"),
  sellBuilding: p("M12 5 H30 V16 H12Z M34 24 V18 H8 V42 H22") + c(21, 10.5, 2) + c(17, 30, 5.2) + c(35, 35, 9.5) + p("M30.5 35 H39.5"),
};
