/**
 * Names for bots (docs/BOTS.md, section 7): real first names from many
 * places, in English letters with normal capitals, women and men in about
 * equal numbers, none of them a famous person's. A bot never gets a name
 * already in the room (ignoring case).
 */

const WOMEN = [
  "Alice", "Amara", "Anika", "Aiko", "Beatriz", "Bianca", "Camila", "Carmen", "Chloe", "Chiara",
  "Clara", "Dana", "Daria", "Elena", "Elif", "Emma", "Esther", "Eva", "Fatima", "Freya",
  "Gabriela", "Grace", "Hana", "Hannah", "Ingrid", "Irene", "Isabel", "Ivy", "Jana", "Julia",
  "Kamila", "Katya", "Keiko", "Laila", "Lena", "Leona", "Lucia", "Lydia", "Maja", "Mara", "Maya",
  "Mei", "Mina", "Nadia", "Naomi", "Nina", "Nora", "Olga", "Paula", "Priya", "Rania", "Rosa",
  "Sana", "Sara", "Sofia", "Tara", "Thea", "Uma", "Valeria", "Vera", "Wanda", "Yara", "Yuki",
  "Zara", "Zoe", "Amina", "Ayesha", "Lucy", "Marta", "Noor", "Petra", "Rhea", "Selma", "Talia",
  "Una", "Vanya",
];

const MEN = [
  "Adam", "Aiden", "Alejandro", "Amir", "Andre", "Anton", "Arjun", "Ben", "Bruno", "Carlos",
  "Chen", "Daniel", "David", "Diego", "Dmitri", "Elias", "Emil", "Erik", "Ethan", "Felix", "Finn",
  "Gabriel", "Hamza", "Hassan", "Hugo", "Ian", "Ivan", "Jamal", "Jonas", "Jorge", "Kai", "Kenji",
  "Kofi", "Leo", "Liam", "Luca", "Lukas", "Malik", "Marco", "Mateo", "Max", "Milan", "Mohamed",
  "Nico", "Noah", "Oscar", "Otto", "Pablo", "Pedro", "Rafael", "Ravi", "Rohan", "Ryo", "Samir",
  "Sami", "Sergio", "Soren", "Stefan", "Tariq", "Theo", "Tomas", "Viktor", "Wei", "Yusuf", "Zane",
  "Omar", "Idris", "Joao", "Nils", "Tobias", "Rahul", "Hiro", "Andrei", "Cyrus", "Emre",
];

/** Every name a bot can have: women and men taking turns. */
export const BOT_NAMES: readonly string[] = WOMEN.flatMap((name, i) => (MEN[i] ? [name, MEN[i]!] : [name]));

/**
 * A bot's name at random, never one in `taken` (any case). With every name
 * taken (more than 150 in a room: never in practice) it adds a number.
 */
export function pickBotName(taken: Iterable<string>, random: () => number): string {
  const used = new Set([...taken].map((name) => name.trim().toLowerCase()));
  const free = BOT_NAMES.filter((name) => !used.has(name.toLowerCase()));
  if (free.length > 0) return free[Math.floor(random() * free.length)]!;
  for (let n = 2; ; n++) {
    const name = `${BOT_NAMES[Math.floor(random() * BOT_NAMES.length)]!} ${n}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}
