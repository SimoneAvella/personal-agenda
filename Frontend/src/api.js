import axios from "axios";
import { io } from "socket.io-client";

// Determina se siamo in sviluppo o produzione
export const API_BASE_URL = "https://mia-agenda.onrender.com";
export const BASE_URL = import.meta.env.DEV ? API_BASE_URL : "";

// Configura axios per includere il token se presente
const api = axios.create({
  baseURL: BASE_URL
});

api.interceptors.request.use(config => {
  const token = localStorage.getItem("agenda_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function loginStep1(password) {
  const res = await api.post(`/auth/login`, { password });
  return res.data;
}

export async function loginStep2(password, code, remember) {
  const res = await api.post(`/auth/mfa`, { password, code, remember });
  if (res.data.token) {
    localStorage.setItem("agenda_token", res.data.token);
  }
  return res.data;
}

export async function checkAuth() {
  const token = localStorage.getItem("agenda_token");
  if (!token) return false;

  const maxRetries = 30; // 30 tentativi ≈ 2.5‑3 minuti
  const retryDelay = 5000; // 5 secondi tra i tentativi

  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await api.get(`/auth/check`, { timeout: 8000 });
      return res.data.status === "ok";
    } catch (e) {
      const status = e.response?.status;

      // 401 = token davvero scaduto o non valido → esci
      if (status === 401) {
        console.warn("Token non valido o scaduto. Logout.");
        return false;
      }

      // 503 = DB temporaneamente non disponibile (Render si sveglia) → riprova
      // Qualsiasi altro errore di rete/timeout → riprova
      if (i < maxRetries - 1) {
        console.log(`Server in risveglio... (${i + 1}/${maxRetries})`);
        await new Promise(r => setTimeout(r, retryDelay));
        continue;
      }
      return false;
    }
  }
  return false;
}

export function logout() {
  localStorage.removeItem("agenda_token");
}

export async function getTasks() {
  const res = await api.get(`/tasks?t=${Date.now()}`, { timeout: 15000 });
  return res.data;
}

const RETRY_DELAYS_MS = [1000, 2000, 3000, 5000, 8000];
const taskWriteChains = new Map();
const saveListeners = new Set();
let pendingWriteCount = 0;
let writeGeneration = 0;
let lastSaveError = null;

function notifySaveListeners() {
  const snapshot = {
    pendingCount: pendingWriteCount,
    lastError: lastSaveError,
  };
  saveListeners.forEach((listener) => listener(snapshot));
}

export function subscribeSaveStatus(listener) {
  saveListeners.add(listener);
  listener({ pendingCount: pendingWriteCount, lastError: lastSaveError });
  return () => saveListeners.delete(listener);
}

export function clearSaveError() {
  lastSaveError = null;
  notifySaveListeners();
}

export function hasPendingWrites() {
  return pendingWriteCount > 0;
}

export function getWriteGeneration() {
  return writeGeneration;
}

export async function waitForPendingWrites() {
  while (taskWriteChains.size > 0) {
    await Promise.allSettled(Array.from(taskWriteChains.values()));
  }
}

function isRetryableError(err) {
  const status = err?.response?.status;
  // Retry network errors, timeouts, and 5xx (e.g. Render waking up)
  return !status || status >= 500 || status === 408 || status === 429;
}

async function withRetry(fn) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === RETRY_DELAYS_MS.length || !isRetryableError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
  throw lastErr;
}

function runTrackedWrite(fn) {
  pendingWriteCount += 1;
  writeGeneration += 1;
  lastSaveError = null;
  notifySaveListeners();

  return withRetry(fn)
    .catch((err) => {
      const status = err?.response?.status;
      lastSaveError =
        status === 401
          ? "Sessione scaduta: aggiorna la pagina per accedere di nuovo."
          : "Salvataggio non riuscito: controlla la connessione.";
      throw err;
    })
    .finally(() => {
      pendingWriteCount = Math.max(0, pendingWriteCount - 1);
      notifySaveListeners();
    });
}

function enqueueTaskWrite(taskId, fn) {
  const key = String(taskId);
  const previous = taskWriteChains.get(key) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => runTrackedWrite(fn));

  const tail = next.finally(() => {
    if (taskWriteChains.get(key) === tail) {
      taskWriteChains.delete(key);
    }
  });
  taskWriteChains.set(key, tail);
  return next;
}

export async function updateTasks(tasks) {
  return runTrackedWrite(async () => {
    const res = await api.post(`/tasks`, tasks, { timeout: 15000 });
    return res.data;
  });
}

export async function moveTaskAPI(from_date, to_date, task_id) {
  return enqueueTaskWrite(task_id, async () => {
    const res = await api.post(
      `/move_task`,
      { from_date, to_date, task_id },
      { timeout: 15000 }
    );
    return res.data;
  });
}

export async function addTask(task) {
  return enqueueTaskWrite(task.id, async () => {
    const res = await api.post(`/task`, task, { timeout: 15000 });
    return res.data;
  });
}

export async function patchTask(id, changes) {
  return enqueueTaskWrite(id, async () => {
    const res = await api.patch(`/task/${encodeURIComponent(id)}`, changes, { timeout: 15000 });
    return res.data;
  });
}

export async function deleteTask(id) {
  return enqueueTaskWrite(id, async () => {
    const res = await api.delete(`/task/${encodeURIComponent(id)}`, { timeout: 15000 });
    return res.data;
  });
}

export async function updateOrder(orderMap) {
  return runTrackedWrite(async () => {
    await waitForPendingWrites();
    const res = await api.post(`/update-order`, orderMap, { timeout: 15000 });
    return res.data;
  });
}

export function initSocket(onTaskCreated, onTaskUpdated, onTaskDeleted) {
  const token = localStorage.getItem("agenda_token");
  if (!token) return null;

  const socket = io(`${API_BASE_URL}`, {
    path: "/ws/socket.io",
    auth: { token },
    transports: ["websocket"]
  });

  socket.on("connect", () => console.log("🔗 WS connected"));
  socket.on("disconnect", () => console.log("❌ WS disconnected"));

  socket.on("task_created", payload => {
    if (onTaskCreated) onTaskCreated(payload);
  });
  
  socket.on("task_updated", payload => {
    if (onTaskUpdated) onTaskUpdated(payload);
  });
  
  socket.on("task_deleted", payload => {
    if (onTaskDeleted) onTaskDeleted(payload);
  });

  return socket;
}