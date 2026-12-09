// Who works where: for each region (folder), the people behind its recent commits.
// Shared by the /api/crew route (which fetches) and the Crew lens (which draws).

export interface RegionCrew {
  path: string;
  sampled: number; // non-merge commits among the most recent 100
  since: string | null; // date of the oldest sampled commit
  people: { key: string; login: string | null; name: string; avatar: string | null; commits: number }[];
}

export const MAX_REGIONS = 20;
export const SAMPLE = 100;

/** Smallest number of people who together made at least half of the sampled commits. */
export function busFactor(r: RegionCrew): number {
  let sum = 0;
  for (let i = 0; i < r.people.length; i++) {
    sum += r.people[i].commits;
    if (sum * 2 >= r.sampled) return i + 1;
  }
  return r.people.length;
}
