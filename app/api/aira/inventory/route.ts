import { getAiraInventoryApartments } from "@/lib/aira-unit-inventory";

export function GET() {
  return Response.json({ apartments: getAiraInventoryApartments(), source: "aira-client-workbook" });
}
