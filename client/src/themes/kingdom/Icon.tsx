import { paintingFile } from "./places.js";

/** The two buildings, in the colour of the text around them; `--hole` is what shows through. */
const BUILDINGS: Readonly<Record<string, string>> = {
  // A cottage: a steep roof with its chimney, and a door.
  house: '<path fill="currentColor" d="M33 6H40V17L46 24H41V44H29V33Q29 28 24 28T19 33V44H7V24H2L24 3L33 12Z"/>',
  // A stronghold: two towers and a gate between them.
  hotel: '<path fill="currentColor" d="M3 4H8V9H11V4H15V9H18V17H30V9H33V4H37V9H40V4H45V45H30V35Q30 29 24 29T18 35V45H3Z"/><path fill="var(--hole, #0c1420)" d="M9 18H12V25H9ZM36 18H39V25H36Z"/>',
};

export const isBuilding = (name: string): boolean => name in BUILDINGS;

/** A cottage or a stronghold. */
export const BuildingIcon = ({ name, className = "" }: { name: string; className?: string }) => (
  <svg className={`look-icon ${className}`} data-icon={name} viewBox="0 0 48 48" aria-hidden dangerouslySetInnerHTML={{ __html: BUILDINGS[name]! }} />
);

/** A tile's painting, as large as the icon it stands in for; what doesn't fit is cut off all round. */
export const Painting = ({ name, className = "" }: { name: string; className?: string }) => (
  <svg className={`look-icon painting ${className}`} data-icon={name} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <image href={paintingFile(name)} width="100" height="100" />
  </svg>
);
