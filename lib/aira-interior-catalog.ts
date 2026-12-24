import catalog from "@/data/aira-interior-tours.json";

export function getAiraInteriorStack(unitNumber: string) {
  if (!/^(?:[1-9]|1[0-2])0[1-5]$/.test(unitNumber)) return null;
  return catalog.stacks.find(stack => stack.stack === unitNumber.slice(-2)) ?? null;
}

export function hasAiraInteriorTour(unitNumber: string): boolean {
  return getAiraInteriorStack(unitNumber) !== null;
}

export function getAiraInteriorHref(unitNumber: string): string {
  return `/walkthrough?project=aira&unit=${encodeURIComponent(unitNumber)}`;
}
