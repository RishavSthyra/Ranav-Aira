import type { Metadata } from "next";
import ProjectLayoutMap from "@/components/ProjectLayoutMap";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Project Layout",
  description:
    "View the interactive AIRA by Ranav project layout with amenities mapping and spatial context.",
  keywords: [
    "project layout",
    "amenities map",
    "site plan",
    "AIRA by Ranav layout",
  ],
});

export default function ProjectLayoutPage() {
  return <ProjectLayoutMap />;
}
