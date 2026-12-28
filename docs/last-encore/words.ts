/** The names and card texts of Last Encore (docs/THEMES.md, sections 4 and 5), for the design sheet. */
const PASS = "All-access pass. Keep it to walk out of the Security Room.";

/** From the start, round the board. */
export const TILES: readonly string[] = [
  "Opening Night", "Noisy Garage", "Merch Crate", "The Leaky Shed", "Manager's Cut", "Tour Bus", "Blue Cellar", "Backstage Pass", "The Neon Rat", "Static Lounge",
  "Security Room", "Campus Hall", "Power Generator", "The Pink Amp", "Union Basement", "Night Train", "Dustbowl Fest", "Merch Crate", "Marigold Field", "Bonfire Park",
  "Day Off", "Velvet Theatre", "Backstage Pass", "Crimson Hall", "Ruby Playhouse", "Cargo Jet", "Harbour Arena", "Goldcoast Dome", "Sound System", "Lighthouse Arena",
  "Thrown Out", "Emerald Stadium", "Skyline Stadium", "Merch Crate", "Monsoon Bowl", "Gear Truck", "Backstage Pass", "Midnight Citadel", "Smashed Guitar", "The Last Stage",
];

export const BACKSTAGE: readonly string[] = [
  "The crowd wants you back. Go to Opening Night.",
  "The bus is leaving. Go to the Tour Bus.",
  "Sleep on the way. Go to the Night Train.",
  "Sold out tonight. Go to Velvet Theatre.",
  "Old friends are playing. Go to Union Basement.",
  "You're headlining! Go to The Last Stage.",
  "Feedback squeal. Go to the Sound System.",
  "You left your pedals behind. Go back 3 tiles.",
  "You jumped the barrier. Go to the Security Room.",
  PASS,
  "Your song is on a game show. Collect $50.",
  "You win a songwriting prize. Collect $150.",
  "The tour bus is badly parked. Pay $15.",
  "Rehearsal room overtime. Pay $20.",
  "You're the new band leader. Pay each player $50.",
  "Safety check. Pay $25 per amp stack and $100 per main stage.",
];

export const MERCH: readonly string[] = [
  "Start the tour again. Go to Opening Night.",
  "Your first album goes gold. Collect $200.",
  "Best live act award. Collect $100.",
  "A fan leaves you something in their will. Collect $100.",
  "You sell an old stage jacket. Collect $50.",
  "Session work at a studio. Collect $25.",
  "The hotel refunds your deposit. Collect $20.",
  "Your drumstick sells online. Collect $10.",
  "It's your release party! Collect $10 from every player.",
  "You lost your voice. Pay the doctor $50.",
  "Stage dive gone wrong. Pay $100.",
  "Guitar lessons for the roadie. Pay $50.",
  "Dinner for the whole crew. Pay each player $20.",
  "Stage repairs. Pay $40 per amp stack and $115 per main stage.",
  "Caught on the roof. Go to the Security Room.",
  PASS,
];
