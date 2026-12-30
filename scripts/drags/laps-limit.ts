// How far a loop may stand open while a train runs its laps (scripts/drags/train-laps.ts), in LDU: as far as the
// play of the joint that closes it, what a real pin or ball gives, whether the turn went on play or not, since the
// solver takes any step that leaves its loops within their play (see withinPlay in src/kinematics.ts). A joint
// without play must stay closed to 0.001 (DEAD_POINT_GAP there). An opening past 0.001 is printed by name too,
// though it is within the play (see PRINTED).
// The 10194's coupling p150 with p1007 opens 0.0014 as the train goes back the way it came (2026-12-30): it stands
// between two places kept on the way there, where the loops are closed only past BLEND_GAP, 0.05.

// A joint's own play: RADIAL and AXIAL, RADIAL, and BALL of src/kinematics.ts, which a test compares.
export const ownPlay = (kind: string): number => (kind === 'revolute' ? 0.35 : kind === 'slide' ? 0.1 : kind === 'ball' ? 0.05 : 0);

export const PRINTED = 0.001;

// Signed by the orchestrator (decision 424), 2026-12-30: "the laps test's bar for an open loop is the joint's own play,
// on play or not, since the solver accepts any step within it; 0.001 is kept for a joint without play and as the line
// above which an opening is printed by name".
export const openLimit = (play: number): number => (play > 0 ? play : 0.001);
