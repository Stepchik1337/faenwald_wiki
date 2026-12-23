import { Catalogue, type Params } from "../_library/Catalogue";
import { Home } from "../_library/Home";
export default async function Catalog({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const p = await searchParams;
  return Object.keys(p).length ? <Catalogue params={p} /> : <Home />;
}
