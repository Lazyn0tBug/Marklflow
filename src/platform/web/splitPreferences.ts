import {
  DEFAULT_SPLIT_RATIO,
  parseSplitPreference,
  serializeSplitPreference,
} from '../../application/workbench/preferencesPort';

const key = 'markflow_split_preferences_v1';
const legacyKey = 'markflow_split_ratio';

export function readSplitPreference(): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) return parseSplitPreference(raw);
    // Same-origin legacy value is read only. Do not silently rewrite old preferences.
    return parseSplitPreference(null, localStorage.getItem(legacyKey));
  } catch {
    return DEFAULT_SPLIT_RATIO;
  }
}

export function writeSplitPreference(ratio: number): void {
  const serialized = serializeSplitPreference(ratio);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    /* Keep the current in-memory preference. */
  }
}
