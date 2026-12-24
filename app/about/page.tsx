import React from "react";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "About",
  description:
    "Learn more about AIRA by Ranav and explore its residences, amenities, and interactive walkthroughs.",
  keywords: [
    "about AIRA by Ranav",
    "project information",
    "residential development",
  ],
});

export default function page() {
  return (
    <div>This is 2nd Page</div>
  );
}
