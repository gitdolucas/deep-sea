import { tr } from "../i18n/runtime.js";
import { MathUtils, type OrthographicCamera, type Vector3 } from "three";
import { TUTORIAL_ARMOR_LESSON } from "./constants.js";
import "./tutorial-combat-lesson.css";

type LessonPhase = "approach" | "paused" | "return";

const LESSON_COPY = {
  armor: {
    title: tr("Armor broken", "Armadura quebrada"),
    description: tr("Armored enemies become enraged when their armor breaks. This one now moves faster.", "Inimigos blindados ficam enfurecidos quando a armadura quebra. Este agora se move mais rápido."),
  },
  stun: {
    title: tr("Vibration stun", "Atordoamento por vibração"),
    description: tr("Vibration Zone pulses briefly stun enemies, giving your defenses more time to attack.", "Os pulsos da Zona de Vibração atordoam inimigos por um instante, dando mais tempo para suas defesas atacarem."),
  },
  spell: { title: tr("Spell unlocked", "Feitiço desbloqueado"), description: "" },
  range: {
    title: tr("Blind spot", "Ponto cego"),
    description: tr("This enemy is within the laser’s radius. The pillar blocks the beam. Amber marks blind spots in the range preview.", "Este inimigo está no alcance do laser. O pilar bloqueia o raio. A cor âmbar marca pontos cegos na prévia de alcance."),
  },
} as const;

export class TutorialCombatLesson {
  private readonly dialog = document.createElement("dialog");
  private shown = false;
  private shot?: {
    startPosition: Vector3;
    subjectPosition: Vector3;
    cameraOffset?: Vector3;
    focusPosition: Vector3;
    startZoom: number;
    frameSize: number;
    elapsed: number;
    phase: LessonPhase;
  };

  constructor(
    private readonly camera: OrthographicCamera,
    private readonly mount: HTMLElement,
    private readonly reduceMotion: boolean,
    private readonly kind: keyof typeof LESSON_COPY,
    onContinue: () => void,
    descriptionOverride?: string,
  ) {
    const copy = LESSON_COPY[kind];
    const id = `tutorial-${kind}-lesson`;
    this.dialog.className = `tutorial-combat-lesson ${id}`;
    this.dialog.setAttribute("aria-labelledby", `${id}-title`);
    this.dialog.setAttribute("aria-describedby", `${id}-description`);
    this.dialog.addEventListener("cancel", (event) => event.preventDefault());

    const title = document.createElement("h2");
    title.id = `${id}-title`;
    title.textContent = copy.title;
    const description = document.createElement("p");
    description.id = `${id}-description`;
    description.textContent = descriptionOverride ?? copy.description;
    const button = document.createElement("button");
    button.type = "button";
    button.autofocus = true;
    button.textContent = tr("Continue", "Continuar");
    button.addEventListener("click", () => {
      if (this.shot?.phase !== "paused") return;
      this.shot.phase = "return";
      this.shot.elapsed = 0;
      this.dialog.setAttribute("data-returning", "");
      button.disabled = true;
      onContinue();
    });
    this.dialog.append(title, description, button);
  }

  get ready(): boolean {
    return !this.shown;
  }

  get active(): boolean {
    return this.shot !== undefined;
  }

  get phase(): LessonPhase | undefined {
    return this.shot?.phase;
  }

  start(subjectPosition: Vector3, frameSize: number, cameraOffset?: Vector3): void {
    this.shown = true;
    this.shot = {
      startPosition: this.camera.position.clone(),
      subjectPosition,
      cameraOffset,
      focusPosition: subjectPosition.clone(),
      startZoom: this.camera.zoom,
      frameSize,
      elapsed: 0,
      phase: "approach",
    };
    this.mount.append(this.dialog);
  }

  /** Own the camera through the frame that restores the original pose. */
  stepCamera(dt: number): boolean {
    const shot = this.shot;
    if (!shot) return false;
    let blend = 1;
    if (shot.phase === "approach") {
      const duration = TUTORIAL_ARMOR_LESSON.approachSec;
      shot.elapsed = Math.min(shot.elapsed + dt, duration);
      if (shot.cameraOffset) shot.focusPosition.copy(shot.subjectPosition).add(shot.cameraOffset);
      if (!this.reduceMotion) blend = MathUtils.smoothstep(shot.elapsed, 0, duration);
      if (shot.elapsed === duration) {
        shot.phase = "paused";
        this.dialog.showModal();
        this.positionSpellLesson();
      }
    } else if (shot.phase === "return") {
      const duration = TUTORIAL_ARMOR_LESSON.returnSec;
      shot.elapsed += dt;
      if (this.reduceMotion || shot.elapsed >= duration) {
        this.dispose();
        return true;
      }
      blend = 1 - MathUtils.smoothstep(shot.elapsed, 0, duration);
    }
    if (shot.phase === "paused") this.positionSpellLesson();
    const camera = this.camera;
    const width = camera.right - camera.left;
    const height = camera.top - camera.bottom;
    const focusZoom = Math.max(shot.startZoom, Math.min(width, height) / shot.frameSize);
    camera.zoom = MathUtils.lerp(shot.startZoom, focusZoom, blend);
    if (shot.cameraOffset) {
      camera.position.lerpVectors(shot.startPosition, shot.focusPosition, blend);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    } else {
      // Shift the orthographic projection to frame the subject from the same camera pose.
      const focus = shot.focusPosition.copy(shot.subjectPosition).applyMatrix4(camera.matrixWorldInverse);
      const dx = focus.x - (camera.left + camera.right) / 2;
      const dy = focus.y - (camera.top + camera.bottom) / 2;
      camera.setViewOffset(1, 1, blend * dx * camera.zoom / width, -blend * dy * camera.zoom / height, 1, 1);
    }
    return true;
  }

  private positionSpellLesson(): void {
    if (this.kind !== "spell" || !this.dialog.open) return;
    const button = document.getElementById("btnSpells");
    if (!button || !button.getClientRects().length) return;
    const target = button.getBoundingClientRect();
    const card = this.dialog.getBoundingClientRect();
    if (!target.width || !target.height) return;
    const left = Math.max(8, Math.min(window.innerWidth - card.width - 8, target.left + target.width / 2 - card.width / 2));
    const top = Math.max(8, target.top - card.height - 20);
    this.dialog.style.left = `${left}px`;
    this.dialog.style.top = `${top}px`;
    this.dialog.style.setProperty("--spell-lesson-arrow-x", `${Math.max(11, Math.min(card.width - 11, target.left + target.width / 2 - left))}px`);
  }

  dispose(): void {
    if (this.shot) {
      this.camera.zoom = this.shot.startZoom;
      if (this.shot.cameraOffset) {
        this.camera.position.copy(this.shot.startPosition);
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld(true);
      } else {
        this.camera.clearViewOffset();
      }
    }
    this.shot = undefined;
    this.dialog.close();
    this.dialog.remove();
  }
}
