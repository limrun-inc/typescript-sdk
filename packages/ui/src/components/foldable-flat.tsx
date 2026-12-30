import React, { useEffect, useRef, useState } from 'react';
import {
  DUO_BUTTONS,
  DuoButtonSender,
  DuoTouchController,
  FOLDABLE_DIMENSIONS,
  foldableShownDisplays,
  foldableOutline,
  type DuoButton,
  type DuoOrientation,
} from '../core/duo';
import type { DuoFrameProps } from './duo-frame';
import { DuoControls, useDuoHinge } from './duo-controls';

const { width, height, innerWidth, innerHeight, coverWidth, coverHeight, corner, hingeCorner } =
  FOLDABLE_DIMENSIONS;

/** An SVG path of `foldableOutline`, scaled and moved so its top left sits at (x, y). */
function outlinePath(w: number, h: number, left: number, right: number, x = 0, y = 0, scale = 1) {
  const points = foldableOutline(w, h, left, right).map(
    ([px, py]) => (x + (px + w / 2) * scale).toFixed(2) + ' ' + (y + (h / 2 - py) * scale).toFixed(2),
  );
  return 'M' + points.join('L') + 'Z';
}

// Clockwise quarter turns of the body on screen for each device orientation.
const BODY_TURNS: Record<DuoOrientation, number> = {
  portrait: 0,
  pud: 2,
  'landscape-left': 3,
  'landscape-right': 1,
};

// Keys on the outer edge of the leaf that stays in the hand: centre distance from the top, length.
const BUTTONS: { button: DuoButton; y: number; length: number }[] = [
  { button: 'side', y: 52, length: 14 },
  { button: 'volumeUp', y: 72.5, length: 9.6 },
  { button: 'volumeDown', y: 82.5, length: 9.6 },
];

/**
 * The front of the Android foldable, open or closed. Android streams the shown screen already
 * rotated, so the body turns with the device and the video turns back to stay upright.
 */
