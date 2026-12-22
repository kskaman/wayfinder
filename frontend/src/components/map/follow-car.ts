import type { Coordinates } from '@wayfinder/shared';
import { Marker, type Map, type MapLibreEvent, type PaddingOptions } from 'maplibre-gl';
import { DrivenTrail } from '../../driving/driven-trail';
import { distanceM, headingOf, pointAt } from '../../driving/route-progress';
import {
  CAR_CLASS,
  CAR_ICON,
  FOLLOW_PAUSE_MS,
  FOLLOW_PITCH,
  FOLLOW_ZOOM,
  GLIDE_MS,
  isFar,
  MIN_HEADING_M,
  prefersLessMotion,
  type Car,
} from './map-config';
import { drawDriven } from './map-layers';
import { easeOut, mix, mixPoints, shareDone, turnBetween } from './map-motion';

/** The car points along the road this far ahead, so it turns with the road. */
const LOOK_AHEAD_M = 15;
/** Smaller is quicker. The car turns faster than the map, so the map never swings. */
const CAR_TURN_MS = 150;
const MAP_TURN_MS = 450;
/** The line behind the car is redrawn this often, which the car itself hides. */
const DRIVEN_EVERY_MS = 100;
/** Positions come about once a second. A longer gap is caught up with quickly. */
const MAX_STEP_MS = 1_500;

type Place = { location: Coordinates; alongM: number };

/**
 * Moves the car smoothly from one position to the next, along the road when it is on the route,
 * and keeps the map behind it. Moving the map by hand pauses that until `recenter`, or for a few
 * seconds.
 */
