"use client";
import { useState } from "react";
/** Decorative reference artwork, never a source of canonical world information. */
export function DecorativePlate({ variant = 0 }: { variant?: 0 | 1 }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={"decorative-plate plate-" + variant} aria-hidden="true">
      {!failed && (
        <img
          src={`https://tryjuice.ai/api/photos/e68bd307-cc6a-449d-a060-41a52aacdd94/${variant}.jpg`}
          alt=""
          onError={() => setFailed(true)}
          loading={variant === 0 ? "eager" : "lazy"}
        />
      )}
      <div className="plate-shade" />
      <span className="plate-rule plate-rule-top" />
      <span className="plate-rule plate-rule-bottom" />
    </div>
  );
}
