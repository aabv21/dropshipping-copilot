/** More boxes than this would be too thin to count. */
const MAX_BOXES = 10;

/** A budget as a row of boxes, in proportion: what is gone, what the running tests may still spend, one for each test that still fits, and what isn't enough for another. The words are beside it. */
export function TestBoxes({ spent = 0, held = 0, tests, loss, spare }: { spent?: number; held?: number; tests: number; loss: number; spare: number }) {
  if (tests > MAX_BOXES) return null;
  const wide = (minor: number) => ({ flex: `${String(minor)} 0 0` });
  return (
    <div className="track tests" aria-hidden="true">
      {spent > 0 && <span className="spent" style={wide(spent)} />}
      {held > 0 && <span className="kept-aside" style={wide(held)} />}
      {Array.from({ length: tests }, (_box, index) => <span key={index} style={wide(loss)}>{index + 1}</span>)}
      {spare > 0 && <span className="spare" style={wide(spare)} />}
    </div>
  );
}
