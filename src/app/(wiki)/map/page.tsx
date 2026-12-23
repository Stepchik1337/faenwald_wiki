import { Atlas } from "./Atlas";
import { platformSections } from "@/domain/platform";

const { title } = platformSections.map;

export const metadata = { title };

export default function Page() {
  return (
    <>
      <h1>{title}</h1>
      <Atlas />
    </>
  );
}