export function followCar(
  map: Map,
  getCovered: () => Required<PaddingOptions>,
  onFollowingChange: (isFollowing: boolean) => void,
) {
  const element = document.createElement('div');
  element.className = CAR_CLASS;
  element.innerHTML = CAR_ICON;
  const marker = new Marker({ element, rotationAlignment: 'map', subpixelPositioning: true });

  let target: Car | undefined;
  let from: Place & { route?: Car['route'] };
  let shown: Place;
  let step = { startedAt: 0, durationMs: 0 };
  let heading: number | undefined;
  let headingFrom: Coordinates;
  let mapHeading = 0;
  /** Everything driven since the drive began, also on earlier routes. */
  const trail = new DrivenTrail();
  let drivenAt = 0;
  let lastFrameAt = 0;
  let frame = 0;

  /** The view that the map is gliding away from, to get behind the car. */
  let glide: { startedAt: number; view: ReturnType<typeof readView> } | undefined;
  let isFollowing = true;
  let isHeld = false;
  let resume: ReturnType<typeof setTimeout> | undefined;

  const readView = () => ({
    center: { lat: map.getCenter().lat, lng: map.getCenter().lng },
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
    padding: { top: 0, bottom: 0, left: 0, right: 0, ...map.getPadding() },
  });

  const run = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const moveMap = (now: number) => {
    const share = glide ? shareDone(glide.startedAt, GLIDE_MS, now) : 1;
    const view = glide?.view ?? readView();
    const k = easeOut(share);
    const padding = getCovered();
    // More room ahead of the car than behind it.
    const visiblePx = map.getContainer().clientHeight - padding.top - padding.bottom;
    padding.top += visiblePx * 0.4;
    const bearing = prefersLessMotion() ? 0 : mapHeading;
    map.jumpTo({
      center: mixPoints(view.center, shown.location, k),
      zoom: mix(view.zoom, glide ? FOLLOW_ZOOM : view.zoom, k),
      pitch: mix(view.pitch, prefersLessMotion() ? 0 : FOLLOW_PITCH, k),
      bearing: view.bearing + turnBetween(view.bearing, bearing) * k,
      padding: {
        top: mix(view.padding.top, padding.top, k),
        bottom: mix(view.padding.bottom, padding.bottom, k),
        left: mix(view.padding.left, padding.left, k),
        right: mix(view.padding.right, padding.right, k),
      },
    });
    if (share === 1) glide = undefined;
  };

  /** Along the road where possible. Elsewhere the last few meters show the direction. */
  const findHeading = () => {
    const { route, isOnRoute } = target!;
    if (route && isOnRoute) {
      const ahead = pointAt(route, shown.alongM + LOOK_AHEAD_M);
      if (distanceM(shown.location, ahead) > 1) return headingOf(shown.location, ahead);
    } else if (distanceM(headingFrom, shown.location) >= MIN_HEADING_M) {
      const wanted = headingOf(headingFrom, shown.location);
      headingFrom = shown.location;
      return wanted;
    }
    return undefined;
  };

  let wantedHeading: number | undefined;
  function draw(now: number) {
    frame = 0;
    if (!target) return;
    const elapsedMs = Math.min(100, Math.max(0, now - lastFrameAt));
    lastFrameAt = now;
    const share = shareDone(step.startedAt, step.durationMs, now);

    const { route, isOnRoute } = target;
    if (route && isOnRoute && from.route === route) {
      const alongM = mix(from.alongM, target.alongM, share);
      shown = { alongM, location: pointAt(route, alongM) };
    } else {
      const goal = route && isOnRoute ? pointAt(route, target.alongM) : target.location;
      shown = { alongM: target.alongM, location: mixPoints(from.location, goal, share) };
    }

    wantedHeading = findHeading() ?? wantedHeading;
    let isTurning = false;
    if (wantedHeading !== undefined) {
      if (heading === undefined) {
        element.dataset.heading = '';
        heading = mapHeading = wantedHeading;
      }
      heading += turnBetween(heading, wantedHeading) * (1 - Math.exp(-elapsedMs / CAR_TURN_MS));
      mapHeading += turnBetween(mapHeading, heading) * (1 - Math.exp(-elapsedMs / MAP_TURN_MS));
      isTurning = Math.abs(turnBetween(mapHeading, wantedHeading)) > 0.3;
      marker.setRotation(heading);
    }
    marker.setLngLat(shown.location).addTo(map);

    if (route && isOnRoute) trail.onRoute(route, shown.alongM);
    else if (target.isOffRoute) trail.offRoute(shown.location);
    else trail.pause();
    if (share === 1 || now - drivenAt >= DRIVEN_EVERY_MS) {
      drawDriven(map, trail.path());
      drivenAt = now;
    }
    if (isFollowing && !isHeld) moveMap(now);
    if (share < 1 || isTurning || glide) run();
  }

  const recenter = () => {
    clearTimeout(resume);
    isFollowing = true;
    onFollowingChange(true);
    // From far away, gliding would only show an empty map on the way.
    glide = {
      view: readView(),
      startedAt:
        prefersLessMotion() || (shown && isFar(map, shown.location)) ? 0 : performance.now(),
    };
    run();
  };

  const letGo = () => {
    glide = undefined;
    isFollowing = false;
    onFollowingChange(false);
    clearTimeout(resume);
    resume = setTimeout(recenter, FOLLOW_PAUSE_MS);
  };
  // Only movements made by hand have an original event.
  const onMove = (event: MapLibreEvent) => {
    if (event.originalEvent) letGo();
  };
  // Moving the map on every frame would end a drag before it starts, so a finger stops it first.
  const hold = () => (isHeld = true);
  const release = () => {
    if (!isHeld) return;
    isHeld = false;
    run();
  };
  const container = map.getCanvasContainer();
  container.addEventListener('pointerdown', hold);
  container.addEventListener('wheel', letGo, { passive: true });
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  map.on('movestart', onMove);
  map.on('moveend', onMove);
  // A parked car sends no new positions, so a window of another size needs its own frame.
  map.on('resize', run);

  return {
    recenter,
    update(car: Car) {
      const now = performance.now();
      const isFirst = !target;
      if (isFirst) {
        const start = car.route && car.isOnRoute ? pointAt(car.route, car.alongM) : car.location;
        shown = { location: start, alongM: car.alongM };
        headingFrom = start;
      }
      from = { ...shown, route: target?.isOnRoute ? target.route : undefined };
      // As long as the last wait, so the car arrives just as the next position comes in.
      const durationMs =
        isFirst || prefersLessMotion() ? 0 : Math.min(MAX_STEP_MS, (now - step.startedAt) * 1.1);
      step = { startedAt: now, durationMs };
      target = car;
      if (isFirst) recenter();
      else run();
    },
    stop() {
      cancelAnimationFrame(frame);
      frame = -1;
      clearTimeout(resume);
      container.removeEventListener('pointerdown', hold);
      container.removeEventListener('wheel', letGo);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      map.off('movestart', onMove);
      map.off('moveend', onMove);
      map.off('resize', run);
      marker.remove();
      drawDriven(map, []);
    },
  };
}
