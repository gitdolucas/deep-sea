import { MathUtils, type OrthographicCamera, type Vector3 } from "three";
import { TUTORIAL_ARMOR_LESSON } from "./constants.js";
import "./tutorial-armor-lesson.css";

type LessonPhase = "approach" | "paused" | "return";

export class TutorialArmorLesson {
  private readonly dialog = document.createElement("dialog");
  private shown = false;
  private shot?: {
    startPosition: Vector3;
    enemyPosition: Vector3;
    cameraOffset: Vector3;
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
    onContinue: () => void,
  ) {
    this.dialog.className = "tutorial-armor-lesson";
    this.dialog.setAttribute("aria-labelledby", "tutorialArmorTitle");
    this.dialog.setAttribute("aria-describedby", "tutorialArmorDescription");
    this.dialog.addEventListener("cancel", (event) => event.preventDefault());

    const title = document.createElement("h2");
    title.id = "tutorialArmorTitle";
    title.textContent = "Armor broken";
    const description = document.createElement("p");
    description.id = "tutorialArmorDescription";
    description.textContent = "Armored enemies become enraged when their armor breaks. This one now moves faster.";
    const button = document.createElement("button");
    button.type = "button";
    button.autofocus = true;
    button.textContent = "Continue";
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

  start(enemyPosition: Vector3, cameraOffset: Vector3, enemyHeight: number): void {
    this.shown = true;
    this.shot = {
      startPosition: this.camera.position.clone(),
      enemyPosition,
      cameraOffset,
      focusPosition: enemyPosition.clone().add(cameraOffset),
      startZoom: this.camera.zoom,
      frameSize: Math.max(TUTORIAL_ARMOR_LESSON.minFrameSize, enemyHeight * TUTORIAL_ARMOR_LESSON.framePadding),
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
      shot.focusPosition.copy(shot.enemyPosition).add(shot.cameraOffset);
      if (!this.reduceMotion) blend = MathUtils.smoothstep(shot.elapsed, 0, duration);
      if (shot.elapsed === duration) {
        shot.phase = "paused";
        this.dialog.showModal();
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
    const focusZoom = Math.max(shot.startZoom, Math.min(
      this.camera.right - this.camera.left,
      this.camera.top - this.camera.bottom,
    ) / shot.frameSize);
    this.camera.position.lerpVectors(shot.startPosition, shot.focusPosition, blend);
    this.camera.zoom = MathUtils.lerp(shot.startZoom, focusZoom, blend);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    return true;
  }

  dispose(): void {
    if (this.shot) {
      this.camera.position.copy(this.shot.startPosition);
      this.camera.zoom = this.shot.startZoom;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld(true);
    }
    this.shot = undefined;
    this.dialog.close();
    this.dialog.remove();
  }
}
