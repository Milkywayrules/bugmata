import { Button } from "@usetarsee/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@usetarsee/ui/dialog";
import { Pencil, Square, SquareDashed, Undo2 } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { COVER_COLOR, LINE_COLOR, lineWidth, type Mark } from "../../capture/picture.ts";
import type { Shot } from "../../capture/store.ts";

const TOOLS = [
  { kind: "cover", label: "Cover", icon: Square },
  { kind: "frame", label: "Frame", icon: SquareDashed },
  { kind: "line", label: "Draw", icon: Pencil },
] as const;
type Tool = (typeof TOOLS)[number]["kind"];

const NAMES = { cover: "Cover box", frame: "Frame", line: "Line" };

const limit = (value: number, most: number) => Math.min(Math.max(value, 0), most);

/** The marks of a screenshot, drawn over it. */
export function Marks({ marks, width }: { marks: Mark[]; width: number }) {
  const covers = marks.filter((mark) => mark.kind === "cover");
  const others = marks.filter((mark) => mark.kind !== "cover");
  return [...others, ...covers].map((mark, at) => <Shape key={at} mark={mark} width={width} />);
}

function Shape({ mark, width }: { mark: Mark; width: number }) {
  if (mark.kind === "line") {
    return (
      <polyline
        points={mark.points.map((point) => point.join(",")).join(" ")}
        fill="none"
        stroke={LINE_COLOR}
        strokeWidth={lineWidth(width)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  const { kind, ...box } = mark;
  return kind === "cover" ? (
    <rect {...box} fill={COVER_COLOR} />
  ) : (
    <rect {...box} fill="transparent" stroke={LINE_COLOR} strokeWidth={lineWidth(width)} />
  );
}

export function PictureEditor({
  shot,
  url,
  onDone,
  onCancel,
}: {
  shot: Shot;
  url: string;
  onDone: (marks: Mark[]) => void;
  onCancel: () => void;
}) {
  const { width, height } = shot;
  const [marks, setMarks] = useState(shot.marks);
  const [tool, setTool] = useState<Tool>("cover");
  const [drawing, setDrawing] = useState<Mark>();
  const start = useRef<[number, number]>(undefined);
  const picture = useRef<SVGSVGElement>(null);

  function point(event: PointerEvent): [number, number] {
    // The picture can be narrower than its element, so the browser says where it is.
    const place = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      picture.current!.getScreenCTM()!.inverse(),
    );
    return [limit(place.x, width), limit(place.y, height)];
  }

  function down(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    picture.current!.setPointerCapture(event.pointerId);
    start.current = point(event);
    if (tool === "line") setDrawing({ kind: "line", points: [start.current] });
  }
  function move(event: PointerEvent) {
    const from = start.current;
    if (!from) return;
    const [x, y] = point(event);
    if (tool === "line") {
      setDrawing((mark) =>
        mark?.kind === "line" ? { ...mark, points: [...mark.points, [x, y]] } : mark,
      );
      return;
    }
    setDrawing({
      kind: tool,
      x: Math.min(from[0], x),
      y: Math.min(from[1], y),
      width: Math.abs(x - from[0]),
      height: Math.abs(y - from[1]),
    });
  }
  function up() {
    start.current = undefined;
    const mark = drawing;
    setDrawing(undefined);
    if (!mark) return;
    // A press without moving leaves nothing that anyone could see.
    if (mark.kind === "line" ? mark.points.length < 2 : mark.width < 3 || mark.height < 3) return;
    setMarks([...marks, mark]);
  }

  /** The way without a mouse: a box in the middle, then the arrow keys. */
  function addBox() {
    const kind = tool === "line" ? "frame" : tool;
    const box = { width: width * 0.3, height: height * 0.1 };
    const mark = { kind, ...box, x: (width - box.width) / 2, y: (height - box.height) / 2 };
    const at = marks.length;
    setMarks([...marks, mark]);
    requestAnimationFrame(() =>
      picture.current?.querySelector<SVGElement>(`[data-mark="${at}"]`)?.focus(),
    );
  }

  function key(event: KeyboardEvent, at: number) {
    const mark = marks[at]!;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      return setMarks(marks.filter((_, other) => other !== at));
    }
    const by = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key];
    if (!by || mark.kind === "line") return undefined;
    event.preventDefault();
    const unit = width / 100;
    const [dx, dy] = [by[0]! * unit, by[1]! * unit];
    const next = event.shiftKey
      ? {
          ...mark,
          width: Math.max(unit, limit(mark.width + dx, width - mark.x)),
          height: Math.max(unit, limit(mark.height + dy, height - mark.y)),
        }
      : {
          ...mark,
          x: limit(mark.x + dx, width - mark.width),
          y: limit(mark.y + dy, height - mark.height),
        };
    return setMarks(marks.map((other, index) => (index === at ? next : other)));
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Draw on the screenshot</DialogTitle>
          <DialogDescription>
            Cover what should stay private, and mark the bug. A cover becomes part of the picture,
            so nobody can lift it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <fieldset className="flex gap-2">
            <legend className="sr-only">Tool</legend>
            {TOOLS.map(({ kind, label, icon: Icon }) => (
              <Button
                key={kind}
                variant="outline"
                size="sm"
                aria-pressed={tool === kind}
                className="aria-pressed:border-foreground aria-pressed:bg-muted"
                onClick={() => setTool(kind)}
              >
                <Icon aria-hidden /> {label}
              </Button>
            ))}
          </fieldset>
          <Button variant="ghost" size="sm" onClick={addBox}>
            Add a box in the middle
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-disabled={marks.length === 0}
            onClick={() => setMarks(marks.slice(0, -1))}
          >
            <Undo2 aria-hidden /> Undo
          </Button>
        </div>
        <svg
          ref={picture}
          viewBox={`0 0 ${width} ${height}`}
          className="border-border max-h-[65dvh] w-full cursor-crosshair touch-none border"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <image href={url} width={width} height={height} />
          {marks.map((mark, at) => (
            <g
              key={at}
              data-mark={at}
              tabIndex={0}
              // An svg has no fieldset.
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
              role="group"
              aria-label={`${NAMES[mark.kind]} ${at + 1}. ${mark.kind === "line" ? "" : "Move it with the arrow keys, change its size with Shift and the arrow keys. "}Delete removes it.`}
              onKeyDown={(event) => key(event, at)}
            >
              <Shape mark={mark} width={width} />
            </g>
          ))}
          {drawing && <Shape mark={drawing} width={width} />}
        </svg>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onDone(marks)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
