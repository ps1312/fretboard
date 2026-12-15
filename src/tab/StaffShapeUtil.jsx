import { HTMLContainer, Rectangle2d, ShapeUtil, T } from "tldraw";

export const STAFF_TYPE = "music-staff";

const LINES = 6;
const DEFAULTS = { w: 1040, systems: 8, lineGap: 14, systemGap: 66, margin: 56 };

function staffHeight({ systems, lineGap, systemGap, margin }) {
  return margin * 2 + systems * (LINES - 1) * lineGap + (systems - 1) * systemGap;
}

// A locked, non-interactive page of six-line music staves. It is created
// behind every other shape so freehand notation drawn with tldraw sits on top.
export class StaffShapeUtil extends ShapeUtil {
  static type = STAFF_TYPE;
  static props = {
    w: T.number,
    h: T.number,
    systems: T.number,
    lineGap: T.number,
    systemGap: T.number,
    margin: T.number,
  };

  getDefaultProps() {
    return { ...DEFAULTS, h: staffHeight(DEFAULTS) };
  }

  canEdit() {
    return false;
  }

  canResize() {
    return false;
  }

  hideResizeHandles() {
    return true;
  }

  getGeometry(shape) {
    return new Rectangle2d({
      width: shape.props.w,
      height: shape.props.h,
      isFilled: true,
    });
  }

  getIndicatorPath() {
    return undefined;
  }

  component(shape) {
    const { w, h, systems, lineGap, systemGap, margin } = shape.props;
    const lines = [];
    let y = margin;
    for (let sys = 0; sys < systems; sys++) {
      for (let l = 0; l < LINES; l++) {
        const ly = y + l * lineGap;
        lines.push(
          <line
            key={`${sys}-${l}`}
            x1={margin}
            y1={ly}
            x2={w - margin}
            y2={ly}
            stroke="#c9c1b3"
            strokeWidth={1}
          />
        );
      }
      y += (LINES - 1) * lineGap + systemGap;
    }
    return (
      <HTMLContainer style={{ width: w, height: h, pointerEvents: "none" }}>
        <svg width={w} height={h} style={{ display: "block" }} data-staff="true">
          {lines}
        </svg>
      </HTMLContainer>
    );
  }
}
