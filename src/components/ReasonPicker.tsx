"use client";

import { useState } from "react";
import { PRESET_REASONS } from "@/lib/types";

export function ReasonPicker({
  selected,
  customTags,
  onChange,
}: {
  selected: string[];
  customTags: string[];
  onChange: (reasons: string[]) => void;
}) {
  const [custom, setCustom] = useState("");
  const extras = customTags.filter((tag) => !PRESET_REASONS.includes(tag as (typeof PRESET_REASONS)[number]));
  const options = [...PRESET_REASONS, ...extras.filter((tag) => !PRESET_REASONS.includes(tag as (typeof PRESET_REASONS)[number]))];

  function toggle(reason: string) {
    onChange(selected.includes(reason) ? selected.filter((item) => item !== reason) : [...selected, reason]);
  }

  function addCustom() {
    const reason = custom.trim();
    if (!reason) return;
    if (!selected.includes(reason)) onChange([...selected, reason]);
    setCustom("");
  }

  return (
    <div className="reason-block">
      <p className="facet-name">错因</p>
      <div className="facet-options">
        {options.map((reason) => (
          <button key={reason} type="button" className="chip" aria-pressed={selected.includes(reason)} onClick={() => toggle(reason)}>
            {reason}
          </button>
        ))}
      </div>
      <div className="inline-add">
        <label>
          <span className="sr-only">自定义错因</span>
          <input
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addCustom();
              }
            }}
            placeholder="自己的错因，回车添加"
          />
        </label>
        <button type="button" className="btn-ghost btn-small" onClick={addCustom}>
          添加
        </button>
      </div>
    </div>
  );
}
