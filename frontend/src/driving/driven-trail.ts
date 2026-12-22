import type { Coordinates } from '@wayfinder/shared';
import { distanceM, pathBetween, type DriveRoute } from './route-progress';

/** Off the route, a new point only after moving this far, so GPS noise draws no scribbles. */
const MIN_STEP_M = 5;

/**
 * The way the car has come since the drive began. A new route starts where the car is, after a
 * wrong turn and also with new travel times, so the parts driven on earlier routes are kept here.
 */
export class DrivenTrail {
  private before: Coordinates[] = [];
  private current: { route: DriveRoute; fromM: number; toM: number } | undefined;

  /** On a route, the line follows its road. */
  onRoute(route: DriveRoute, alongM: number) {
    if (!this.current || this.current.route !== route) {
      this.finish();
      this.current = { route, fromM: alongM, toM: alongM };
    }
    this.current.toM = Math.max(this.current.toM, alongM);
  }

  /** Off every route, as after a wrong turn, the line follows the car itself. */
  offRoute(location: Coordinates) {
    this.finish();
    const last = this.before.at(-1);
    if (!last || distanceM(last, location) >= MIN_STEP_M) this.before.push(location);
  }

  /** Neither, as while parked at a stop. */
  pause() {
    this.finish();
  }

  path(): Coordinates[] {
    if (!this.current) return this.before;
    const { route, fromM, toM } = this.current;
    return [...this.before, ...pathBetween(route, fromM, toM)];
  }

  private finish() {
    if (!this.current) return;
    const { route, fromM, toM } = this.current;
    this.before.push(...pathBetween(route, fromM, toM));
    this.current = undefined;
  }
}
