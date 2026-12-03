// Adapted from Grump 1.2.5 renderer/js/system.js (updateEyeLook and eyeGlideStep).
export const FACE_ENTER_DISTANCE = 145;
const FACE_EXIT_DISTANCE = 161;
const EYE_RESPONSE = 0.055;

export interface FaceRoom {
  left: number;
  right: number;
}

export function isFaceNear(dx: number, dy: number, width: number, height: number, wasNear: boolean) {
  const edgeDistance = Math.hypot(
    Math.max(0, Math.abs(dx) - width / 2),
    Math.max(0, Math.abs(dy) - height / 2),
  );
  return edgeDistance < (wasNear ? FACE_EXIT_DISTANCE : FACE_ENTER_DISTANCE);
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function getFaceGaze(dx: number, dy: number, near: boolean, room: FaceRoom, vertical: number, rowHeight: number) {
  const side = dx < 0 ? room.left : room.right;
  const desiredX = near ? clamp(dx / 64, -1, 1) * Math.max(55, side) : dx / 22;
  const x = clamp(desiredX, -room.left, room.right);
  const sideRatio = Math.min(1, Math.abs(x) / Math.max(side, 1));
  const verticalRoom = vertical * (1 - 0.85 * sideRatio ** 3);
  const y = clamp(near ? clamp(dy / 22, -1, 1) * 10.5 : dy / 36, -verticalRoom, verticalRoom);
  // Use the visible upper half of the compact row, including when it sits at the screen edge.
  const glanceX = clamp((Math.abs(dx) - 18) / 62, 0, 1);
  const glanceY = clamp((-dy - 3) / Math.max(6, rowHeight * 0.4 - 3), 0, 1);
  return { x, y, glance: Math.sign(dx) * glanceX * glanceY };
}

export function stepFaceGaze(position: number, goal: number, velocity: number, dt: number) {
  const w = 1 / EYE_RESPONSE;
  const decay = Math.exp(-w * dt);
  const distance = position - goal;
  const step = (velocity + w * distance) * dt;
  return {
    position: goal + (distance + step) * decay,
    velocity: (velocity - w * step) * decay,
  };
}
