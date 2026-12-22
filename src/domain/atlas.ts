import { z } from "zod";

export const atlasPosition = z
  .object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    from: z.number().int().min(-100000).max(100000).optional(),
    to: z.number().int().min(-100000).max(100000).optional(),
  })
  .strict()
  .refine(
    (p) => p.from === undefined || p.to === undefined || p.from <= p.to,
    "Проверьте границы периода",
  );

export type AtlasPoint = z.infer<typeof atlasPosition> & {
  id: string;
  title: string;
  url: string;
  layer: string;
  canon: boolean;
};
export function visibleAt(
  position: Partial<Pick<AtlasPoint, "from" | "to">>,
  year: number | null,
) {
  return (
    year === null ||
    ((position.from === undefined || position.from <= year) &&
      (position.to === undefined || position.to >= year))
  );
}
