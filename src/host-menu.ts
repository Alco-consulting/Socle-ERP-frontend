import { APPLICATIONS, AppNavLink } from './app/core/navigation/applications';
import { gatesOfApplication, gatesOn } from './app/core/navigation/gates';

/** A screen of the menu, with every permission its address needs. */
export interface HostMenuLink {
  readonly label: string;
  readonly path: string;
  readonly group: string;
  readonly permissions: readonly string[];
}

/** One entry of the menu: a screen of its own, or a list of them. */
export interface HostMenuEntry {
  readonly label: string;
  readonly icon: string;
  readonly links: readonly HostMenuLink[];
}

/** The menu another application draws in its bar (`menu.json`, backend note 0083). */
export const HOST_MENU: readonly HostMenuEntry[] = APPLICATIONS.filter(
  (app) => app.id === 'accounting',
).flatMap((app) => {
  const gates = gatesOfApplication(app);
  const link = ({ label, path, group = '' }: AppNavLink): HostMenuLink => ({
    label,
    path,
    group,
    permissions: [
      ...new Set([app.permission, ...gatesOn(gates, path).map((gate) => gate.permission)]),
    ].filter((permission) => permission !== undefined),
  });
  return app.nav.map(({ label, icon, path = '', children }) => ({
    label,
    icon: icon ?? '',
    links: children
      ? children.filter((child) => !child.unavailable).map(link)
      : [link({ label, path })],
  }));
});
