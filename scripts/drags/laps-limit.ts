// How far a loop may stand open while a train runs its laps (scripts/drags/train-laps.ts), in LDU. Where the
// turn went on play, a loop may open as far as the play of the joint that closes it: what a real pin or ball
// gives. Else, and at a joint without play, it must stay closed to 0.001, as the solver's own exact motion does
// (DEAD_POINT_GAP in src/kinematics.ts). The coupling p71+p72 with p410+p411 of the test layout, a ball joint,
// opens 0.0096 on play (2026-12-27).

// A joint's own play: RADIAL and AXIAL, RADIAL, and BALL of src/kinematics.ts, which a test compares.
export const ownPlay = (kind: string): number => (kind === 'revolute' ? 0.35 : kind === 'slide' ? 0.1 : kind === 'ball' ? 0.05 : 0);

export const openLimit = (play: number, onPlay: boolean): number => (onPlay && play > 0 ? play : 0.001);
