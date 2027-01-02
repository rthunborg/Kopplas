import { OperatorUnavailable } from "@/components/operator-console/OperatorUnavailable";
import { OperatorConsole } from "@/components/operator-console/OperatorConsole";
import { readOperatorConsole } from "@/server/read-models/operator-console";
import { resolvePlatformOperator } from "@/server/auth/resolve-platform-operator";

export const dynamic = "force-dynamic";

export default async function OperatorPage() {
  if (!(await resolvePlatformOperator()).ok) return <OperatorUnavailable />;
  const result = await readOperatorConsole();
  if (!result.ok) return <OperatorUnavailable />;
  return <OperatorConsole rows={result.data} />;
}
