import { useRef, useState } from "react";

const OUTER_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const INNER_HOURS = [0, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const MINUTE_LABELS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

const pad2 = (n) => String(n).padStart(2, "0");

export default function ClockTimePicker({ value, onChange, onClear }) {
  const [mode, setMode] = useState("hours");
  const dialRef = useRef(null);
  const draggingRef = useRef(false);

  const hasValidTime = Boolean(value && /^\d{2}:\d{2}$/.test(value));
  const selectedHour = hasValidTime ? parseInt(value.split(":")[0], 10) : null;
  const selectedMinute = hasValidTime ? parseInt(value.split(":")[1], 10) : null;

  const commitTime = (h, m) => {
    onChange(`${pad2(h)}:${pad2(m)}`);
  };

  const applyPointerPosition = (clientX, clientY) => {
    const dial = dialRef.current;
    if (!dial) return;
    const rect = dial.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const rad = Math.atan2(dx, -dy);
    const deg = ((rad * 180) / Math.PI + 360) % 360;
    const radius = rect.width / 2;
    const ratio = radius > 0 ? Math.hypot(dx, dy) / radius : 1;

    if (mode === "hours") {
      const step = Math.round(deg / 30) % 12;
      const pickedHour =
        ratio < 0.63
          ? step === 0 ? 0 : step + 12
          : step === 0 ? 12 : step;
      commitTime(pickedHour, selectedMinute ?? 0);
    } else {
      const pickedMinute = Math.round(deg / 6) % 60;
      const fallbackHour = selectedHour ?? new Date().getHours();
      commitTime(fallbackHour, pickedMinute);
    }
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    applyPointerPosition(e.clientX, e.clientY);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    applyPointerPosition(e.clientX, e.clientY);
  };

  const handlePointerUp = (e) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (mode === "hours") {
      setMode("minutes");
    }
  };

  const activeIsInner =
    mode === "hours" &&
    selectedHour !== null &&
    (selectedHour === 0 || selectedHour >= 13);

  let handTarget = null;
  if (mode === "hours" && selectedHour !== null) {
    const r = activeIsInner ? 49 : 78;
    const angle = ((selectedHour % 12) * 30 * Math.PI) / 180;
    handTarget = {
      x: 100 + r * Math.sin(angle),
      y: 100 - r * Math.cos(angle),
      circleRadius: activeIsInner ? 12 : 14,
      showMinorDot: false,
    };
  } else if (mode === "minutes" && selectedMinute !== null) {
    const r = 78;
    const angle = (selectedMinute * 6 * Math.PI) / 180;
    handTarget = {
      x: 100 + r * Math.sin(angle),
      y: 100 - r * Math.cos(angle),
      circleRadius: 14,
      showMinorDot: selectedMinute % 5 !== 0,
    };
  }

  return (
    <div className="clock-picker">
      <div className="clock-picker-header">
        <div className="clock-picker-digital" role="group" aria-label="Seleziona ore o minuti">
          <button
            type="button"
            className={`clock-digital-segment ${mode === "hours" ? "active" : ""}`}
            onClick={() => setMode("hours")}
            aria-label="Seleziona ora"
          >
            {selectedHour !== null ? pad2(selectedHour) : "--"}
          </button>
          <span className="clock-digital-colon">:</span>
          <button
            type="button"
            className={`clock-digital-segment ${mode === "minutes" ? "active" : ""}`}
            onClick={() => setMode("minutes")}
            aria-label="Seleziona minuti"
          >
            {selectedMinute !== null ? pad2(selectedMinute) : "--"}
          </button>
        </div>

        <div className="clock-picker-header-actions">
          <span className="clock-picker-mode-hint">
            {mode === "hours" ? "Scegli ora" : "Scegli minuti"}
          </span>
          {hasValidTime && onClear && (
            <button
              type="button"
              className="task-schedule-clear-btn"
              onClick={() => {
                onClear();
                setMode("hours");
              }}
              title="Rimuovi orario"
            >
              ✕ Rimuovi
            </button>
          )}
        </div>
      </div>

      <div
        ref={dialRef}
        className="clock-dial"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="slider"
        aria-label={mode === "hours" ? "Quadrante ore" : "Quadrante minuti"}
        aria-valuenow={mode === "hours" ? (selectedHour ?? 0) : (selectedMinute ?? 0)}
      >
        <svg className="clock-dial-svg" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="3.5" fill="#2563eb" />
          {handTarget && (
            <>
              <line
                x1="100"
                y1="100"
                x2={handTarget.x}
                y2={handTarget.y}
                stroke="#3b82f6"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle
                cx={handTarget.x}
                cy={handTarget.y}
                r={handTarget.circleRadius}
                fill="#2563eb"
              />
              {handTarget.showMinorDot && (
                <circle cx={handTarget.x} cy={handTarget.y} r="2.5" fill="#ffffff" />
              )}
            </>
          )}
        </svg>

        {mode === "hours" ? (
          <>
            {OUTER_HOURS.map((h, i) => {
              const angle = (i * 30 * Math.PI) / 180;
              const x = 50 + 39 * Math.sin(angle);
              const y = 50 - 39 * Math.cos(angle);
              const isSelected = selectedHour === h;
              return (
                <span
                  key={h}
                  className={`clock-dial-number ${isSelected ? "selected" : ""}`}
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  {h}
                </span>
              );
            })}
            {INNER_HOURS.map((h, i) => {
              const angle = (i * 30 * Math.PI) / 180;
              const x = 50 + 24.5 * Math.sin(angle);
              const y = 50 - 24.5 * Math.cos(angle);
              const isSelected = selectedHour === h;
              return (
                <span
                  key={h}
                  className={`clock-dial-number inner ${isSelected ? "selected" : ""}`}
                  style={{ left: `${x}%`, top: `${y}%` }}
                >
                  {pad2(h)}
                </span>
              );
            })}
          </>
        ) : (
          MINUTE_LABELS.map((m, i) => {
            const angle = (i * 30 * Math.PI) / 180;
            const x = 50 + 39 * Math.sin(angle);
            const y = 50 - 39 * Math.cos(angle);
            const isSelected = selectedMinute === m;
            return (
              <span
                key={m}
                className={`clock-dial-number ${isSelected ? "selected" : ""}`}
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                {pad2(m)}
              </span>
            );
          })
        )}
      </div>
    </div>
  );
}
