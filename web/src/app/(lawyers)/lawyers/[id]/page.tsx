import type { Metadata } from "next";
import { LawyerProfile } from "./LawyerProfile";

export const metadata: Metadata = {
  title: "Advocate profile",
  description:
    "Profile, reviews, rating summary and consultation options for a verified SheLaw advocate. This is legal information, not legal advice.",
};

export default async function LawyerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LawyerProfile lawyerId={id} />;
}
