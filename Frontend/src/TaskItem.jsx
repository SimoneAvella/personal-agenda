import { useSortable } from "@dnd-kit/sortable";
// adjustTranslate removed – not exported in current version
import { CSS } from "@dnd-kit/utilities";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { parseTime, stripTime } from "./utils/dates";
import { ScheduleModalIcon, ClockFieldIcon, BellFieldIcon } from "./ModalIcons";

const REMINDER_OPTIONS = [
  { value: 0,   label: '🔔 Al momento esatto',  short: '🔔0m' },
  { value: 5,   label: '🔔 5 minuti prima',      short: '🔔-5m' },
  { value: 15,  label: '🔔 15 minuti prima',     short: '🔔-15m' },
  { value: 30,  label: '🔔 30 minuti prima',     short: '🔔-30m' },
  { value: 60,  label: '🔔 1 ora prima',         short: '🔔-1h' },
  { value: 120, label: '🔔 2 ore prima',         short: '🔔-2h' },
];

function TaskScheduleBadge({ activeTime, activeOption, taskDone, onClick }) {
  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";
  return (
    <Tag
      type={interactive ? "button" : undefined}
      className={`task-schedule-trigger-btn${activeTime ? "" : " is-placeholder"}`}
      style={taskDone ? { cursor: "default" } : undefined}
      onClick={onClick}
      onDoubleClick={interactive ? (e) => e.stopPropagation() : undefined}
      onPointerDown={interactive ? (e) => e.stopPropagation() : undefined}
      onTouchStart={interactive ? (e) => e.stopPropagation() : undefined}
      onTouchEnd={interactive ? (e) => e.stopPropagation() : undefined}
      title={interactive ? "Imposta orario e notifica" : undefined}
    >
      <span>⏰</span>
      <span className="task-schedule-trigger-label">
        {activeTime ? `${activeTime}\u00A0${activeOption.short}` : "Orario e notifica"}
      </span>
    </Tag>
  );
}

export function TaskDragPreview({ task }) {
  const displayText = task.text || task.task || "";
  const currentOffset = task.reminder_offset !== undefined ? task.reminder_offset : 60;
  const currentOption = REMINDER_OPTIONS.find(o => o.value === currentOffset) || REMINDER_OPTIONS[4];
  const activeTime = task.time || "";

  return (
    <div
      className={`task-item task-item-dragging-visual ${task.done ? "task-done" : ""} ${activeTime ? "task-has-time" : ""}`}
      style={task.dragWidth ? { width: `${task.dragWidth}px` } : undefined}
    >
      <div className="task-main-row">
        <input
          type="checkbox"
          checked={!!task.done}
          readOnly
          tabIndex={-1}
          style={{ margin: 0, flexShrink: 0 }}
        />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, boxSizing: "border-box" }}>
          <span className="task-text-content">{displayText}</span>
        </div>
      </div>
      {activeTime && (
        <TaskScheduleBadge activeTime={activeTime} activeOption={currentOption} taskDone={task.done} />
      )}
    </div>
  );
}

