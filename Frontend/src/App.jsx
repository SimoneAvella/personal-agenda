// BUILD_TEST_12345
import './App.css';
import { useState, useEffect, useRef, useMemo } from "react";

// Feature flag: enable drag‑to‑edge week switching on mobile devices
const ENABLE_WEEK_EDGE_DRAG = true; // set to false to disable
import { createPortal } from "react-dom";
import { getWeekDates, getTodayString, getWeekStartMonday, parseDayKeyToDate } from "./utils/dates";
import TaskItem from "./TaskItem";
import { getTasks, moveTaskAPI, checkAuth, logout, API_BASE_URL, initSocket, addTask as apiAddTask, patchTask as apiPatchTask, deleteTask as apiDeleteTask, updateOrder as apiUpdateOrder, hasPendingWrites, waitForPendingWrites, getWriteGeneration } from "./api";
import { snapCenterToCursor } from "@dnd-kit/modifiers";
import {
  DndContext,
  MouseSensor,
  useSensor,
  useSensors,
  TouchSensor,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  MeasuringStrategy,
} from "@dnd-kit/core";
import { 
  SortableContext, 
  verticalListSortingStrategy, 
  rectSortingStrategy,
  arrayMove 
} from "@dnd-kit/sortable";
import DroppableContainer from "./DroppableContainer";
import Login from "./Login";

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [weekStart, setWeekStart] = useState(new Date());
  const [days, setDays] = useState([]);
  const [tasks, setTasks] = useState({ Backlog: [] });
  const [showInput, setShowInput] = useState(false);
  const [isMobile, setIsMobile] = useState(('ontouchstart' in window) || window.innerWidth <= 768);

  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [newTask, setNewTask] = useState("");
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [showEmptyTrashConfirm, setShowEmptyTrashConfirm] = useState(false);
  const [showOverdueModal, setShowOverdueModal] = useState(false);
  const [activeTask, setActiveTask] = useState(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [movingTaskId, setMovingTaskId] = useState(null);
  const [isDraggingFromBacklog, setIsDraggingFromBacklog] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);
  const [draggingEdge, setDraggingEdge] = useState(null);
  const [edgeTimer, setEdgeTimer] = useState(null);
  
  const EDGE_TIMEOUT = 1200;
  const EDGE_THRESHOLD = 80;

  const [addingToDay, setAddingToDay] = useState(null);
  const [inlineDayTask, setInlineDayTask] = useState("");
  const [newTaskTime, setNewTaskTime] = useState("");
  const notifiedTasksRef = useRef(new Set());
  
  const parseTime = (text) => {
    if (!text) return null;
    const timeMatch = text.match(/\b([01]?\d|2[0-3])[:. ]([0-5]\d)\b/);
    if (timeMatch) return `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
    const hourEndMatch = text.match(/\b([01]?\d|2[0-3])\b\s*$/);
    if (hourEndMatch) return `${hourEndMatch[1].padStart(2, '0')}:00`;
    const hourStartMatch = text.match(/^\s*\b([01]?\d|2[0-3])\b/);
    if (hourStartMatch) return `${hourStartMatch[1].padStart(2, '0')}:00`;
    return null;
  };

  const stripTime = (text) => {
    if (!text) return "";
    let cleaned = text;
    cleaned = cleaned.replace(/\b([01]?\d|2[0-3])[:. ]([0-5]\d)\b/g, "");
    cleaned = cleaned.replace(/\b([01]?\d|2[0-3])\b\s*$/, "");
    cleaned = cleaned.replace(/^\s*\b([01]?\d|2[0-3])\b/g, "");
    return cleaned.trim();
  };

  const [detectedTime, setDetectedTime] = useState(null);
  const [pushStatus, setPushStatus] = useState('pending');

  const subscribeToPush = async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setPushStatus('unsupported');
        return;
      }
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
      setPushStatus(permission);
      if (permission === 'granted') {
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          const response = await fetch(`${API_BASE_URL}/vapid-public-key`);
          const { publicKey } = await response.json();
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: publicKey
          });
        }
        await fetch(`${API_BASE_URL}/subscribe`, {
          method: 'POST',
          body: JSON.stringify(subscription),
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem("agenda_token")}`
          }
        });
        setPushStatus('granted');
      }
    } catch (error) {
      console.error("Push Error:", error);
      setPushStatus('error');
    }
  };
  
  const activeEdgeRef = useRef(null);
  const activeTaskRef = useRef(null);
  const fetchInFlightRef = useRef(false);
  const draftFlushRef = useRef(null);
  const weekTimerRef = useRef(null);
  const weekChangeCountRef = useRef(0);
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);
  const dragStartX = useRef(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  useEffect(() => {
    async function initAuth() {
      try {
        const isOk = await checkAuth();
        setIsAuthenticated(isOk);
      } catch (e) {
        setIsAuthenticated(false);
      } finally {
        setTimeout(() => { setIsCheckingAuth(false); }, 500);
      }
    }
    initAuth();
    const handleResize = () => {
      const mobile = ('ontouchstart' in window) || window.innerWidth <= 768;
      setIsMobile(mobile);
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isAuthenticated) subscribeToPush();
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) setDays(getWeekDates(weekStart));
  }, [weekStart, isAuthenticated]);

  const isCalendarDay = (dayKey) => Boolean(dayKey && dayKey !== "Backlog" && dayKey !== "Trash");

  const overdueTasks = useMemo(() => {
    const today = new Date();
    const realMonday = getWeekStartMonday(today);
    const items = [];

    Object.entries(tasks).forEach(([dayKey, list]) => {
      if (!isCalendarDay(dayKey) || !Array.isArray(list)) return;
      const taskDate = parseDayKeyToDate(dayKey, today);
      if (!taskDate || taskDate >= realMonday) return;

      list.forEach((task) => {
        if (!task.done) {
          items.push({ day: dayKey, date: taskDate, task });
        }
      });
    });

    items.sort((a, b) => b.date.getTime() - a.date.getTime());
    return items;
  }, [tasks]);

  const sortGroupByTime = (items) => {
    const timed = items.filter(t => t.time);
    const untimed = items.filter(t => !t.time);
    timed.sort((a, b) => {
      const [hA, mA] = a.time.split(':').map(Number);
      const [hB, mB] = b.time.split(':').map(Number);
      return (hA * 60 + mA) - (hB * 60 + mB);
    });
    return [...timed, ...untimed];
  };

  const sortTasksList = (list, dayKey = null) => {
    if (!list) return [];
    if (isCalendarDay(dayKey)) {
      const pending = list.filter(t => !t.done);
      const completed = list.filter(t => t.done);
      return [...sortGroupByTime(pending), ...sortGroupByTime(completed)];
    }
    return sortGroupByTime(list);
  };

  const fetchTasks = async () => {
    if (!isAuthenticated || fetchInFlightRef.current) return;
    fetchInFlightRef.current = true;
    try {
      if (hasPendingWrites()) {
        await waitForPendingWrites();
      }
      const genBefore = getWriteGeneration();
      const data = await getTasks();
      if (hasPendingWrites() || getWriteGeneration() !== genBefore) {
        return;
      }
      const normalized = {};
      Object.keys(data).forEach(day => {
        const dayTasks = data[day].map((t, i) => ({
          ...t,
          id: String(t.id || `task-${day}-${i}-${Date.now()}`)
        }));
        normalized[day] = sortTasksList(dayTasks, day);
      });
      setTasks(normalized);
    } catch (e) {
      console.error("❌ Errore fetchTasks:", e);
    } finally {
      fetchInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;

    fetchTasks();

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'hidden') {
        draftFlushRef.current?.();
      } else if (document.visibilityState === 'visible' && !activeTaskRef.current) {
        fetchTasks();
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);

    return () => {
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const socket = initSocket(
      (payload) => {
        setTasks(prev => {
          const newTasks = { ...prev };
          if (!newTasks[payload.day]) newTasks[payload.day] = [];
          if (!newTasks[payload.day].find(t => String(t.id) === String(payload.id))) {
            newTasks[payload.day].push(payload);
            newTasks[payload.day] = sortTasksList(newTasks[payload.day], payload.day);
          }
          return newTasks;
        });
      },
      (payload) => {
        setTasks(prev => {
          const newTasks = { ...prev };
          let oldDay = null;
          let oldIdx = -1;
          for (const key of Object.keys(newTasks)) {
            const idx = newTasks[key].findIndex(t => String(t.id) === String(payload.id));
            if (idx !== -1) {
              oldDay = key;
              oldIdx = idx;
              break;
            }
          }

          if (oldDay === payload.day) {
            newTasks[payload.day] = [...newTasks[payload.day]];
            // Merge instead of replace to preserve local fields the server may not echo back
            newTasks[payload.day][oldIdx] = { ...newTasks[payload.day][oldIdx], ...payload };
            newTasks[payload.day] = sortTasksList(newTasks[payload.day], payload.day);
          } else {
            if (oldDay) {
              newTasks[oldDay] = newTasks[oldDay].filter(t => String(t.id) !== String(payload.id));
            }
            if (!newTasks[payload.day]) newTasks[payload.day] = [];
            newTasks[payload.day].push(payload);
            newTasks[payload.day] = sortTasksList(newTasks[payload.day], payload.day);
          }
          return newTasks;
        });
      },
      (payload) => {
        setTasks(prev => {
          const newTasks = { ...prev };
          if (newTasks[payload.day]) {
            newTasks[payload.day] = newTasks[payload.day].filter(t => String(t.id) !== String(payload.id));
          }
          return newTasks;
        });
      }
    );
    return () => {
      if (socket) socket.disconnect();
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const checkReminders = () => {
      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayStr = getTodayString();
      if (tasks[todayStr]) {
        tasks[todayStr].forEach(t => {
          if (!t.done && t.time === currentTime && !notifiedTasksRef.current.has(t.id)) {
            new Notification("PROMEMORIA AGENDA", {
              body: `È l'ora di: ${t.text || t.task}`,
              icon: "/favicon.ico",
              requireInteraction: true
            });
            notifiedTasksRef.current.add(t.id);
          }
        });
      }
    };
    const interval = setInterval(checkReminders, 30000); 
    return () => clearInterval(interval);
  }, [isAuthenticated, tasks]);

  const resetDragState = (shouldCloseArchive = false) => {
    if (weekTimerRef.current) {
      clearTimeout(weekTimerRef.current);
      weekTimerRef.current = null;
    }
    activeEdgeRef.current = null;
    weekChangeCountRef.current = 0;
    dragStartX.current = null;
    activeTaskRef.current = null;
    setActiveTask(null);
    setDraggingEdge(null);
    setHasMoved(false);
    setIsDraggingFromBacklog(false);
    if (shouldCloseArchive) {
      setShowArchiveModal(false);
    }
  };

  useEffect(() => {
    draftFlushRef.current = () => {
      if (addingToDay && inlineDayTask.trim() !== "") {
        handleAddTaskToDay(addingToDay);
      }
      if (showInput && newTask.trim() !== "") {
        handleAddTask();
      }
    };
  });

  useEffect(() => {
    const handleWindowBlur = () => {
      if (activeTaskRef.current) {
        resetDragState(false);
      }
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      if (weekTimerRef.current) clearTimeout(weekTimerRef.current);
    };
  }, []);

  if (isCheckingAuth) {
    return (
      <div className="loading-screen">
        <div style={{ textAlign: 'center' }}>
          <p>Caricamento... 🗓️</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return <Login onLoginSuccess={() => setIsAuthenticated(true)} />;

  const handleLogout = () => {
    logout();
    setIsAuthenticated(false);
  };

  const toggleTaskDone = (day, taskId, taskText) => {
    const currentList = tasks[day] || [];
    const currentIdx = currentList.findIndex(t => (t.id ? t.id === taskId : (t.text === taskText || t.task === taskText)));
    if (currentIdx === -1) return;
    const currentTask = currentList[currentIdx];
    const nextDone = !currentTask.done;
    const targetId = currentTask.id || taskId;

    setTasks(prev => {
      if (!prev[day]) return prev;
      const idx = prev[day].findIndex(t => (t.id ? t.id === targetId : (t.text === taskText || t.task === taskText)));
      if (idx === -1) return prev;
      const updatedList = [...prev[day]];
      updatedList[idx] = { ...updatedList[idx], done: nextDone };
      return {
        ...prev,
        [day]: isCalendarDay(day) ? sortTasksList(updatedList, day) : updatedList,
      };
    });
    apiPatchTask(targetId, { done: nextDone }).catch(e =>
      console.error("❌ PATCH toggleTaskDone failed:", e)
    );
  };

  const deleteTask = async (day, taskId, taskText) => {
    const currentList = tasks[day] || [];
    const currentIdx = currentList.findIndex(t => (t.id ? t.id === taskId : (t.text === taskText || t.task === taskText)));
    if (currentIdx === -1) return;
    const targetTask = currentList[currentIdx];
    const targetId = targetTask.id || taskId;

    setTasks(prev => {
      if (!prev[day]) return prev;
      const idx = prev[day].findIndex(t => (t.id ? t.id === targetId : (t.text === taskText || t.task === taskText)));
      if (idx === -1) return prev;
      const sourceList = [...prev[day]];
      const deleted = sourceList.splice(idx, 1)[0];
      return {
        ...prev,
        [day]: sourceList,
        Trash: [...(prev["Trash"] || []), deleted],
      };
    });
    try {
      await apiPatchTask(targetId, { day: "Trash", done: false });
    } catch (e) {
      console.error("❌ PATCH deleteTask failed, re-fetching", e);
      fetchTasks();
    }
  };

  const editTaskText = (day, taskId, oldText, newText) => {
    const currentList = tasks[day] || [];
    const currentIdx = currentList.findIndex(t => (t.id ? t.id === taskId : (t.text === oldText || t.task === oldText)));
    if (currentIdx === -1) return;
    const targetId = currentList[currentIdx].id || taskId;

    setTasks(prev => {
      if (!prev[day]) return prev;
      const idx = prev[day].findIndex(t => (t.id ? t.id === targetId : (t.text === oldText || t.task === oldText)));
      if (idx === -1) return prev;
      const updatedList = [...prev[day]];
      updatedList[idx] = { ...updatedList[idx], text: newText, task: newText };
      return {
        ...prev,
        [day]: sortTasksList(updatedList, day),
      };
    });
    apiPatchTask(targetId, { text: newText }).catch(e =>
      console.error("❌ PATCH editTaskText failed:", e)
    );
  };

  const updateTaskPartial = (day, taskKey, changes) => {
    const currentList = tasks[day] || [];
    const currentIdx = currentList.findIndex(t => (t.id || t.task) === taskKey);
    if (currentIdx === -1) return;
    const targetId = currentList[currentIdx].id || taskKey;

    setTasks(prev => {
      if (!prev[day]) return prev;
      const idx = prev[day].findIndex(t => (t.id || t.task) === taskKey);
      if (idx === -1) return prev;
      const updatedList = [...prev[day]];
      updatedList[idx] = {
        ...updatedList[idx],
        ...changes,
        ...(changes.text !== undefined ? { task: changes.text } : {}),
      };
      return {
        ...prev,
        [day]: sortTasksList(updatedList, day),
      };
    });
    apiPatchTask(targetId, changes).catch(e =>
      console.error("❌ PATCH updateTaskPartial failed:", e)
    );
  };

  const restoreTask = (taskId) => {
    if (!tasks["Trash"]?.some(t => t.id === taskId)) return;

    setTasks(prev => {
      if (!prev["Trash"]) return prev;
      const idx = prev["Trash"].findIndex(t => t.id === taskId);
      if (idx === -1) return prev;
      const trashList = [...prev["Trash"]];
      const restored = { ...trashList.splice(idx, 1)[0], done: false };
      return {
        ...prev,
        Trash: trashList,
        Backlog: [...(prev["Backlog"] || []), restored],
      };
    });
    apiPatchTask(taskId, { day: "Backlog", done: false }).catch(e =>
      console.error("❌ PATCH restoreTask failed:", e)
    );
  };

  const emptyTrash = () => {
    const trashTasks = tasks["Trash"] || [];
    setTasks(prev => ({ ...prev, Trash: [] }));
    setShowEmptyTrashConfirm(false);
    trashTasks.forEach(t => {
      apiDeleteTask(t.id).catch(e => console.error("❌ DELETE emptyTrash failed:", e));
    });
  };

  const moveTaskToDay = async (taskId, targetDay) => {
    if (!tasks["Backlog"]?.some(t => t.id === taskId)) return;

    setTasks(prev => {
      if (!prev["Backlog"]) return prev;
      const idx = prev["Backlog"].findIndex(t => t.id === taskId);
      if (idx === -1) return prev;
      const backlogList = [...prev["Backlog"]];
      const taskToMove = { ...backlogList.splice(idx, 1)[0], done: false };
      const destList = sortTasksList([...(prev[targetDay] || []), taskToMove], targetDay);
      return {
        ...prev,
        Backlog: backlogList,
        [targetDay]: destList,
      };
    });
    setMovingTaskId(null);
    try {
      await apiPatchTask(taskId, { day: targetDay, done: false });
    } catch (e) {
      console.error("❌ PATCH moveTaskToDay failed:", e);
    }
  };

  const handleAddTask = () => {
    const raw = newTask;
    setNewTask("");
    setShowInput(false);
    if (raw.trim() === "") return;

    const newId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const timeToSet = parseTime(raw);
    let cleanedText = stripTime(raw);
    cleanedText = cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1);
    const newTaskObj = { id: newId, text: cleanedText, task: cleanedText, done: false, time: timeToSet, day: "Backlog" };

    setTasks(prev => ({
      ...prev,
      Backlog: [newTaskObj, ...(prev["Backlog"] || [])],
    }));

    apiAddTask(newTaskObj).catch(e => console.error("❌ POST addTask failed:", e));
  };

  const handleAddTaskToDay = async (day) => {
    const raw = inlineDayTask;
    setAddingToDay(null);
    setInlineDayTask("");
    if (raw.trim() === "") return;

    const timeToSet = parseTime(raw);
    let cleanedText = stripTime(raw);
    cleanedText = cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1);
    const newTaskObj = {
      id: `task-${day.replace(/\//g, '-')}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: cleanedText,
      done: false,
      time: timeToSet,
      day: day
    };

    setTasks(prev => ({
      ...prev,
      [day]: [newTaskObj, ...(prev[day] || [])],
    }));

    try {
      await apiAddTask(newTaskObj);
    } catch (e) {
      console.error("❌ POST addTaskToDay failed:", e);
    }
  };

  const prevWeek = () => {
    setWeekStart(prev => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });
  };

  const nextWeek = () => {
    setWeekStart(prev => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });
  };

  const handleDragStart = (event) => {
    const ae = event.activatorEvent;
    let x = 0;
    if (ae?.touches && ae.touches.length > 0) x = ae.touches[0].clientX;
    else if (ae?.clientX !== undefined) x = ae.clientX;
    dragStartX.current = x;
    const { active } = event;
    let foundTask = null;
    let foundDay = null;
    Object.keys(tasks).forEach(day => {
      const t = tasks[day].find(item => String(item.id || item.text || item.task) === String(active.id));
      if (t) {
        foundTask = t;
        foundDay = day;
      }
    });
    if (foundTask) {
      const nextActiveTask = { ...foundTask, currentDay: foundDay };
      activeTaskRef.current = nextActiveTask;
      setActiveTask(nextActiveTask);
      setIsDraggingFromBacklog(foundDay === "Backlog");
      setHasMoved(false);
      setDraggingEdge(null);
      activeEdgeRef.current = null;
      if (weekTimerRef.current) clearTimeout(weekTimerRef.current);
    }
  };

  const handleDragCancel = () => {
    resetDragState(false);
  };

  const handleDragMove = (event) => {
    if (!hasMoved) setHasMoved(true);
    if (!ENABLE_WEEK_EDGE_DRAG) return;
    const { over } = event;
    let edge = null;

    if (over?.id === 'prev-week-btn' || over?.id === 'edge-left' || over?.id === 'header-first-day') edge = 'left';
    else if (over?.id === 'next-week-btn' || over?.id === 'edge-right' || over?.id === 'header-last-day') edge = 'right';

    if (edge !== activeEdgeRef.current) {
      if (weekTimerRef.current) clearTimeout(weekTimerRef.current);
      activeEdgeRef.current = edge;
      setDraggingEdge(edge);
      if (!edge) {
        // Uscito dalla zona — resetta il contatore
        weekChangeCountRef.current = 0;
      } else {
        const scheduleNext = () => {
          const timeout = weekChangeCountRef.current === 0 ? EDGE_TIMEOUT : 600;
          weekTimerRef.current = setTimeout(() => {
            if (activeEdgeRef.current === 'left') prevWeek();
            else if (activeEdgeRef.current === 'right') nextWeek();
            weekChangeCountRef.current += 1;
            // Riparte automaticamente se siamo ancora sulla zona
            if (activeEdgeRef.current) scheduleNext();
            else setDraggingEdge(null);
          }, timeout);
        };
        scheduleNext();
      }
    }
  };

  const handleTouchStart = (e) => {
    if (activeTask) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    if (!touchStartX.current || !touchStartY.current || activeTask) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaX = touchEndX - touchStartX.current;
    const deltaY = touchEndY - touchStartY.current;
    if (Math.abs(deltaX) > 100 && Math.abs(deltaY) < 60) {
      if (deltaX > 0) prevWeek();
      else nextWeek();
    }
    touchStartX.current = null;
    touchStartY.current = null;
  };

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    const activeId = active.id;
    const finishDrag = (shouldCloseMenu = true) => {
      resetDragState(shouldCloseMenu && showArchiveModal);
    };
    if (!over) {
      finishDrag(false); 
      return;
    }
    const overId = over.id;
    if (overId === "trash-zone") {
      const updatedTasks = { ...tasks };
      let foundT = null;
      for (const key of Object.keys(updatedTasks)) {
        const idx = (updatedTasks[key] || []).findIndex(t => String(t.id || t.text || t.task) === String(activeId));
        if (idx !== -1) {
          const newList = [...updatedTasks[key]];
          foundT = newList.splice(idx, 1)[0];
          updatedTasks[key] = newList;
          break;
        }
      }
      if (foundT) {
        const trashList = [...(updatedTasks["Trash"] || [])];
        trashList.push({ ...foundT, done: false });
        updatedTasks["Trash"] = trashList;
        setTasks(updatedTasks);
        try {
          await apiPatchTask(foundT.id, { day: "Trash", done: false });
        } catch (e) {
          console.error("❌ PATCH drag-to-trash failed, re-fetching", e);
          fetchTasks();
        }
      }
      finishDrag(true);
      return;
    }
    if (overId === "archive-zone" || overId === "Backlog" || String(overId).startsWith("Backlog-col-")) {
      if (activeTask && activeTask.currentDay === "Backlog") {
        finishDrag(false); 
        return;
      }
      const updatedTasks = { ...tasks };
      let foundT = null;
      for (const key of Object.keys(updatedTasks)) {
        const idx = (updatedTasks[key] || []).findIndex(t => String(t.id || t.text || t.task) === String(activeId));
        if (idx !== -1) {
          const newList = [...updatedTasks[key]];
          foundT = newList.splice(idx, 1)[0];
          updatedTasks[key] = newList;
          break;
        }
      }
      if (foundT) {
        const backlogList = [...(updatedTasks["Backlog"] || [])];
        if (!backlogList.find(t => String(t.id || t.text || t.task) === String(activeId))) {
          backlogList.push({ ...foundT, done: false });
        }
        updatedTasks["Backlog"] = backlogList;
        setTasks(updatedTasks);
        apiPatchTask(foundT.id, { day: "Backlog", done: false }).catch(e =>
          console.error("❌ PATCH drag-to-backlog failed:", e)
        );
      }
      finishDrag(false);
      return;
    }
    let activeContainer = null;
    let activeIndex = -1;
    let foundTaskObj = null;
    Object.keys(tasks).forEach(key => {
      const idx = (tasks[key] || []).findIndex(t => String(t.id || t.text || t.task) === String(activeId));
      if (idx !== -1) {
        activeContainer = key;
        activeIndex = idx;
        foundTaskObj = tasks[key][idx];
      }
    });
    if (!activeContainer || !foundTaskObj) {
      finishDrag(false);
      return;
    }
    let overContainer = overId;
    let overIndex = -1;
    Object.keys(tasks).forEach(key => {
      const idx = (tasks[key] || []).findIndex(t => String(t.id || t.text || t.task) === String(overId));
      if (idx !== -1) {
        overContainer = key;
        overIndex = idx;
      }
    });
    if (String(overId).startsWith("Backlog-col-") || overId === "Backlog") {
      overContainer = "Backlog";
      if (overIndex === -1) overIndex = (tasks["Backlog"] || []).length;
    }
    const isValidDest = days.includes(overContainer) || overContainer === "Backlog";
    if (!isValidDest) {
      finishDrag(false);
      return;
    }
    const updatedTasks = { ...tasks };
    if (activeContainer === overContainer) {
      if (activeIndex !== overIndex && overIndex !== -1) {
        updatedTasks[activeContainer] = arrayMove(tasks[activeContainer], activeIndex, overIndex);
      } else {
        finishDrag(false);
        return;
      }
    } else {
      const sourceList = [...(updatedTasks[activeContainer] || [])];
      sourceList.splice(activeIndex, 1);
      updatedTasks[activeContainer] = sourceList;
      const destList = [...(updatedTasks[overContainer] || [])];
      const newTaskObj = { ...foundTaskObj };
      if (overIndex === -1) destList.push(newTaskObj);
      else destList.splice(overIndex, 0, newTaskObj);
      updatedTasks[overContainer] = destList;
    }
    if (isCalendarDay(overContainer)) {
      updatedTasks[overContainer] = sortTasksList(updatedTasks[overContainer], overContainer);
    }
    setTasks(updatedTasks);
    
    // Salva l'ordine aggiornato nel DB in una singola richiesta
    const tasksToUpdate = updatedTasks[overContainer] || [];
    const orderedIds = tasksToUpdate.map(task => String(task.id));
    finishDrag(overContainer !== "Backlog");

    try {
      if (activeContainer !== overContainer) {
        await apiPatchTask(foundTaskObj.id, { day: overContainer });
      }
      if (orderedIds.length > 0) {
        await apiUpdateOrder({ [overContainer]: orderedIds });
      }
    } catch (e) {
      console.error("❌ Errore salvataggio ordine/spostamento:", e);
    }
  };

  const columns = [[], [], []];
  tasks["Backlog"]?.forEach((task, index) => {
    const colIdx = index % 3;
    columns[colIdx].push(task);
  });

  const customCollisionDetection = (args) => {
    let collisions = pointerWithin(args);
    
    if (isDraggingFromBacklog && hasMoved) {
      const isBacklogItem = (id) => {
        if (id === "archive-zone" || id === "Backlog" || String(id).startsWith("Backlog-col-")) return true;
        return tasks["Backlog"]?.some(t => String(t.id || t.task || t.text) === String(id));
      };
      collisions = collisions.filter(c => !isBacklogItem(c.id));
    }

    if (collisions.length > 0) {
      const edgeCollision = collisions.find(c => 
        c.id === 'edge-left' || c.id === 'edge-right' || 
        c.id === 'prev-week-btn' || c.id === 'next-week-btn'
      );
      // Non triggerare cambio settimana se c'è anche archive/trash in collisione
      const hasArchiveCollision = collisions.some(c => 
        c.id === 'archive-zone' || c.id === 'trash-zone'
      );
      if (edgeCollision && !hasArchiveCollision) return [edgeCollision];
      return collisions;
    }
    
    let rectCollisions = rectIntersection(args);
    if (isDraggingFromBacklog && hasMoved) {
      const isBacklogItem = (id) => {
        if (id === "archive-zone" || id === "Backlog" || String(id).startsWith("Backlog-col-")) return true;
        return tasks["Backlog"]?.some(t => String(t.id || t.task || t.text) === String(id));
      };
      rectCollisions = rectCollisions.filter(c => !isBacklogItem(c.id));
    }
    return rectCollisions;
  };

  const renderOverdueBadge = (variantClass) => (
    <button
      type="button"
      className={`overdue-badge ${variantClass}`}
      onClick={() => setShowOverdueModal(true)}
      title={`${overdueTasks.length} task non completati dalle settimane precedenti`}
      aria-label={`${overdueTasks.length} task arretrati`}
    >
      <svg className="overdue-triangle-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M10.29 4.2 2.1 18.2a1.8 1.8 0 0 0 1.56 2.7h16.68a1.8 1.8 0 0 0 1.56-2.7L13.71 4.2a1.8 1.8 0 0 0-3.42 0z"
          fill="#ffffff"
          stroke="#dc2626"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <line x1="12" y1="9.6" x2="12" y2="14" stroke="#0f172a" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="12" cy="17.1" r="1.15" fill="#0f172a" />
      </svg>
      <span className="overdue-count">{overdueTasks.length}</span>
    </button>
  );

  return (
    <div className={`app-container ${draggingEdge ? `edge-active-${draggingEdge}` : ""}`} >
      {isMobile && (
        <div className="mobile-top-nav">
          <span className="mobile-top-spacer" aria-hidden="true" />
          <span className="mobile-title">Calendario 🗓️</span>
          <div className="mobile-top-right">
            {overdueTasks.length > 0 && renderOverdueBadge("overdue-badge-mobile")}
          </div>
        </div>
      )}
      <DndContext 
        sensors={sensors} 
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        collisionDetection={customCollisionDetection}
        modifiers={[snapCenterToCursor]}
        measuring={{ droppable: { strategy: MeasuringStrategy.WhileDragging } }}
      >
        <div className="main-layout">
          <div className="calendar-section">
            <div className="week-container" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
              {isMobile && (
                <>
                  <DroppableContainer id="edge-left" className="mobile-edge-arrow left">
                    <span>◀</span>
                  </DroppableContainer>
                  <DroppableContainer id="edge-right" className="mobile-edge-arrow right">
                    <span>▶</span>
                  </DroppableContainer>
                </>
              )}
              {days.map((day, i) => {
                const isToday = day === getTodayString();
                const isFirst = i === 0;
                const isLast = i === days.length - 1;
                return (
                  <div key={i} className={`day-column-wrapper ${isToday ? 'is-today-wrapper' : ''}`}>
                    <DroppableContainer className={`day-column ${isToday ? 'is-today' : ''}`} id={day}>
                      <div className="day-header-wrapper">
                        {!isMobile && isFirst && (
                          <DroppableContainer id="prev-week-btn" className="day-nav-btn" onClick={prevWeek} title="Settimana precedente">
                            <span>◀</span>
                          </DroppableContainer>
                        )}
                        {!isMobile && isFirst && (
                          <DroppableContainer id="header-first-day" className="day-header-droppable">
                            <h3 className={isToday ? "today-header" : ""}>{day}</h3>
                          </DroppableContainer>
                        )}
                        {!isMobile && isLast && (
                          <DroppableContainer id="header-last-day" className="day-header-droppable">
                            <h3 className={isToday ? "today-header" : ""}>{day}</h3>
                          </DroppableContainer>
                        )}
                        {(!isMobile && !isFirst && !isLast) || isMobile ? (
                          <h3 className={isToday ? "today-header" : ""}>{day}</h3>
                        ) : null}
                        {!isMobile && isLast && (
                          <DroppableContainer id="next-week-btn" className="day-nav-btn" onClick={nextWeek} title="Settimana successiva">
                            <span>▶</span>
                          </DroppableContainer>
                        )}
                      </div>
                      <div className="column-scroll-area" onDoubleClick={(e) => { if (e.target.closest('.task-item, .inline-day-input-wrapper')) return; setAddingToDay(day); setInlineDayTask(""); }}>
                        <SortableContext items={(tasks[day] || []).map(t => t.id || t.task)} strategy={verticalListSortingStrategy}>
                          {(tasks[day] || []).map((t) => (
                            <TaskItem key={t.id || t.task} task={t} toggleDone={() => toggleTaskDone(day, t.id, t.text || t.task)} editTaskText={(newText) => editTaskText(day, t.id, t.text || t.task, newText)} updateTask={(changes) => updateTaskPartial(day, t.id || t.task, changes)} />
                          ))}
                        </SortableContext>
                        {addingToDay === day && (
                          <div className="inline-day-input-wrapper" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                            <textarea spellCheck={false} className="inline-day-textarea" placeholder="" value={inlineDayTask} autoFocus rows={2} onChange={(e) => { setInlineDayTask(e.target.value); }} onBlur={() => handleAddTaskToDay(day)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAddTaskToDay(day); } if (e.key === 'Escape') { setAddingToDay(null); setInlineDayTask(""); } }} />
                          </div>
                        )}
                        <div className="add-task-click-area"></div>
                      </div>
                    </DroppableContainer>
                  </div>
                );
              })}
              {isMobile && (
                <div className="day-column mobile-backlog-column">
                  <h3>MENU 📋</h3>
                  <div className="mobile-action-center">
                    <DroppableContainer id="archive-zone" className="action-btn-circ-wrapper" onClick={() => setShowArchiveModal(true)}>
                      <button className="action-btn-circ archive" title="Archivio" style={{ pointerEvents: "none" }}><span className="icon">📝 </span></button>
                    </DroppableContainer>
                    <DroppableContainer id="trash-zone" className="action-btn-circ-wrapper" onClick={() => setShowTrashModal(true)}>
                      <button className="action-btn-circ trash" title="Cestino" style={{ pointerEvents: "none" }}><span className="icon">🗑️</span></button>
                    </DroppableContainer>
                  </div>
                </div>
              )}
            </div>
          </div>
          {!isMobile && (
            <div className="backlog-sidebar">
              <div className="backlog-header">
                <div className="left-group">
                  <h2 className="backlog-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    Attività 📋
                  </h2>
                  <button className="add-task-btn" onClick={() => setShowInput(true)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                  </button>
                  <DroppableContainer id="trash-zone" className="trash-drop-zone" title="Trascina qui per eliminare" onClick={() => setShowTrashModal(true)}>
                    <button className="action-btn-circ trash" title="Cestino">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                  </DroppableContainer>
                </div>
                {overdueTasks.length > 0 && renderOverdueBadge("overdue-badge-desktop")}
              </div>
              <div className="backlog-columns" onDoubleClick={(e) => { if (e.target.closest('.task-item, .inline-day-input-wrapper')) return; setShowInput(true); setNewTask(""); }}>
                {[0, 1, 2].map((colIdx) => (
                  <DroppableContainer key={`Backlog-col-${colIdx}`} className="activity-column" id={`Backlog-col-${colIdx}`}>
                    {colIdx === 0 && showInput && (
                      <div className="inline-day-input-wrapper" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                        <textarea spellCheck={false} className="inline-day-textarea" placeholder="Inserisci task..." value={newTask} autoFocus rows={2} onChange={(e) => { setNewTask(e.target.value); }} onBlur={() => handleAddTask()} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAddTask(); } if (e.key === 'Escape') { setShowInput(false); setNewTask(""); } }} />
                      </div>
                    )}
                    <SortableContext items={(columns[colIdx] || []).map(t => t.id || t.task)} strategy={verticalListSortingStrategy}>
                      {columns[colIdx].map((t) => (
                        <TaskItem key={t.id || t.task} task={t} toggleDone={() => toggleTaskDone("Backlog", t.id, t.text || t.task)} editTaskText={(newText) => editTaskText("Backlog", t.id, t.text || t.task, newText)} updateTask={(changes) => updateTaskPartial("Backlog", t.id || t.task, changes)} />
                      ))}
                    </SortableContext>
                  </DroppableContainer>
                ))}
              </div>
            </div>
          )}
        </div>
        <DragOverlay dropAnimation={null} zIndex={9999}>
          {activeTask ? (
            <div className="task-item-dragging-visual"><span>{activeTask.text || activeTask.task}</span></div>
          ) : null}
        </DragOverlay>
        {showTrashModal && (
          <div className="trash-modal-overlay" onClick={() => { setShowTrashModal(false); setShowEmptyTrashConfirm(false); }}>
            <div className="trash-modal-content" onClick={(e) => e.stopPropagation()}>
              <h2>Cestino 🗑️</h2>
              <div className="trash-items-list">
                {(tasks["Trash"] || []).map((t, idx) => (
                  <div key={t.id || idx} className="trash-item"><span>{t.text || t.task}</span><button className="restore-btn" onClick={() => restoreTask(t.id)}>Ripristina</button></div>
                ))}
              </div>
              {showEmptyTrashConfirm ? (
                <div className="empty-trash-confirm">
                  <span>Svuotare definitivamente?</span>
                  <div className="empty-trash-confirm-btns">
                    <button className="empty-trash-btn confirm-yes" onClick={emptyTrash}>Sì, svuota</button>
                    <button className="empty-trash-btn confirm-no" onClick={() => setShowEmptyTrashConfirm(false)}>Annulla</button>
                  </div>
                </div>
              ) : (
                <button className="empty-trash-btn" onClick={() => setShowEmptyTrashConfirm(true)}>Svuota</button>
              )}
            </div>
          </div>
        )}
        {showArchiveModal && (
          <div className={`archive-modal-overlay ${(isDraggingFromBacklog && hasMoved) ? 'is-dragging' : ''}`} onClick={() => setShowArchiveModal(false)}>
            <div className="archive-modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="archive-modal-header-row">
                <h2>Attività 📋</h2>
                <button className="archive-close-btn" onClick={() => setShowArchiveModal(false)}>✕</button>
              </div>
              <div className="backlog-columns mobile-archive-columns" onDoubleClick={(e) => { if (e.target.closest('.task-item, .inline-day-input-wrapper')) return; setShowInput(true); setNewTask(""); }}>
                {[0, 1, 2].map((colIdx) => (
                  <DroppableContainer key={`Backlog-col-${colIdx}`} className="activity-column" id={`Backlog-col-${colIdx}`} disabled={isDraggingFromBacklog && hasMoved}>
                    {colIdx === 0 && showInput && (
                      <div className="inline-day-input-wrapper" onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                        <textarea spellCheck={false} className="inline-day-textarea" placeholder="Inserisci task..." value={newTask} autoFocus rows={2} onChange={(e) => { setNewTask(e.target.value); }} onBlur={() => handleAddTask()} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAddTask(); } if (e.key === 'Escape') { setShowInput(false); setNewTask(""); } }} />
                      </div>
                    )}
                    <SortableContext items={(columns[colIdx] || []).map(t => t.id || t.task)} strategy={verticalListSortingStrategy}>
                      {columns[colIdx].map((t) => (
                        <TaskItem key={t.id || t.task} task={t} toggleDone={() => toggleTaskDone("Backlog", t.id, t.text || t.task)} editTaskText={(newText) => editTaskText("Backlog", t.id, t.text || t.task, newText)} updateTask={(changes) => updateTaskPartial("Backlog", t.id || t.task, changes)} />
                      ))}
                    </SortableContext>
                  </DroppableContainer>
                ))}
              </div>
            </div>
          </div>
        )}
        {showOverdueModal && (
          <div className="trash-modal-overlay" onClick={() => setShowOverdueModal(false)}>
            <div className="trash-modal-content overdue-modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="overdue-modal-header">
                <h2>Arretrati ⚠️</h2>
                <button type="button" className="overdue-close-btn" onClick={() => setShowOverdueModal(false)}>✕</button>
              </div>
              <div className="trash-items-list">
                {overdueTasks.length === 0 ? (
                  <p className="overdue-empty-text">Nessun task arretrato! 🎉</p>
                ) : (
                  overdueTasks.map((item, idx) => (
                    <div key={item.task.id || `${item.day}-${idx}`} className="overdue-item">
                      <div className="overdue-item-info">
                        <span className="overdue-item-day">
                          {item.day}{item.task.time ? ` · ⏰ ${item.task.time}` : ""}
                        </span>
                        <span className="overdue-item-text">{item.task.text || item.task.task}</span>
                      </div>
                      <div className="overdue-item-actions">
                        <button
                          type="button"
                          className="overdue-action-btn done"
                          onClick={() => toggleTaskDone(item.day, item.task.id, item.task.text || item.task.task)}
                          title="Segna come completato"
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          className="overdue-action-btn delete"
                          onClick={() => deleteTask(item.day, item.task.id, item.task.text || item.task.task)}
                          title="Elimina nel cestino"
                        >
                          ✕
                        </button>
                        <button
                          type="button"
                          className="overdue-action-btn go"
                          onClick={() => {
                            setWeekStart(item.date);
                            setShowOverdueModal(false);
                          }}
                          title="Apri questa settimana"
                          aria-label="Apri questa settimana"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </DndContext>
      {draggingEdge === 'left' && <div className="week-nav-toast active"><span>◀ Prec</span></div>}
      {draggingEdge === 'right' && <div className="week-nav-toast active"><span>Succ ▶</span></div>}
    </div>
  );
}

export default App;




