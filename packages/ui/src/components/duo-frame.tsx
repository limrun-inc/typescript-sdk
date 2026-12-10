import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createDuoModel } from './duo-model';
import { createFoldableModel } from './foldable-model';
import type { RemoteControlModel } from './remote-control';
import { createDeviceStage, useStageView, type StageLighting } from './device-stage';
import { duoFoldAngle } from './duo-fold-timing';
import { hardwareLayout, hardwareHoverEdge } from './duo-hardware';
import { DuoControls, DuoHardwareIcon } from './duo-controls';
import { useDuoButtonHinge } from './duo-button-hinge';
import {
  panelTouch,
  duoPointerMode,
  DuoButtonSender,
  DUO_BUTTONS,
  foldableShownDisplays,
  type DuoButton,
  type DuoDisplay,
  type DuoState,
  type DuoOrientation,
} from '../core/duo';

export interface DuoFrameProps {
  /** The Android foldable streams one display at a time on one track, already rotated. */
  variant?: 'iphone-duo' | 'android-foldable';
  watchOnly?: boolean;
  /** The prepared Duo appearance to draw over the built-in body. */
  model?: RemoteControlModel;
  outer: HTMLVideoElement | null;
  inner: HTMLVideoElement | null;
  state: DuoState;
  setAngle: (degrees: number) => Promise<void>;
  setOrientation: (orientation: DuoOrientation) => Promise<void>;
  button: (button: DuoButton, down: boolean) => Promise<void>;
  touch: (action: number, screenId: number, x: number, y: number) => void;
  onKeyDown: React.KeyboardEventHandler<HTMLDivElement>;
  onKeyUp: React.KeyboardEventHandler<HTMLDivElement>;
  /** The appearance has loaded, or failed to and left the built-in body, or there is none to load. */
  onReady?: () => void;
}

type View = 'front' | 'book' | 'table' | 'back';

const TURNS: Record<DuoOrientation, number> = {
  portrait: 0,
  'landscape-left': 1,
  pud: 2,
  'landscape-right': 3,
};

const LIGHTING: StageLighting = {
  environment: 0.4,
  hemisphere: 1.1,
  key: { intensity: 2.4, position: [-100, 180, 260] },
  rim: { intensity: 0.8, position: [200, -40, -200] },
};