export default function TaskItem({ task, toggleDone, editTaskText, updateTask }) {
  const { 
    attributes, 
    listeners, 
    setNodeRef, 
    transform, 
    transition,
    isDragging 
  } = useSortable({
    id: task.id || task.task,
  });
    
  const [isEditing, setIsEditing] = useState(false);
  const displayText = task.text || task.task || "";
  const [editText, setEditText] = useState(displayText);
  const [editTime, setEditTime] = useState(task.time || "");
  const currentOffset = task.reminder_offset !== undefined ? task.reminder_offset : 60;
  const currentOption = REMINDER_OPTIONS.find(o => o.value === currentOffset) || REMINDER_OPTIONS[4];
  const [editOffset, setEditOffset] = useState(currentOffset);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [draftTime, setDraftTime] = useState("");
  const [draftOffset, setDraftOffset] = useState(currentOffset);
  const editOption = REMINDER_OPTIONS.find(o => o.value === editOffset) || REMINDER_OPTIONS[4];
  const inputRef = useRef(null);
  const lastTapRef = useRef(0);
  const handleSaveRef = useRef(null);

  const startEditing = () => {
    if (task.done) return;
    setEditText(displayText);
    setEditTime(task.time || "");
    setEditOffset(currentOffset);
    setShowScheduleModal(false);
    setIsEditing(true);
  };

  const handleTouchEnd = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;
    if (now - lastTapRef.current < DOUBLE_TAP_DELAY) {
      startEditing();
    }
    lastTapRef.current = now;
  };

  const adjustTextareaHeight = (el) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  };

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.selectionStart = inputRef.current.value.length;
      adjustTextareaHeight(inputRef.current);
    }
  }, [isEditing]);

  const style = {
    opacity: isDragging ? 0.5 : 1,
    cursor: isEditing ? "text" : "grab",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    wordBreak: "break-word",
    transform: CSS.Translate.toString(transform),
    transition,
  };

  const handleSave = (overrideTime, overrideOffset) => {
    setShowScheduleModal(false);
    setIsEditing(false);
    let finalString = editText.trim();
    if (finalString === "") { setEditText(displayText); return; }
    finalString = finalString.charAt(0).toUpperCase() + finalString.slice(1);

    // Estrai orario dal testo solo se formato esplicito HH:MM o HH.MM (non numero singolo)
    const strictTimeMatch = finalString.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
    const extractedTime = strictTimeMatch
      ? `${strictTimeMatch[1].padStart(2, '0')}:${strictTimeMatch[2]}`
      : null;
    const cleanedText = extractedTime ? finalString.replace(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/, '').trim() : finalString;
    const finalText = cleanedText ? cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1) : finalString;

    const timeToUse = overrideTime !== undefined ? overrideTime : editTime;
    const offsetToUse = overrideOffset !== undefined ? overrideOffset : editOffset;

    // Orario: usa quello estratto dal testo, altrimenti quello impostato (null se rimosso)
    const newTime = extractedTime !== null ? extractedTime : (timeToUse || null);

    const textChanged = finalText !== displayText;
    const timeChanged = newTime !== (task.time || null);
    const offsetChanged = offsetToUse !== currentOffset;

    // Manda tutto in un unico PATCH per evitare race condition
    if (textChanged || timeChanged || offsetChanged) {
      const changes = {};
      if (textChanged) changes.text = finalText;
      if (timeChanged) changes.time = newTime;
      if (offsetChanged) changes.reminder_offset = offsetToUse;
      if (updateTask) {
        updateTask(changes);
      } else if (textChanged) {
        editTaskText(finalText);
      }
    } else {
      setEditText(displayText);
    }
  };

  useEffect(() => {
    handleSaveRef.current = handleSave;
  });

  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!isEditing || showScheduleModal) return;
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        handleSaveRef.current?.();
      }
    };
    const handleVisibilityHidden = () => {
      if (document.visibilityState === "hidden") {
        handleSaveRef.current?.();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("visibilitychange", handleVisibilityHidden);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("visibilitychange", handleVisibilityHidden);
    };
  }, [isEditing, showScheduleModal]);

  const activeTime = isEditing ? editTime : (task.time || "");
  const activeOption = isEditing ? editOption : currentOption;

  return (
    <div 
      ref={setNodeRef} 
      style={style} 
      {...attributes} 
      {...(isEditing ? {} : listeners)}
      className={`task-item ${task.done ? "task-done" : ""} ${activeTime ? "task-has-time" : ""}`}
      onDoubleClick={(e) => {
        e.stopPropagation();
        startEditing();
      }}
      onTouchEnd={handleTouchEnd}
    >
      <div ref={wrapperRef} style={{ display: "flex", flexDirection: "column", width: "100%", minWidth: 0, boxSizing: "border-box", gap: "2px" }}>
        <div className="task-main-row">
          <input 
            type="checkbox" 
            checked={task.done} 
            onChange={toggleDone}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            style={{ margin: 0, cursor: "pointer", flexShrink: 0 }} 
          />
          
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, boxSizing: "border-box" }}>
            {isEditing ? (
              <textarea
                ref={inputRef}
                className="task-text-content"
                rows={1}
                spellCheck={false}
                style={{ 
                  display: "block",
                  width: "100%",
                  border: "none", 
                  padding: "0", 
                  resize: "none", 
                  overflow: "hidden", 
                  outline: "none", 
                  fontFamily: "inherit", 
                  background: "transparent"
                }}
                value={editText}
                onChange={(e) => {
                  setEditText(e.target.value);
                  adjustTextareaHeight(e.target);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSave();
                  }
                  if (e.key === "Escape") {
                    setEditText(displayText);
                    setIsEditing(false);
                  }
                }}
              />
            ) : (
              <span className="task-text-content">
                {displayText}
              </span>
            )}
          </div>
        </div>

        {(isEditing || task.time) && (
          <TaskScheduleBadge
            activeTime={activeTime}
            activeOption={activeOption}
            taskDone={task.done}
            onClick={(e) => {
              e.stopPropagation();
              if (task.done) return;
              setDraftTime(isEditing ? editTime : (task.time || ""));
              setDraftOffset(isEditing ? editOffset : currentOffset);
              setShowScheduleModal(true);
            }}
          />
        )}
      </div>

      {showScheduleModal && createPortal(
        <div
          className="trash-modal-overlay task-schedule-modal-overlay"
          onClick={(e) => { e.stopPropagation(); setShowScheduleModal(false); }}
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <div
            className="trash-modal-content task-schedule-modal-content"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") {
                setShowScheduleModal(false);
              }
            }}
          >
            <div className="task-schedule-header">
              <div className="task-schedule-header-left">
                <div className="task-schedule-icon-badge">
                  <ScheduleModalIcon size={22} />
                </div>
                <div className="task-schedule-title-group">
                  <h3>Orario e Notifica</h3>
                  {displayText && <p className="task-schedule-task-preview">{displayText}</p>}
                </div>
              </div>
              <button
                type="button"
                className="overdue-close-btn"
                onClick={() => setShowScheduleModal(false)}
              >
                ✕
              </button>
            </div>

            <div className="task-schedule-section">
              <label className="task-schedule-label">
                <ClockFieldIcon size={14} />
                <span>Orario</span>
              </label>
              <div className="task-schedule-time-row">
                <input
                  type="time"
                  className="task-schedule-time-input"
                  value={draftTime}
                  onChange={(e) => setDraftTime(e.target.value)}
                />
                {draftTime && (
                  <button
                    type="button"
                    className="task-schedule-clear-btn"
                    onClick={() => setDraftTime("")}
                    title="Rimuovi orario"
                  >
                    ✕ Rimuovi
                  </button>
                )}
              </div>
            </div>

            <div className="task-schedule-section">
              <label className="task-schedule-label">
                <BellFieldIcon size={14} />
                <span>Notifica</span>
              </label>
              <div className="task-schedule-options">
                {REMINDER_OPTIONS.map((o) => {
                  const isActive = draftOffset === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      className={`task-schedule-option ${isActive ? "active" : ""}`}
                      onClick={() => setDraftOffset(o.value)}
                    >
                      <span>{o.label.replace(/^🔔\s*/, "")}</span>
                      {isActive && <span className="task-schedule-option-check">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="task-schedule-footer">
              <button
                type="button"
                className="task-schedule-cancel-btn"
                onClick={() => setShowScheduleModal(false)}
              >
                Annulla
              </button>
              <button
                type="button"
                className="task-schedule-save-btn"
                onClick={() => {
                  if (isEditing) {
                    setEditTime(draftTime);
                    setEditOffset(draftOffset);
                    handleSave(draftTime, draftOffset);
                    return;
                  }
                  setShowScheduleModal(false);
                  const newTime = draftTime || null;
                  const timeChanged = newTime !== (task.time || null);
                  const offsetChanged = draftOffset !== currentOffset;
                  if ((timeChanged || offsetChanged) && updateTask) {
                    const changes = {};
                    if (timeChanged) changes.time = newTime;
                    if (offsetChanged) changes.reminder_offset = draftOffset;
                    updateTask(changes);
                  }
                }}
              >
                Salva
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
