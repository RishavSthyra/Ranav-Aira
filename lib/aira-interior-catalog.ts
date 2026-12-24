import catalog from "@/data/aira-interior-tours.json";

export function getAiraInteriorStack(unitNumber: string) {
  if (!/^(?:[1-9]|1[0-2])0[1-5]$/.test(unitNumber)) return null;
  const active = catalog.stacks.find(stack => stack.stack === unitNumber.slice(-2));
  if (active) return { ...active, pending: false };
  const pending = catalog.pendingStackConfigs.find(stack => stack.stack === unitNumber.slice(-2));
  return pending ? { ...pending, pending: true } : null;
}

export function hasAiraInteriorTour(unitNumber: string): boolean {
  return getAiraInteriorStack(unitNumber) !== null;
}

export function getAiraInteriorHref(unitNumber: string): string {
  return `/walkthrough?project=aira&unit=${encodeURIComponent(unitNumber)}`;
}
