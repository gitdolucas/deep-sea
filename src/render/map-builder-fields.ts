export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = "", text = "",
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

export function button(text: string, action: () => void, className = ""): HTMLButtonElement {
  const el = element("button", className, text);
  el.type = "button";
  el.addEventListener("click", action);
  return el;
}

export function section(title: string, ...items: HTMLElement[]): HTMLElement {
  const el = element("section", "editor-section");
  el.append(element("h3", "", title), ...items);
  return el;
}

export function field(label: string, control: HTMLElement): HTMLLabelElement {
  const el = element("label", "editor-field");
  el.append(element("span", "", label), control);
  return el;
}

export function row(...items: HTMLElement[]): HTMLElement {
  const el = element("div", "editor-row");
  el.append(...items);
  return el;
}

export function selectField(
  label: string, value: string, options: readonly (readonly [string, string])[],
  update: (value: string) => void,
): HTMLLabelElement {
  const el = element("select");
  for (const [key, name] of options) el.add(new Option(name, key));
  el.value = value;
  el.addEventListener("change", () => update(el.value));
  return field(label, el);
}

export function numberField(
  label: string, value: number | undefined, update: (value: number | undefined) => void,
  options: { min?: number; max?: number; step?: string; placeholder?: string; optional?: boolean } = {},
): HTMLLabelElement {
  const el = element("input");
  el.type = "number";
  el.min = String(options.min ?? 0);
  if (options.max !== undefined) el.max = String(options.max);
  el.step = options.step ?? "1";
  el.value = value === undefined ? "" : String(value);
  el.placeholder = options.placeholder ?? "";
  el.required = !options.optional;
  el.addEventListener("change", () => {
    if (!el.reportValidity()) {
      el.value = value === undefined ? "" : String(value);
      return;
    }
    value = el.value === "" ? undefined : el.valueAsNumber;
    update(value);
  });
  return field(label, el);
}
