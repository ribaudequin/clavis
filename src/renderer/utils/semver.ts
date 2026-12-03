// UX-15 — A tiny semver comparison for the "new version available" badge.
//
// The app compares the latest GitHub release tag against the running app version. Both
// arrive as strings that may carry a leading `v` and a pre-release suffix (`-beta`, `-rc.1`,
// …). A plain `tag !== version` string compare is wrong in both directions: it flags a
// downgrade as an update, and it flags `1.3.6` vs `1.3.6-beta` as different. The badge must
// appear only when the latest release is strictly GREATER than the installed version.
//
// No dependency is pulled in for this (none exists in package.json): the numeric core
// `major.minor.patch` is compared field by field. Pre-release/build metadata is stripped
// before the compare, so the two sides are judged on their release core alone.

/** Strips a leading `v` and any pre-release/build suffix, leaving `major.minor.patch`. */
function core(version: string): [number, number, number] {
  const cleaned = version.trim().replace(/^v/i, '').split(/[-+]/, 1)[0];
  const [major = 0, minor = 0, patch = 0] = cleaned.split('.').map((part) => Number.parseInt(part, 10) || 0);
  return [major, minor, patch];
}

/**
 * True only when `latest` is strictly newer than `current`, comparing the numeric
 * `major.minor.patch` core after stripping a leading `v` and any pre-release suffix.
 * Equal versions (including `1.3.6` vs `1.3.6-beta`) and downgrades return false.
 */
export function isNewerVersion(latest: string, current: string): boolean {
  const [majL, minL, patL] = core(latest);
  const [majC, minC, patC] = core(current);
  if (majL !== majC) return majL > majC;
  if (minL !== minC) return minL > minC;
  return patL > patC;
}