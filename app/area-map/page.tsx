import { CustomStyleExample } from "@/components/MapComponent";
import React from "react";
import { buildPageMetadata } from "@/lib/metadata";

export const metadata = buildPageMetadata({
  title: "Area Map",
  description:
    "Explore schools, hospitals, shopping, metro stations and workplaces near AIRA on Soukya Road, Koraluru, near Whitefield through the interactive area map.",
  keywords: [
    "area map",
    "location map",
    "nearby landmarks",
    "AIRA Whitefield location",
  ],
});

export default function page() {
  return (
    <React.Fragment>
      <CustomStyleExample />
    </React.Fragment>
  );
}