export function FoldableFlat(props: DuoFrameProps & { showFrame?: boolean }) {
  const showFrame = props.showFrame !== false;
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [error, setError] = useState<string>();
  const [pressed, setPressed] = useState<DuoButton>();
  const pointer = useRef<number | undefined>(undefined);
  const touch = useRef<DuoTouchController | null>(null);
  if (!touch.current) touch.current = new DuoTouchController((...args) => latest.current.touch(...args));
  const hardware = useRef<DuoButtonSender | null>(null);

  // One panel fits the flat view; while both are on, the hinge angle picks it.
  const shown = foldableShownDisplays(props.state);
  const inner = shown.length === 1 ? shown[0] === 'inner' : props.state.angleDegrees >= 90;
  const turns = BODY_TURNS[props.state.orientation] ?? 0;
  const screenWidth = inner ? innerWidth : coverWidth;
  const screenHeight = inner ? innerHeight : coverHeight;
  const screenCorner = inner ? FOLDABLE_DIMENSIONS.innerScreenCorner : FOLDABLE_DIMENSIONS.coverCorner;
  const bodyWidth =
    showFrame ?
      inner ? width
      : width / 2
    : screenWidth;
  const bodyHeight = showFrame ? height : screenHeight;
  const margin = showFrame ? 120 : 0;
  const scale = Math.max(
    0,
    Math.min(
      (size.width - margin) / (turns % 2 ? bodyHeight : bodyWidth),
      (size.height - margin) / (turns % 2 ? bodyWidth : bodyHeight),
    ),
  );

  const screenPath = outlinePath(screenWidth, screenHeight, screenCorner, screenCorner, 0, 0, scale);
  const screenStyle: React.CSSProperties = {
    width: (turns % 2 ? screenHeight : screenWidth) * scale,
    height: (turns % 2 ? screenWidth : screenHeight) * scale,
    transform: 'translate(-50%, -50%) rotate(' + -turns * 90 + 'deg)',
  };

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    if (stage.current) observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  // Both screens share the one stream, so the flat view plays it in its own element.
  const source = props.inner ?? props.outer;
  // A new element shows nothing until the next frame, and a still Android screen sends none.
  // The source's last frame stands in until this element decodes one of its own.
  const still = useRef<HTMLCanvasElement>(null);
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    const target = video.current;
    if (!target || !source) return;
    const sync = () => {
      if (target.srcObject !== source.srcObject) {
        target.srcObject = source.srcObject;
        const canvas = still.current;
        if (canvas && source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          canvas.width = source.videoWidth;
          canvas.height = source.videoHeight;
          canvas.getContext('2d')?.drawImage(source, 0, 0);
          setHolding(true);
        }
      }
      void target.play().catch(() => undefined);
      source.pause();
    };
    const release = () => setHolding(false);
    sync();
    source.addEventListener('loadedmetadata', sync);
    target.addEventListener('loadeddata', release);
    return () => {
      source.removeEventListener('loadedmetadata', sync);
      target.removeEventListener('loadeddata', release);
      target.pause();
      target.srcObject = null;
      void source.play().catch(() => undefined);
    };
  }, [source]);

  const { angle, changeAngle, interacting } = useDuoHinge(props.state.angleDegrees, props.setAngle, setError);

  const releaseTouch = () => {
    touch.current?.release();
    pointer.current = undefined;
  };
  const releaseButton = () => {
    hardware.current?.release();
    setPressed(undefined);
  };
  useEffect(() => {
    hardware.current = new DuoButtonSender(
      (button, down) => latest.current.button(button, down),
      (reason) => setError(String(reason)),
    );
    const release = () => {
      releaseTouch();
      releaseButton();
    };
    window.addEventListener('blur', release);
    return () => {
      release();
      window.removeEventListener('blur', release);
    };
  }, []);
  // Touches arrive in viewer space; the controller turns them back onto the native panel.
  useEffect(() => {
    touch.current?.setDisplay({ screenId: 0, orientation: 1 }, turns);
    if (!touch.current?.active) pointer.current = undefined;
  }, [turns]);
  // Both panels are screen 0, so the controller cannot see a panel switch; end the touch here.
  useEffect(() => releaseTouch(), [inner]);

  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };
  return (
    <div className={showFrame ? 'rc-duo rc-foldable' : 'rc-duo rc-foldable rc-duo-frameless'}>
      <div ref={stage} className="rc-duo-flat-stage">
        <div
          className="rc-duo-flat-device"
          data-display={inner ? 'inner' : 'outer'}
          style={{
            width: bodyWidth * scale,
            height: bodyHeight * scale,
            transform: 'translate(-50%, -50%) rotate(' + turns * 90 + 'deg)',
          }}
        >
          {showFrame && (
            <svg
              className="rc-duo-flat-frame"
              viewBox={'0 0 ' + bodyWidth + ' ' + bodyHeight}
              aria-hidden="true"
            >
              {/* The leaves' small hinge corners leave a notch in the rim where the hinge cap shows. */}
              {inner && (
                <rect
                  x={width / 2 - hingeCorner}
                  y="0.3"
                  width={hingeCorner * 2}
                  height={height - 0.6}
                  fill="#1b1d20"
                />
              )}
              {(inner ?
                [
                  { x: 0, left: corner, right: hingeCorner },
                  { x: width / 2, left: hingeCorner, right: corner },
                ]
              : [{ x: 0, left: hingeCorner, right: corner }]
              ).map((leaf) => (
                <g key={leaf.x}>
                  <path d={outlinePath(width / 2, height, leaf.left, leaf.right, leaf.x)} fill="#2b2e32" />
                  {/* The black glass runs right up to the hinge line, so the open bezel has no seam. */}
                  <path
                    d={outlinePath(
                      width / 2 - (inner ? 0.7 : 1.4),
                      height - 1.4,
                      leaf.left - 0.7,
                      leaf.right - 0.7,
                      leaf.x + (inner && leaf.x > 0 ? 0 : 0.7),
                      0.7,
                    )}
                    fill="#040506"
                  />
                </g>
              ))}
            </svg>
          )}
          <div
            className="rc-duo-flat-screen"
            role="application"
            aria-label="Android foldable 2D emulator"
            tabIndex={0}
            style={{
              width: screenWidth * scale,
              height: screenHeight * scale,
              left: ((bodyWidth - screenWidth) / 2) * scale,
              top: ((bodyHeight - screenHeight) / 2) * scale,
              clipPath: showFrame ? `path('${screenPath}')` : undefined,
            }}
            onKeyDown={props.onKeyDown}
            onKeyUp={props.onKeyUp}
            onPointerDown={(event) => {
              if (props.watchOnly || pointer.current !== undefined || event.button !== 0) return;
              event.currentTarget.focus({ preventScroll: true });
              event.currentTarget.setPointerCapture(event.pointerId);
              const p = point(event);
              pointer.current = event.pointerId;
              touch.current?.touch('begin', p.x, p.y);
            }}
            onPointerMove={(event) => {
              if (pointer.current !== event.pointerId) return;
              const p = point(event);
              touch.current?.touch('move', p.x, p.y);
            }}
            onPointerUp={(event) => {
              if (pointer.current === event.pointerId) releaseTouch();
            }}
            onPointerCancel={releaseTouch}
            onLostPointerCapture={releaseTouch}
          >
            <video ref={video} autoPlay muted playsInline style={screenStyle} />
            <canvas ref={still} style={{ ...screenStyle, display: holding ? undefined : 'none' }} />
            {showFrame && (
              <span
                className="rc-foldable-camera"
                style={{
                  width: 2.6 * scale,
                  height: 2.6 * scale,
                  left: screenWidth * (inner ? 0.75 : 0.5) * scale,
                  top: (inner ? 4.2 : 3.5) * scale,
                }}
              />
            )}
          </div>
          {showFrame &&
            BUTTONS.map((b) => (
              <button
                key={b.button}
                type="button"
                className="rc-duo-physical"
                data-duo-button={b.button}
                data-edge="right"
                data-pressed={pressed === b.button}
                disabled={props.watchOnly}
                aria-label={DUO_BUTTONS[b.button] + ' physical button'}
                title={DUO_BUTTONS[b.button]}
                style={{
                  left: bodyWidth * scale,
                  top: b.y * scale,
                  width: 28,
                  height: Math.max(28, b.length * scale),
                }}
                onPointerDown={(event) => {
                  if (props.watchOnly || event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  hardware.current?.press(b.button);
                  setPressed(b.button);
                }}
                onPointerUp={releaseButton}
                onPointerCancel={releaseButton}
                onLostPointerCapture={releaseButton}
                onBlur={releaseButton}
              >
                <span style={{ width: Math.max(2, 0.8 * scale), height: Math.max(2, b.length * scale) }} />
              </button>
            ))}
        </div>
      </div>
      {showFrame && (
        <DuoControls
          watchOnly={props.watchOnly}
          angle={angle}
          changeAngle={changeAngle}
          interacting={interacting}
          rotate={() => {
            void props
              .setOrientation(props.state.orientation === 'portrait' ? 'landscape-left' : 'portrait')
              .catch((reason) => setError(String(reason)));
          }}
        >
          <span className="rc-duo-view-label">Front view</span>
        </DuoControls>
      )}
      {error && (
        <div role="alert" className="rc-duo-error">
          {error}
        </div>
      )}
    </div>
  );
}
