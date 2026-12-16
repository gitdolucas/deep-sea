import { availableLanes, defaultWaveGroup, EDITOR_DEFAULT_WAVE_PREP } from "../game/map-authoring.js";
import { KILL_SHELL_REWARD } from "../game/economy-controller.js";
import { ENEMY_VARIANTS, ENEMY_VARIANT_KEYS, type EnemyVariantKey } from "../game/enemy-variants.js";
import type { MapDocument, WaveDefinition, WaveGroupDefinition } from "../game/map-types.js";
import { MVP_STARTING_SHELLS } from "../game/mvp-constants.js";
import { ENEMY_TYPE_KEYS, type EnemyTypeKey } from "../game/types.js";
import { button, element, field, numberField, row, section, selectField } from "./map-builder-fields.js";

const ENEMIES = ENEMY_TYPE_KEYS.map((type) => [type, ENEMY_VARIANTS[type].standard.name] as const);
const VARIANTS: Record<EnemyVariantKey, string> = {
  standard: "Padrão", swift: "Veloz", guard: "Guarda", heavy: "Pesada",
};
const format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const totalEnemies = (wave: WaveDefinition) => wave.groups.reduce((total, group) => total + group.count, 0);
const enemyTotalLabel = (count: number) => `${count} ${count === 1 ? "inimigo" : "inimigos"}`;

export class WaveEditor {
  readonly root = element("div", "editor-controls");
  private readonly waveList = element("div", "editor-wave-list");
  private readonly panel = element("div", "editor-wave-panel");
  private selected = 0;
  private metrics?: HTMLElement;

  constructor(
    private readonly getDoc: () => MapDocument,
    private readonly onChange: (doc: MapDocument) => void,
    private readonly onSelection: () => void,
  ) {
    this.root.append(section("Ondas", this.waveList), this.panel);
  }

  private get wave(): WaveDefinition | undefined {
    return this.getDoc().waves[this.selected];
  }

  paths(): string[] {
    return this.wave?.groups.map((group) => group.pathId) ?? [];
  }

  label(): string {
    const wave = this.wave;
    return wave ? `Onda ${wave.wave} · ${enemyTotalLabel(totalEnemies(wave))}` : "Adicione a primeira onda para destacar suas rotas.";
  }

  reset(): void {
    this.selected = 0;
    this.render();
  }

  render(openGroup?: number): void {
    const doc = this.getDoc();
    this.selected = Math.min(this.selected, Math.max(0, doc.waves.length - 1));
    this.renderWaveList();
    this.panel.replaceChildren();
    this.metrics = undefined;
    const starting = numberField("Conchas iniciais da partida", doc.startingShells, (startingShells) => {
      this.onChange({ ...this.getDoc(), startingShells });
    }, { optional: true, placeholder: String(MVP_STARTING_SHELLS) });
    this.panel.append(section("Economia da partida", starting));
    const wave = this.wave;
    if (!wave) {
      this.panel.append(element("p", "editor-muted editor-empty", "Crie uma onda para definir inimigos, rotas e conchas."));
      return;
    }

    const boss = element("input");
    boss.type = "checkbox";
    boss.checked = wave.isBoss;
    boss.addEventListener("change", () => this.updateWave({ isBoss: boss.checked }));
    const bossField = field("Onda de chefe", boss);
    bossField.classList.add("editor-checkbox");
    this.metrics = element("p", "editor-wave-metrics");
    const economy = section(`Onda ${wave.wave}`, row(
      numberField("Preparação (s)", wave.prepTime, (prepTime) => this.updateWave({ prepTime: prepTime! }), { step: "any" }),
      numberField("Conchas da onda", wave.shellBudget, (shellBudget) => this.updateWave({ shellBudget }), {
        optional: true, max: Number.MAX_SAFE_INTEGER, placeholder: `${KILL_SHELL_REWARD} por abate`,
      }),
    ), bossField, this.metrics);
    this.panel.append(economy);
    this.updateMetrics();

    const laneOptions = availableLanes(doc);
    const controls = element("div", "editor-groups");
    wave.groups.forEach((group, index) => controls.append(this.renderGroup(group, index, openGroup === index)));
    const add = button("+ Grupo", () => {
      const lane = availableLanes(this.getDoc())[0];
      const selected = this.wave;
      if (!lane || !selected) return;
      this.updateWave({ groups: [...selected.groups, defaultWaveGroup(lane)] });
      this.render(selected.groups.length);
    }, "editor-small");
    add.disabled = laneOptions.length === 0;
    const remove = button("Excluir onda", () => this.removeWave(), "editor-small editor-danger");
    this.panel.append(section("Grupos de inimigos", controls, row(add, remove)));
  }

  private renderWaveList(): void {
    this.waveList.replaceChildren();
    this.getDoc().waves.forEach((wave, index) => {
      const tab = button(`Onda ${wave.wave}`, () => {
        this.selected = index;
        this.render();
        this.onSelection();
        this.waveList.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
      }, "editor-wave-tab");
      tab.setAttribute("aria-pressed", String(index === this.selected));
      this.waveList.append(tab);
    });
    const add = button("+ Onda", () => this.addWave(), "editor-wave-tab editor-wave-add");
    this.waveList.append(add);
  }

