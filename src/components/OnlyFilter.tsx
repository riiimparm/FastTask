import { useEffect, useRef, useState } from "react";
import { ListFilter, nextListFilter } from "../utils/listFilter";

interface Props {
  value: ListFilter;
  onChange: (next: ListFilter) => void;
}

export function OnlyFilter({ value, onChange }: Props) {
  const [shown, setShown] = useState(value);
  const [leaving, setLeaving] = useState<ListFilter | null>(null);
  const [hot, setHot] = useState(false);
  const shownRef = useRef(value);
  const hotTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (value === shownRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      shownRef.current = value;
      setLeaving(null);
      setShown(value);
      return;
    }
    setLeaving(shownRef.current);
    shownRef.current = value;
    setShown(value);
    const id = setTimeout(() => setLeaving(null), 320);
    return () => clearTimeout(id);
  }, [value]);

  function cycle() {
    setHot(true);
    if (hotTimer.current) clearTimeout(hotTimer.current);
    hotTimer.current = setTimeout(() => setHot(false), 320);
    onChange(nextListFilter(value));
  }

  return (
    <div className="only-filter">
      <span className="only-filter-label">only</span>
      <button
        type="button"
        className={`only-dial ${value !== "none" ? "is-on" : ""} ${hot ? "is-hot" : ""}`}
        onClick={cycle}
        aria-label={`only ${value}`}
      >
        <span className="only-dial-hinge" aria-hidden="true" />
        <span className="only-dial-window">
          {leaving && (
            <span className="only-dial-face is-leaving" aria-hidden="true">
              {leaving}
            </span>
          )}
          <span className={`only-dial-face ${leaving ? "is-arriving" : ""}`}>{shown}</span>
        </span>
      </button>
    </div>
  );
}
