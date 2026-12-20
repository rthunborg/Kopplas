import { Suspense } from "react";
import { CalculationWorkspace } from "@/components/calculations/CalculationWorkspace";
import { ReadLoadingRegion } from "@/components/ui/ReadLoadingRegion";

export const dynamic = "force-dynamic";

export default async function CalculationEditorPage({
  params,
}: {
  params: Promise<{ calculationId: string }>;
}) {
  const { calculationId } = await params;
  return (
    <Suspense key={calculationId} fallback={<ReadLoadingRegion label="Läser kalkyl…" />}>
      <CalculationWorkspace calculationId={calculationId} />
    </Suspense>
  );
}
