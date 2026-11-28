// SPDX-License-Identifier: MIT
/** Extension points for the hosted service (which lives outside the open-source core). */
export const hooks = {
  /** Called after a dashboard settings change, so a host can drop its cached per-site config. */
  settingsChanged: (): void => {},
};
