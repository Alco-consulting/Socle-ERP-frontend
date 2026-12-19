import { AlcoApplication, AppNavEntry } from './applications';

/** A condition on every URL under `path` (relative to its application). */
export interface Gate {
  readonly path: string;
  readonly permission?: string;
  readonly feature?: string;
}

function gatesOf(nav: readonly AppNavEntry[], prefix = ''): Gate[] {
  const join = (path: string) => (prefix ? `${prefix}/${path}` : path);
  return nav.flatMap((entry): Gate[] => {
    if (!entry.children) {
      return entry.path !== undefined
        ? [{ path: join(entry.path), permission: entry.permission }]
        : [];
    }
    return entry.children
      .filter((child) => !child.unavailable)
      .flatMap((child) => [
        { path: join(child.path), permission: entry.permission },
        { path: join(child.path), permission: child.permission },
      ]);
  });
}

/** Every condition of an application: its menu's, its other screens', its sections'. */
export function gatesOfApplication(app: AlcoApplication): Gate[] {
  return [
    ...gatesOf(app.nav),
    // Les écrans hors menu gardent leurs droits.
    ...(app.offMenu ?? []).map((link) => ({ path: link.path, permission: link.permission })),
    ...(app.sections ?? []).flatMap((section) => [
      { path: section.path, permission: section.permission, feature: section.feature },
      ...gatesOf(section.nav, section.path),
    ]),
  ];
}

/** The conditions a path (relative to its application) must all meet. */
export function gatesOn(gates: readonly Gate[], path: string): Gate[] {
  return gates.filter((gate) => path === gate.path || path.startsWith(`${gate.path}/`));
}
