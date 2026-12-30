import { PublicPage } from "@/components/public";
import { DiagramPlayer } from "@/components/diagram/player";

export default function DiagramsPage() {
  return (
    <PublicPage title="See how it works" intro="Press Play, or step through with Next. Purple means in use, red means at risk and green means handled.">
      <DiagramPlayer id="attack" />
      <DiagramPlayer id="agent" />
      <DiagramPlayer id="pipeline" />
    </PublicPage>
  );
}
