import {
  DEFAULT_SOFT_WRAP,
  parseSoftWrapPreference,
  serializeSoftWrapPreference,
} from '../../application/workbench/preferencesPort';

const key = 'markflow_editor_preferences_v1';

export function readSoftWrapPreference(): boolean {
  try {
    return parseSoftWrapPreference(localStorage.getItem(key));
  } catch {
    return DEFAULT_SOFT_WRAP;
  }
}

export function writeSoftWrapPreference(softWrap: boolean): void {
  const serialized = serializeSoftWrapPreference(softWrap);
  try {
    localStorage.setItem(key, serialized);
  } catch {
    /* The active preference remains in memory when storage is unavailable. */
  }
}