  private renderGroup(group: WaveGroupDefinition, index: number, open: boolean): HTMLElement {
    type GroupEdit = Partial<WaveGroupDefinition>;
    const update = (patch: GroupEdit) => this.updateGroup(index, patch);
    const lanes = availableLanes(this.getDoc());
    const laneIndex = lanes.findIndex((lane) => lane.spawnId === group.spawnId && lane.pathId === group.pathId);
    const laneOptions: [string, string][] = lanes.map((lane, i) => [String(i), lane.label]);
    if (laneIndex === -1) laneOptions.unshift(["-1", "Selecione uma rota"]);
    const properties = element("details", "editor-advanced");
    properties.open = open;
    const variant = element("div");
    const renderVariant = (enemyType: EnemyTypeKey, value: EnemyVariantKey) => {
      variant.replaceChildren(selectField("Variante", value, ENEMY_VARIANT_KEYS.map((key) => [
        key, key === "standard" ? VARIANTS[key] : `${VARIANTS[key]} · ${ENEMY_VARIANTS[enemyType][key].name}`,
      ]), (selected) => update({ variant: selected === "standard" ? undefined : selected as EnemyVariantKey })));
    };
    renderVariant(group.enemyType, group.variant ?? "standard");
    properties.append(
      element("summary", "", "Variante, armadura e atributos"),
      variant,
      selectField("Armadura", group.armored === undefined ? "variant" : String(group.armored), [
        ["variant", "Da variante"], ["true", "Completa"], ["false", "Sem armadura"],
      ], (mode) => update({ armored: mode === "variant" ? undefined : mode === "true" })),
      row(
        numberField("Multiplicador de vida", group.hpMultiplier, (n) => update({ hpMultiplier: n! }), { min: 0.01, step: "any" }),
        numberField("Multiplicador de velocidade", group.speedMultiplier, (n) => update({ speedMultiplier: n! }), { min: 0.01, step: "any" }),
      ),
    );
    const card = element("div", "editor-enemy-group");
    const title = element("div", "editor-section-heading");
    const remove = button("Excluir", () => {
      const wave = this.wave;
      if (!wave) return;
      this.updateWave({ groups: wave.groups.filter((_, groupIndex) => groupIndex !== index) });
      this.render();
    }, "editor-small editor-danger");
    remove.setAttribute("aria-label", `Excluir grupo ${index + 1}`);
    title.append(element("h4", "", `Grupo ${index + 1}`), remove);
    card.append(
      title,
      row(
        selectField("Inimigo", group.enemyType, ENEMIES, (enemy) => {
          const enemyType = enemy as EnemyTypeKey;
          const chosen = this.wave?.groups[index]?.variant ?? "standard";
          update({ enemyType });
          renderVariant(enemyType, chosen);
        }),
        numberField("Quantidade", group.count, (count) => update({ count: count! }), { min: 1 }),
      ),
      selectField("Entrada e rota", String(laneIndex), laneOptions, (value) => {
        const lane = lanes[Number(value)];
        if (lane) update({ spawnId: lane.spawnId, pathId: lane.pathId });
      }),
      row(
        numberField("Atraso (s)", group.delay, (delay) => update({ delay: delay! }), { step: "any" }),
        numberField("Intervalo (s)", group.interval, (interval) => update({ interval: interval! }), { step: "any" }),
      ),
      properties,
    );
    return card;
  }

  private addWave(): void {
    const doc = this.getDoc();
    const lane = availableLanes(doc)[0];
    const wave = Math.max(0, ...doc.waves.map((item) => item.wave)) + 1;
    this.selected = doc.waves.length;
    this.onChange({
      ...doc, waves: [...doc.waves, {
        wave, prepTime: EDITOR_DEFAULT_WAVE_PREP, isBoss: false,
        groups: lane ? [defaultWaveGroup(lane)] : [],
      }],
    });
    this.render();
  }

  private removeWave(): void {
    const doc = this.getDoc();
    const wave = this.wave;
    if (!wave || !window.confirm(`Excluir a onda ${wave.wave} e seus grupos?`)) return;
    const waves = doc.waves.filter((_, index) => index !== this.selected);
    const numberMap = new Map(waves.map((item, index) => [item.wave, index + 1]));
    const tutorialObjectives = doc.tutorialObjectives?.flatMap((objective) => {
      const next = numberMap.get(objective.wave);
      return next === undefined ? [] : [{ ...objective, wave: next }];
    });
    this.selected = Math.min(this.selected, Math.max(0, waves.length - 1));
    this.onChange({
      ...doc, waves: waves.map((item, index) => ({ ...item, wave: index + 1 })), tutorialObjectives,
    });
    this.render();
  }

  private updateWave(patch: Partial<WaveDefinition>): void {
    const doc = this.getDoc();
    this.onChange({
      ...doc, waves: doc.waves.map((wave, index) => index === this.selected ? { ...wave, ...patch } : wave),
    });
    this.updateMetrics();
  }

  private updateGroup(index: number, patch: Partial<WaveGroupDefinition>): void {
    const wave = this.wave;
    if (!wave) return;
    this.updateWave({
      groups: wave.groups.map((group, i) => i === index ? { ...group, ...patch } : group),
    });
  }

  private updateMetrics(): void {
    const wave = this.wave;
    if (!this.metrics || !wave) return;
    const count = totalEnemies(wave);
    const budget = wave.shellBudget ?? count * KILL_SHELL_REWARD;
    const income = `${format.format(budget)} ${budget === 1 ? "concha" : "conchas"}`;
    const lastSpawn = Math.max(0, ...wave.groups.map((group) => group.delay + (group.count - 1) * group.interval));
    this.metrics.textContent = count ?
      `${enemyTotalLabel(count)} · ${income} por limpar a onda · último surgimento em ${format.format(lastSpawn)} s` : "";
  }
}
