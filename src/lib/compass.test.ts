import { describe, expect, it } from "vitest";
import {
  bearingToJerusalem,
  cardinalFor,
  distanceToJerusalemKm,
  angularDistance,
  headingFromEvent,
  initialBearing,
  isAligned,
  needleRotation,
  unwrapAngle,
} from "@/lib/compass";

describe("compass", () => {
  it("computes the great-circle initial bearing", () => {
    expect(initialBearing({ lat: 0, lng: 0 }, { lat: 10, lng: 0 })).toBeCloseTo(0, 5);
    expect(initialBearing({ lat: 0, lng: 0 }, { lat: 0, lng: 10 })).toBeCloseTo(90, 5);
    expect(initialBearing({ lat: 10, lng: 0 }, { lat: 0, lng: 0 })).toBeCloseTo(180, 5);
  });

  it("points toward Jerusalem from known cities", () => {
    // New York: initial great-circle bearing is roughly north-east.
    const ny = bearingToJerusalem({ lat: 40.7128, lng: -74.006 });
    expect(ny).toBeGreaterThan(45);
    expect(ny).toBeLessThan(65);
    // Paris: south-east.
    const paris = bearingToJerusalem({ lat: 48.8566, lng: 2.3522 });
    expect(paris).toBeGreaterThan(110);
    expect(paris).toBeLessThan(135);
    expect(distanceToJerusalemKm({ lat: 48.8566, lng: 2.3522 })).toBeGreaterThan(3200);
    expect(distanceToJerusalemKm({ lat: 48.8566, lng: 2.3522 })).toBeLessThan(3400);
  });

  it("maps bearings to 8 cardinal points", () => {
    expect(cardinalFor(0)).toBe("N");
    expect(cardinalFor(359)).toBe("N");
    expect(cardinalFor(44)).toBe("NE");
    expect(cardinalFor(135)).toBe("SE");
    expect(cardinalFor(270)).toBe("W");
  });

  it("unwraps rotation the short way", () => {
    expect(unwrapAngle(350, 10)).toBe(370);
    expect(unwrapAngle(10, 350)).toBe(-10);
    expect(unwrapAngle(-720, 90)).toBe(-630);
  });

  it("reads iOS and absolute headings", () => {
    const ios = {
      webkitCompassHeading: 42,
      absolute: false,
      alpha: 0,
    } as unknown as DeviceOrientationEvent;
    expect(headingFromEvent(ios)).toBe(42);
    const abs = { absolute: true, alpha: 90 } as unknown as DeviceOrientationEvent;
    expect(headingFromEvent(abs)).toBe(270);
    const rel = { absolute: false, alpha: 90 } as unknown as DeviceOrientationEvent;
    expect(headingFromEvent(rel)).toBeNull();
  });

  it("rotates the needle relative to heading or north", () => {
    expect(needleRotation(120, null)).toBe(120);
    expect(needleRotation(120, 100)).toBe(20);
    expect(needleRotation(10, 350)).toBe(20);
    expect(needleRotation(350, 10)).toBe(340);
    expect(needleRotation(-30, null)).toBe(330);
  });

  it("measures angular distance and alignment", () => {
    expect(angularDistance(355, 5)).toBe(10);
    expect(angularDistance(90, 270)).toBe(180);
    expect(isAligned(120, 115)).toBe(true);
    expect(isAligned(2, 356)).toBe(true);
    expect(isAligned(120, 100)).toBe(false);
    expect(isAligned(120, null)).toBe(false);
  });
});
