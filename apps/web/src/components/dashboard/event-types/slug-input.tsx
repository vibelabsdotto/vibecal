"use client";

import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { displayHost } from "../icon-actions";

/** Slug field with the public URL prefix ("cal.example/username/"). Normalizes to `[a-z0-9-]`. */
export function SlugInput({
  id,
  prefix,
  value,
  onChange,
  invalid,
  disabled,
}: {
  id: string;
  prefix: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const host = displayHost(prefix);
  return (
    <InputGroup data-disabled={disabled || undefined}>
      <InputGroupAddon className="max-w-[55%] pr-0">
        <InputGroupText className="min-w-0 truncate" title={`${host}/`}>
          <span className="truncate">{host}/</span>
        </InputGroupText>
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        value={value}
        maxLength={60}
        disabled={disabled}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={invalid || undefined}
        className="pl-0.5"
        onChange={(event) => onChange(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))}
      />
    </InputGroup>
  );
}
