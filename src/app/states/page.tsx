import { PlatformPlaceholder } from "@/components/PlatformPlaceholder";
import { platformSections } from "@/domain/platform";

const { title } = platformSections.states;

export const metadata = { title };

export default function Page() {
  return <PlatformPlaceholder title={title} />;
}
