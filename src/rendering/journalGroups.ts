/**
 * PURE presentation grouping for the Field Journal (no DOM/three — unit-testable).
 * Groups the roster by biome in world order, with per-biome found counts, so the
 * panel can show "Woodland — 2 of 4" sections instead of one flat 13-card list.
 *
 * Returns IDS only — it never exposes an undiscovered species' name (the panel
 * still renders a silhouette for un-found ids). No state mutation, no game logic.
 */

import {
  ACTIVITY_LABEL,
  BAIT_DISPLAY,
  BIOME_ORDER,
  BIOMES,
  SPECIES,
  SPECIES_ORDER,
  type BiomeId,
} from '../utils/constants';
import { isFound, type Journal } from '../state/Journal';

export interface BiomeGroup {
  biome: BiomeId;
  displayName: string;
  /** This biome's species ids, in SPECIES_ORDER (names NOT exposed). */
  ids: string[];
  /** How many of them the player has found. */
  found: number;
  /** Total species native to this biome. */
  total: number;
  /** Reachable yet? Meadow always; the others once earned (the locked affordance). */
  unlocked: boolean;
}

/** Group the roster by biome in BIOME_ORDER with per-biome found/total. The found
 *  counts sum to foundCount(journal) and the totals sum to SPECIES_ORDER.length. */
export function groupSpeciesByBiome(journal: Journal): BiomeGroup[] {
  return BIOME_ORDER.map((biome) => {
    const ids = SPECIES_ORDER.filter((id) => SPECIES[id].biome === biome);
    return {
      biome,
      displayName: BIOMES[biome].displayName,
      ids,
      found: ids.filter((id) => isFound(journal, id)).length,
      total: ids.length,
      unlocked: biome === 'meadow' || journal.unlockedBiomes.includes(biome),
    };
  });
}

/** ONE true clue for a species the player has not recorded yet — never its name. An animal with a set
 *  hour gives that hour (when it is out says most about where to wait); a round-the-clock animal (the
 *  whole Cave included) gives its diet, the same words as the found card's facts line, so it also
 *  tells the player which bait to carry. Read straight from the species data; adds no new copy. */
export function missingClue(id: string): string {
  const def = SPECIES[id as keyof typeof SPECIES];
  return def.activityWindow !== 'any'
    ? ACTIVITY_LABEL[def.activityWindow]
    : `Diet: ${BAIT_DISPLAY[def.bait].label}`;
}
