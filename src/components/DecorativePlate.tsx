/** Decorative reference artwork, never a source of canonical world information. */
export function DecorativePlate({ variant = 0 }: { variant?: 0 | 1 }) {
  return (
    <div className={"decorative-plate plate-" + variant} aria-hidden="true">
      <span
        className="plate-art"
        style={{
          backgroundImage: `url(https://tryjuice.ai/api/photos/e68bd307-cc6a-449d-a060-41a52aacdd94/${variant}.jpg)`,
        }}
      />
      <div className="plate-shade" />
      <span className="plate-rule plate-rule-top" />
      <span className="plate-rule plate-rule-bottom" />
    </div>
  );
}