/** A procedural titanium frame. Each glass panel carries its own native video texture. */
export default function DuoFrame(props: DuoFrameProps) {
  const host = useRef<HTMLDivElement>(null);
  const hardwareNodes = useRef(new Map<DuoButton, HTMLButtonElement>());
  const latest = useRef(props);
  latest.current = props;
  const [error, setError] = useState<string>();
  const { angle, changeAngle, interacting, motion, target, fold, cancelFold } = useDuoButtonHinge(
    props.state.angleDegrees,
    props.setAngle,
    setError,
  );
  const angleRef = useRef(angle);
  angleRef.current = angle;
  const {
    view,
    viewRef,
    chooseView,
    locked: positionLocked,
    lockedRef,
    setLocked: setPositionLocked,
    orbit,
    drag: turn,
  } = useStageView<View>('front');
  const invalidateFrame = useRef<() => void>(() => undefined);

  useEffect(() => {
    invalidateFrame.current();
  }, [angle, target, view, positionLocked, props.state.orientation]);

  useEffect(() => {
    const container = host.current;
    const outer = props.outer;
    const inner = props.inner;
    if (!container || !outer || !inner) return;
    const camera = new THREE.OrthographicCamera(-150, 150, 150, -150, 1, 2000);
    let aspect = 1;
    camera.position.set(0, 0, 340);
    const stage = createDeviceStage({
      container,
      videos: [outer, inner],
      maxPixelRatio: 1.5,
      lighting: LIGHTING,
      resize: (width, height) => {
        aspect = width / height;
        camera.updateProjectionMatrix();
      },
      frame: (time, dt) => animate(time, dt),
    });
    if (!stage) {
      setError('3D rendering is unavailable in this browser. Enable WebGL to use the folding frame.');
      latest.current.onReady?.();
      return;
    }
    const { renderer, scene, invalidate } = stage;
    const root = new THREE.Group();
    const outerTexture = new THREE.VideoTexture(outer);
    const innerTexture = new THREE.VideoTexture(inner);
    for (const texture of [outerTexture, innerTexture]) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      // A VideoTexture uploads on the next new frame, and a still Android screen sends none.
      if (texture.image.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) texture.needsUpdate = true;
    }

    let disposed = false;
    const foldable =
      props.variant === 'android-foldable' ?
        createFoldableModel(outerTexture, innerTexture, stage.environment)
      : undefined;
    const model = foldable ?? createDuoModel(outerTexture, innerTexture, stage.environment);
    if (foldable) for (const texture of [outerTexture, innerTexture]) texture.center.set(0.5, 0.5);
    const { device } = model;
    // A load that outlives this effect, for a frame since rebuilt or gone, reports nothing.
    if (props.model)
      void model
        .loadAppearance(props.model)
        .then(() => invalidate())
        .catch((reason) => {
          if (!disposed) setError(String(reason));
        })
        .finally(() => {
          if (!disposed) latest.current.onReady?.();
        });
    else latest.current.onReady?.();
    const buttons = new DuoButtonSender(
      (button, down) => latest.current.button(button, down),
      (reason) => setError(String(reason)),
    );
    root.add(device);
    scene.add(root);

    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let drag:
      | {
          pointer: number;
          button?: DuoButton;
          screenId?: number;
          display?: DuoDisplay['id'];
          /** The touch ended because its panel went dark; the pointer does nothing until release. */
          lifted?: boolean;
          x: number;
          y: number;
          clientX: number;
          clientY: number;
        }
      | undefined;
    let renderedAngle = angleRef.current;
    let foldFrom = renderedAngle;
    let foldTarget = renderedAngle;
    let foldStartedAt = 0;
    let foldDragging = false;
    let renderedYaw = 0;
    invalidateFrame.current = invalidate;
    let layout: ReturnType<typeof hardwareLayout> | undefined;
    let hoveredEdge: ReturnType<typeof hardwareHoverEdge>;
    const iconButton = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLButtonElement>('[data-duo-button]') : null;
    const showEdge = (edge: typeof hoveredEdge) => {
      hoveredEdge = edge;
      for (const guide of layout?.guides ?? []) {
        const element = hardwareNodes.current.get(guide.button);
        if (element) element.dataset.visible = String(guide.edge === edge);
      }
    };
    const pick = (event: PointerEvent) => {
      if (latest.current.watchOnly) return undefined;
      const icon = iconButton(event.target);
      if (icon) return { button: icon.dataset.duoButton as DuoButton };
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      );
      ray.setFromCamera(pointer, camera);
      const intersection = model.pick(ray);
      const button = intersection?.object.userData['button'] as DuoButton | undefined;
      if (button) return { button };
      if (!intersection?.object.userData['display']) return undefined;
      if (!intersection.uv) return undefined;
      const display = latest.current.state.displays.find(
        (d) => d.id === intersection.object.userData['display'],
      );
      if (!display) return undefined;
      // The foldable streams only the shown panel, so the dark one is part of the body.
      if (foldable && !foldableShownDisplays(latest.current.state).includes(display.id)) return undefined;
      return {
        screenId: display.screenId,
        display: display.id,
        ...panelTouch(intersection.uv.x, intersection.uv.y),
      };
    };
    const down = (event: PointerEvent) => {
      invalidate();
      if (drag || event.button !== 0) return;
      if (!iconButton(event.target)) container.focus({ preventScroll: true });
      const picked = pick(event);
      const hardware = picked && 'button' in picked ? picked.button : undefined;
      const mode = duoPointerMode(lockedRef.current, !!picked && !hardware, event.altKey);
      if (mode === 'ignore' && !hardware) return;
      const hit = mode === 'touch' && picked && 'screenId' in picked ? picked : undefined;
      drag = {
        pointer: event.pointerId,
        button: hardware,
        ...hit,
        x: hit?.x ?? 0,
        y: hit?.y ?? 0,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      container.setPointerCapture(event.pointerId);
      if (hardware) {
        setError(undefined);
        buttons.press(hardware);
        model.highlightButton(hardware, true);
      } else if (hit) latest.current.touch(0, hit.screenId, hit.x, hit.y);
    };
    const move = (event: PointerEvent) => {
      invalidate();
      if (!drag) {
        const hit = pick(event);
        const button = hit && 'button' in hit ? hit.button : undefined;
        const rect = container.getBoundingClientRect();
        showEdge(
          button ?
            layout?.guides.find((guide) => guide.button === button)?.edge
          : layout && hardwareHoverEdge(event.clientX - rect.left, event.clientY - rect.top, layout.rect),
        );
        renderer.domElement.style.cursor = button ? 'pointer' : '';
        renderer.domElement.title = button ? DUO_BUTTONS[button] : '';
        model.highlightButton(button);
        return;
      }
      if (drag.pointer !== event.pointerId || drag.button || drag.lifted) return;
      // An Android foldable streams both panels as display 0, so test for a screen, not a truthy id.
      if (drag.screenId !== undefined) {
        const hit = pick(event);
        // Panels sharing screen 0 differ by display, so a move onto the other one is not this touch.
        if (hit && 'screenId' in hit && hit.screenId === drag.screenId && hit.display === drag.display) {
          drag.x = hit.x;
          drag.y = hit.y;
          latest.current.touch(2, hit.screenId, hit.x, hit.y);
        }
      } else if (!lockedRef.current) {
        turn(event.clientX - drag.clientX, event.clientY - drag.clientY, 1.4);
      }
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
    };
    const up = (event?: PointerEvent) => {
      invalidate();
      if (!drag || (event && drag.pointer !== event.pointerId)) return;
      if (drag.button) {
        buttons.release();
        model.highlightButton();
      } else if (drag.screenId !== undefined) latest.current.touch(1, drag.screenId, drag.x, drag.y);
      drag = undefined;
      if (event) move(event);
    };
    const leave = () => {
      invalidate();
      if (!drag) {
        model.highlightButton();
        showEdge(undefined);
      }
    };
    const keyDown = (event: KeyboardEvent) => {
      invalidate();
      const icon = iconButton(event.target);
      if (!icon || latest.current.watchOnly) return;
      event.stopPropagation();
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      event.preventDefault();
      if (event.repeat) return;
      const button = icon.dataset.duoButton as DuoButton;
      buttons.press(button);
      model.highlightButton(button, true);
      icon.dataset.pressed = 'true';
    };
    const keyUp = (event: KeyboardEvent) => {
      invalidate();
      const icon = iconButton(event.target);
      if (!icon || latest.current.watchOnly) return;
      event.stopPropagation();
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      event.preventDefault();
      buttons.release();
      model.highlightButton(icon.dataset.duoButton as DuoButton);
      icon.dataset.pressed = 'false';
    };
    const focus = (event: FocusEvent) => {
      const icon = iconButton(event.target);
      if (icon) showEdge(layout?.guides.find((guide) => guide.button === icon.dataset.duoButton)?.edge);
    };
    const blur = () => {
      invalidate();
      up();
      buttons.release();
      model.highlightButton();
      showEdge(undefined);
      hardwareNodes.current.forEach((element) => {
        element.dataset.pressed = 'false';
      });
    };
    const focusOut = (event: FocusEvent) => {
      if (!container.contains(event.relatedTarget as Node | null)) blur();
      else if (iconButton(event.target)) {
        buttons.release();
        model.highlightButton();
      }
    };
    container.addEventListener('pointerleave', leave);
    container.addEventListener('pointerdown', down);
    container.addEventListener('pointermove', move);
    container.addEventListener('pointerup', up);
    container.addEventListener('pointercancel', up);
    container.addEventListener('lostpointercapture', up);
    container.addEventListener('keydown', keyDown);
    container.addEventListener('keyup', keyUp);
    container.addEventListener('focusin', focus);
    container.addEventListener('focusout', focusOut);
    window.addEventListener('blur', blur);
    const bounds = new THREE.Box3();
    const center = new THREE.Vector3();
    const extent = new THREE.Vector3();
    const animate = (time: number, dt: number) => {
      if (foldTarget !== angleRef.current) {
        foldFrom = renderedAngle;
        foldTarget = angleRef.current;
        foldStartedAt = time;
        foldDragging = interacting.current;
      }
      const buttonFold = motion.current;
      renderedAngle =
        buttonFold ? duoFoldAngle(buttonFold.from, buttonFold.target, (time - buttonFold.startedAt) / 1000)
        : foldDragging ? THREE.MathUtils.damp(renderedAngle, foldTarget, 18, dt)
        : duoFoldAngle(foldFrom, foldTarget, (time - foldStartedAt) / 1000);
      if (Math.abs(renderedAngle - angleRef.current) < 0.001) renderedAngle = angleRef.current;
      model.setAngle(renderedAngle);
      if (foldable) {
        const { orientation } = latest.current.state;
        const shown = foldableShownDisplays(latest.current.state);
        foldable.setActiveDisplays(shown.includes('outer'), shown.includes('inner'));
        // Both panels are screen 0, so a panel going dark under a held touch must lift it here.
        if (drag?.display && !shown.includes(drag.display)) {
          latest.current.touch(1, drag.screenId ?? 0, drag.x, drag.y);
          drag = { ...drag, screenId: undefined, display: undefined, lifted: true };
        }
        // Android rotates the stream itself; turn it back onto the native panel.
        const rotation = (-(TURNS[orientation] ?? 0) * Math.PI) / 2;
        outerTexture.rotation = rotation;
        innerTexture.rotation = rotation;
      }
      // Closed view presents the cover; intermediate poses retain depth and true occlusion.
      const closed = 1 - THREE.MathUtils.smoothstep(renderedAngle, 15, 110);
      const baseYaw = (closed * Math.PI) / 2 + (viewRef.current === 'back' ? Math.PI : 0);
      renderedYaw = THREE.MathUtils.damp(renderedYaw, baseYaw, 12, dt);
      if (Math.abs(renderedYaw - baseYaw) < 0.001) renderedYaw = baseYaw;
      // Camera orbit stays independent of the native device orientation.
      root.rotation.set(
        orbit.pitch +
          (viewRef.current === 'table' ? -0.35
          : viewRef.current === 'book' ? 0.2
          : 0),
        orbit.yaw + (viewRef.current === 'book' ? -0.2 : 0),
        0,
      );
      // Apply screen rotation after turning the device over so the cover remains upright.
      device.rotation.set(
        0,
        renderedYaw,
        { portrait: 0, pud: Math.PI, 'landscape-left': Math.PI / 2, 'landscape-right': -Math.PI / 2 }[
          latest.current.state.orientation
        ] ?? 0,
        'ZYX',
      );
      root.position.set(0, 0, 0);
      root.updateMatrixWorld(true);
      model.getBounds(bounds).getCenter(center);
      bounds.getSize(extent);
      root.position.copy(center).negate();
      // Parallel projection keeps the far leaf's buttons visible when the device is closed.
      const width = container.clientWidth;
      const height = container.clientHeight;
      const usableWidth = Math.max(0.4, 1 - 108 / width);
      const usableHeight = Math.min(0.8, Math.max(0.35, 1 - 108 / height));
      const halfHeight = Math.max(extent.y / (2 * usableHeight), extent.x / (2 * aspect * usableWidth));
      camera.top = THREE.MathUtils.damp(camera.top, halfHeight, 14, dt);
      if (Math.abs(camera.top - halfHeight) < 0.001) camera.top = halfHeight;
      camera.bottom = -camera.top;
      camera.left = -camera.top * aspect;
      camera.right = camera.top * aspect;
      camera.updateProjectionMatrix();

      const buttonsMoving = model.animateButtons(dt);
      renderer.render(scene, camera);
      model.getBounds(bounds);
      layout = hardwareLayout(model.buttonAnchors(), bounds, camera, width, height);
      for (const guide of layout.guides) {
        const element = hardwareNodes.current.get(guide.button);
        if (!element) continue;
        element.style.left = `${guide.x}px`;
        element.style.top = `${guide.y}px`;
        element.style.setProperty('--duo-hardware-icon-size', `${layout.iconSize}px`);
        element.dataset.visible = String(guide.edge === hoveredEdge);
      }
      return (
        !!motion.current ||
        renderedAngle !== angleRef.current ||
        renderedYaw !== baseYaw ||
        camera.top !== halfHeight ||
        buttonsMoving
      );
    };
    stage.start();
    return () => {
      disposed = true;
      invalidateFrame.current = () => undefined;
      up();
      buttons.release();
      window.removeEventListener('blur', blur);
      container.removeEventListener('pointerleave', leave);
      container.removeEventListener('pointerdown', down);
      container.removeEventListener('pointermove', move);
      container.removeEventListener('pointerup', up);
      container.removeEventListener('pointercancel', up);
      container.removeEventListener('lostpointercapture', up);
      container.removeEventListener('keydown', keyDown);
      container.removeEventListener('keyup', keyUp);
      container.removeEventListener('focusin', focus);
      container.removeEventListener('focusout', focusOut);
      model.dispose();
      outerTexture.dispose();
      innerTexture.dispose();
      stage.dispose();
    };
  }, [props.outer, props.inner, props.model, props.variant]);

  return (
    <div className="rc-duo">
      <div
        ref={host}
        className="rc-duo-stage"
        data-position-locked={positionLocked}
        tabIndex={0}
        role="application"
        aria-label={
          props.variant === 'android-foldable' ?
            'Android foldable emulator. Touch the screen to control Android. Drag the frame or background to rotate when position is unlocked.'
          : 'iPhone Duo simulator. Touch the screen to control iOS. Drag the frame or background to rotate when position is unlocked.'
        }
        onKeyDown={props.onKeyDown}
        onKeyUp={props.onKeyUp}
      >
        {(Object.keys(DUO_BUTTONS) as DuoButton[]).map((button) => (
          <button
            key={button}
            disabled={props.watchOnly}
            ref={(element) => {
              if (element) hardwareNodes.current.set(button, element);
              else hardwareNodes.current.delete(button);
            }}
            type="button"
            className="rc-duo-hardware"
            data-duo-button={button}
            data-visible="false"
            aria-label={DUO_BUTTONS[button]}
            title={DUO_BUTTONS[button]}
          >
            <DuoHardwareIcon button={button} />
          </button>
        ))}
      </div>
      <DuoControls
        watchOnly={props.watchOnly}
        angle={angle}
        onFold={fold}
        foldTarget={target}
        onHingeDrag={cancelFold}
        changeAngle={changeAngle}
        interacting={interacting}
        rotate={() => {
          void props
            .setOrientation(props.state.orientation === 'portrait' ? 'landscape-left' : 'portrait')
            .catch((reason) => setError(String(reason)));
        }}
      >
        {(['front', 'book', 'table', 'back'] as const).map((value) => (
          <button
            key={value}
            disabled={props.watchOnly && (value === 'book' || value === 'table')}
            aria-pressed={view === value}
            onClick={() => {
              chooseView(value);
              invalidateFrame.current();
              if (value === 'book') {
                void props
                  .setOrientation('portrait')
                  .then(() => changeAngle(110))
                  .catch((reason) => setError(String(reason)));
              }
              if (value === 'table') {
                void props
                  .setOrientation('landscape-left')
                  .then(() => changeAngle(110))
                  .catch((reason) => setError(String(reason)));
              }
            }}
          >
            {value === 'table' ? 'Laptop view' : value[0]!.toUpperCase() + value.slice(1)}
          </button>
        ))}
        <button
          className="rc-duo-lock"
          aria-label="Lock position"
          aria-pressed={positionLocked}
          title={
            positionLocked ?
              'Position is locked. Screen touches still control the device.'
            : 'Drag the frame or background to rotate. Alt-drag rotates from the screen.'
          }
          onClick={() => setPositionLocked(!positionLocked)}
        >
          <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <rect x="4" y="9" width="12" height="9" rx="2" stroke="currentColor" strokeWidth="1.6" />
            <path
              d={positionLocked ? 'M6 9V6a4 4 0 0 1 8 0v3' : 'M6 9V6a4 4 0 0 1 8 0'}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          {positionLocked ? 'Position locked' : 'Lock position'}
        </button>
      </DuoControls>
      {error && (
        <div role="alert" className="rc-duo-error">
          {error}
        </div>
      )}
    </div>
  );
}
