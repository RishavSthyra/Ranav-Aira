import source from "@/data/aira-room-dimensions.json";

export type AiraRoomMeasurement = { label: string; metres: number[] };
type AiraRoomVariant = { cadAuditVariant: string; family: string; additionalRooms: AiraRoomMeasurement[] };
const families: Record<string, { rooms: AiraRoomMeasurement[] }> = source.families;
const variants: Record<string, AiraRoomVariant> = source.variants;

export function formatAiraMetresAsFeetAndInches(metres: number): string {
  if (!Number.isFinite(metres) || metres <= 0) throw new Error("Expected a positive CAD dimension in metres");
  const inches = Math.round(metres / 0.0254);
  return `${Math.floor(inches / 12)}'-${inches % 12}\"`;
}

/** Explicit AIRA CAD family mapping; unknown IDs never borrow another layout. */
export function getAiraRoomMeasurements(variantId: string): AiraRoomMeasurement[] {
  const variant = Object.hasOwn(variants, variantId) ? variants[variantId] : undefined;
  const family = variant && families[variant.family];
  if (!variant || !family) return [];
  return [...family.rooms, ...variant.additionalRooms].map(room => ({ ...room, metres: [...room.metres] }));
}

export function getAiraRoomDimensions(variantId: string): string {
  return getAiraRoomMeasurements(variantId)
    .map(room => `${room.label}: ${room.metres.map(formatAiraMetresAsFeetAndInches).join(" × ")}`)
    .join(" | ");
}
