"use client";

import { useState } from "react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [text, setText] = useState(label);

  return (
    <button
      type="button"
      className="text-button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setText("Copied");
        } catch {
          setText("Select the text and copy it");
        }
        window.setTimeout(() => setText(label), 1600);
      }}
    >
      {text}
    </button>
  );
}
