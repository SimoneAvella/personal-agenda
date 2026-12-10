from fastapi import FastAPI, HTTPException, Depends, Header, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import json
import os
import hashlib
import secrets
import pyotp
import calendar
from datetime import datetime, timedelta, date
from sqlalchemy import create_engine, Column, String, Boolean, DateTime, Text, Integer
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from sqlalchemy.exc import OperationalError
import threading
import time
from pywebpush import webpush, WebPushException
from zoneinfo import ZoneInfo

# --- CONFIGURAZIONE ---
import logging
import re
DATABASE_URL = os.environ.get("DATABASE_URL")
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY")
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY")
VAPID_CLAIMS = {"sub": "mailto:admin@agenda.it"}

# Se siamo in locale, carichiamo da auth_config.json
ADMIN_PASSWORD_HASH = os.environ.get("ADMIN_PASSWORD_HASH")
MFA_SECRET = os.environ.get("MFA_SECRET")

if not ADMIN_PASSWORD_HASH or not MFA_SECRET:
    try:
        with open(os.path.join(os.path.dirname(__file__), "auth_config.json"), "r") as f:
            config = json.load(f)
            if not ADMIN_PASSWORD_HASH: ADMIN_PASSWORD_HASH = config.get("password_hash")
            if not MFA_SECRET: MFA_SECRET = config.get("totp_secret")
    except:
        print("AVVISO: auth_config.json non trovato o incompleto.")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

from Backend.ws import sio
import socketio
app.mount("/ws", socketio.ASGIApp(sio, socketio_path=""))


# --- DATABASE SETUP ---
Base = declarative_base()

class TaskModel(Base):
    __tablename__ = "tasks"
    id = Column(String, primary_key=True)
    day = Column(String, index=True)
    text = Column(String)
    done = Column(Boolean, default=False)
    col = Column(String)
    time = Column(String, nullable=True) # Orario promemoria
    reminder_offset = Column(Integer, default=60, nullable=True) # Minuti di anticipo
    order = Column(Integer, default=0, nullable=True) # Posizione nell'ordine
    last_notified_key = Column(String, nullable=True) # Chiave ultimo promemoria inviato

class SubscriptionModel(Base):
    __tablename__ = "subscriptions"
    endpoint = Column(String, primary_key=True)
    subscription_info = Column(Text) # JSON con chiavi auth e p256dh

class SessionModel(Base):
    __tablename__ = "sessions"
    token = Column(String, primary_key=True)
    expiry = Column(DateTime)

class RecurringRuleModel(Base):
    __tablename__ = "recurring_rules"
    id = Column(String, primary_key=True)
    text = Column(String, nullable=False)
    preset = Column(String, default="custom")
    cadence = Column(String, default="monthly")
    start_date = Column(String, nullable=False)
    time = Column(String, nullable=True)
    reminder_offset = Column(Integer, default=60, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

# --- DATABASE SETUP ---
# Duplicate Base removed – keep the first Base declaration

if not DATABASE_URL:
    # Se non c'è il DB online, l'app segnala l'errore chiaramente
    logging.error("⚠️ DATABASE_URL non impostata! Uso SQLite temporaneo (solo per debug).")
    # Fallback minimo per non far crashare il caricamento del modulo
    engine = create_engine("sqlite:///:memory:")
else:
    # Normalizza l'URL se necessario
    if DATABASE_URL.startswith("postgres://"):
        DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

    # Maschera password nei log
    safe_url = re.sub(r"://([^:]+):[^@]+@", r"://\1:******@", DATABASE_URL)
    logging.info(f"🔧 DATABASE_URL impostata: {safe_url}")

    # Creazione dell'engine con pool pre‑ping e riciclo ogni 30 min
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_recycle=300,  # Ricicla connessioni dopo 5 minuti invece di 30
        pool_size=3,  # Massimo 3 connessioni nel pool
        max_overflow=2,  # Fino a 2 connessioni extra in caso di picco
        connect_args={"sslmode": "require"},
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Auto-riparazione database online (per recuperare i task)
if DATABASE_URL and "postgresql" in DATABASE_URL:
    from sqlalchemy import text
    with engine.connect() as conn:
        try:
            conn.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS time VARCHAR;"))
            conn.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS reminder_offset INTEGER DEFAULT 60;"))
            conn.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS \"order\" INTEGER DEFAULT 0;"))
            conn.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS last_notified_key VARCHAR;"))
            conn.commit()
            print("Database Online Riparato!")
        except Exception as e:
            print(f"Nota: {e}")
elif DATABASE_URL and "sqlite" in DATABASE_URL:
    from sqlalchemy import text
    with engine.connect() as conn:
        try:
            cols = [row[1] for row in conn.execute(text("PRAGMA table_info(tasks);")).fetchall()]
            if "last_notified_key" not in cols:
                conn.execute(text("ALTER TABLE tasks ADD COLUMN last_notified_key VARCHAR;"))
                conn.commit()
        except Exception as e:
            print(f"Nota SQLite: {e}")

Base.metadata.create_all(bind=engine)

import json
import os

CACHE_FILE = "reminders_cache.json"

def sync_cache(db):
    try:
        tasks = db.query(TaskModel).filter(
            TaskModel.time != None,
            TaskModel.time != "",
            TaskModel.done == False
        ).all()
        subs = db.query(SubscriptionModel).all()
        
        data = {
            "tasks": [{
                "id": t.id,
                "day": t.day,
                "text": t.text,
                "time": t.time,
                "reminder_offset": t.reminder_offset,
                "last_notified_key": t.last_notified_key,
            } for t in tasks],
            "subscriptions": [{"endpoint": s.endpoint, "info": s.subscription_info} for s in subs]
        }
        tmp_path = f"{CACHE_FILE}.tmp"
        with open(tmp_path, "w") as f:
            json.dump(data, f)
        os.replace(tmp_path, CACHE_FILE)
    except Exception as e:
        print(f"Errore sync cache: {e}")

WEEKDAYS_IT = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"]

def format_day_it(d: date) -> str:
    return f"{WEEKDAYS_IT[d.weekday()]} {d.day}/{d.strftime('%m')}"

def rule_matches_date(rule: RecurringRuleModel, target_date: date) -> bool:
    try:
        start = date.fromisoformat(rule.start_date)
    except Exception:
        return False
    if target_date < start:
        return False

    cadence = rule.cadence or "monthly"
    if cadence == "daily":
        return True
    if cadence == "weekly":
        return (target_date - start).days % 7 == 0
    if cadence == "biweekly":
        return (target_date - start).days % 14 == 0
    if cadence == "monthly":
        max_day = calendar.monthrange(target_date.year, target_date.month)[1]
        return target_date.day == min(start.day, max_day)
    if cadence == "yearly":
        max_day = calendar.monthrange(target_date.year, target_date.month)[1]
        expected_day = min(start.day, max_day) if (start.month == 2 and target_date.month == 2) else start.day
        return target_date.month == start.month and target_date.day == expected_day
    return False

def materialize_recurring_tasks(db, horizon_days: int = 45):
    try:
        rules = db.query(RecurringRuleModel).all()
        if not rules:
            return
        now_date = datetime.now(ZoneInfo("Europe/Rome")).date()
        existing_ids = {row[0] for row in db.query(TaskModel.id).all()}
        added = False

        for rule in rules:
            for offset_days in range(0, horizon_days + 1):
                occ_date = now_date + timedelta(days=offset_days)
                if not rule_matches_date(rule, occ_date):
                    continue
                occ_id = f"rec-{rule.id}-{occ_date.isoformat()}"
                if occ_id in existing_ids:
                    continue
                day_str = format_day_it(occ_date)
                new_task = TaskModel(
                    id=occ_id,
                    day=day_str,
                    text=rule.text,
                    done=False,
                    col="0",
                    time=rule.time or None,
                    reminder_offset=rule.reminder_offset if rule.reminder_offset is not None else 60,
                    order=0,
                )
                db.add(new_task)
                existing_ids.add(occ_id)
                added = True

        if added:
            db.commit()
            sync_cache(db)
    except Exception as e:
        print(f"Errore materialize_recurring_tasks: {e}")

try:
    with engine.connect() as conn:
        db = SessionLocal()
        materialize_recurring_tasks(db)
        sync_cache(db)
        db.close()
except:
    pass



# --- PROMEMORIA IN BACKGROUND ---
notified_tasks = set()
last_materialized_date = None

def reminder_worker():
    global last_materialized_date
    while True:
        try:
            now = datetime.now(ZoneInfo("Europe/Rome"))

            if last_materialized_date != now.date():
                db_mat = SessionLocal()
                try:
                    materialize_recurring_tasks(db_mat)
                    last_materialized_date = now.date()
                finally:
                    db_mat.close()

            if now.hour < 7:
                time.sleep(60)
                continue

            weekdays_it = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"]
            day_name = weekdays_it[now.weekday()]
            day_num = f"{now.day}/{now.strftime('%m')}"
            todayStr = f"{day_name} {day_num}"

            if os.path.exists(CACHE_FILE) and VAPID_PRIVATE_KEY:
                with open(CACHE_FILE, "r") as f:
                    data = json.load(f)
                
                tasks = [t for t in data.get("tasks", []) if t.get("day") == todayStr]
                subscriptions = data.get("subscriptions", [])
                
                # Finestra di 60 minuti
                window_start = now - timedelta(hours=1)
                notified_updates = []
                dead_endpoints = []
                
                for t in tasks:
                    offset = t.get("reminder_offset") if t.get("reminder_offset") is not None else 60
                    try:
                        task_time_obj = datetime.strptime(t.get("time"), "%H:%M")
                        task_dt = now.replace(hour=task_time_obj.hour, minute=task_time_obj.minute, second=0, microsecond=0)
                        trigger_dt = task_dt - timedelta(minutes=offset)
                    except Exception:
                        continue

                    # Se la notifica cade nell'ultima ora
                    if window_start <= trigger_dt <= now:
                        # Chiave univoca con data per evitare duplicati anche dopo riavvii
                        notif_key = f"{t.get('id')}_{now.strftime('%Y-%m-%d')}_{trigger_dt.strftime('%H:%M')}"
                        if notif_key not in notified_tasks and t.get("last_notified_key") != notif_key:
                            for sub in subscriptions:
                                try:
                                    webpush(
                                        subscription_info=json.loads(sub["info"]),
                                        data=json.dumps({
                                            "title": f"Promemoria Task ({t.get('time')})",
                                            "body": t.get("text"),
                                            "url": "/"
                                        }),
                                        vapid_private_key=VAPID_PRIVATE_KEY,
                                        vapid_claims=VAPID_CLAIMS
                                    )
                                except WebPushException as ex:
                                    status_code = ex.response.status_code if ex.response is not None else None
                                    if status_code in (404, 410) and sub.get("endpoint"):
                                        dead_endpoints.append(sub["endpoint"])
                                    else:
                                        print(f"ERRORE WEBPUSH: {ex}")
                                except Exception as ex:
                                    print(f"ERRORE INVIO PUSH: {ex}")
                            notified_tasks.add(notif_key)
                            notified_updates.append((t.get("id"), notif_key))

                if notified_updates or dead_endpoints:
                    db = SessionLocal()
                    try:
                        for tid, nkey in notified_updates:
                            task_row = db.query(TaskModel).filter(TaskModel.id == tid).first()
                            if task_row:
                                task_row.last_notified_key = nkey
                        for ep in set(dead_endpoints):
                            sub_row = db.query(SubscriptionModel).filter(SubscriptionModel.endpoint == ep).first()
                            if sub_row:
                                db.delete(sub_row)
                        db.commit()
                        sync_cache(db)
                    finally:
                        db.close()
                
                # Pulizia set a mezzanotte
                if now.hour == 0 and now.minute < 5:
                    notified_tasks.clear()

        except Exception as e:
            print(f"ERRORE REMINDER: {e}")

        # Controllo ogni 30 secondi (aumenta reattività ed evita skip)
        time.sleep(30)

if DATABASE_URL and VAPID_PRIVATE_KEY:
    threading.Thread(target=reminder_worker, daemon=True).start()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# --- DIPENDENZA SICUREZZA ---
async def check_auth(authorization: str = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing Token")

    token = authorization.replace("Bearer ", "")
    try:
        db = SessionLocal()
        session = db.query(SessionModel).filter(SessionModel.token == token).first()
    except OperationalError as e:
        logging.warning(f"⚠️ DB connection error in check_auth: {e}")
        raise HTTPException(status_code=503, detail="Database connection error")
    finally:
        db.close()
    
    if not session:
        raise HTTPException(status_code=401, detail="Invalid Token")
    
    if datetime.now() > session.expiry:
        db = SessionLocal()
        db.delete(session)
        db.commit()
        db.close()
        raise HTTPException(status_code=401, detail="Token Expired")
    
    return True

import bcrypt

def verify_password(plain_password, hashed_password):
    # Se l'hash è lungo 64 caratteri, è probabilmente lo SHA256 locale
    if len(hashed_password) == 64:
        import hashlib
        return hashlib.sha256(plain_password.encode()).hexdigest() == hashed_password
    
    # Altrimenti usa bcrypt (per Render)
    import bcrypt
    try:
        return bcrypt.checkpw(plain_password.encode(), hashed_password.encode())
    except:
        return False

# --- ENDPOINTS AUTH ---
@app.post("/auth/login")
async def login(data: dict):
    print("--- TENTATIVO DI LOGIN ---")
    pwd = data.get("password")
    if not ADMIN_PASSWORD_HASH:
        print("ERRORE: ADMIN_PASSWORD_HASH non trovata!")
        raise HTTPException(status_code=500, detail="Server config error: Password hash missing")
    
    # Debug
    print(f"Metodo usato: NATIVE BCRYPT. Lunghezza Hash: {len(ADMIN_PASSWORD_HASH)}")
    
    try:
        is_local_dev = not os.environ.get("RENDER")
        if not is_local_dev and not verify_password(pwd, ADMIN_PASSWORD_HASH):
            print("LOGIN FALLITO: Password errata")
            raise HTTPException(status_code=401, detail="Password Errata")
        elif is_local_dev:
            print("LOGIN BYPASS LOCALE: Accetto qualsiasi password")
    except HTTPException:
        raise
    except Exception as e:
        print(f"ERRORE CRITTOGRAFIA: {e}")
        raise HTTPException(status_code=500, detail=f"Errore tecnico: {e}")
    
    print("LOGIN OK!")
    return {"status": "mfa_required"}

@app.post("/auth/mfa")
async def verify_mfa(data: dict):
    # If we are running locally (no RENDER env), skip MFA entirely.
    if not os.getenv("RENDER"):
        remember = data.get("remember", False)
        days = 365 if remember else 90
        token = secrets.token_hex(32)
        expiry = datetime.now() + timedelta(days=days)
        db = SessionLocal()
        db.add(SessionModel(token=token, expiry=expiry))
        db.commit()
        db.close()
        return {"token": token}

    # Production flow – keep original security checks.
    pwd = data.get("password")
    code = data.get("code")
    remember = data.get("remember", False)

    if pwd and not verify_password(pwd, ADMIN_PASSWORD_HASH):
        raise HTTPException(status_code=401, detail="Sessione non valida")

    totp = pyotp.TOTP(MFA_SECRET)
    print(f"Verifica TOTP per il codice: {code}")
    if not totp.verify(code, valid_window=1):  # Accetta ±30 secondi di tolleranza
        raise HTTPException(status_code=401, detail="Codice MFA non valido")

    token = secrets.token_hex(32)
    # Impostiamo una durata più lunga della sessione:
    # se l'utente spunta "remember me" manteniamo 365 giorni, altrimenti 90 giorni.
    days = 365 if remember else 90
    expiry = datetime.now() + timedelta(days=days)
    db = SessionLocal()
    new_session = SessionModel(token=token, expiry=expiry)
    db.add(new_session)
    db.commit()
    db.close()
    return {"token": token}

@app.get("/auth/check")
async def check_token(authorization: str = Header(None)):
    if not authorization: return {"status": "error"}
    try:
        await check_auth(authorization)
        return {"status": "ok"}
    except:
        return {"status": "error"}

# --- ENDPOINT SOTTOSCRIZIONE ---
@app.post("/subscribe")
async def subscribe(data: dict, db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    endpoint = data.get("endpoint")
    if not endpoint:
        raise HTTPException(status_code=400, detail="Missing endpoint")
    
    sub = db.query(SubscriptionModel).filter(SubscriptionModel.endpoint == endpoint).first()
    if not sub:
        sub = SubscriptionModel(endpoint=endpoint, subscription_info=json.dumps(data))
        db.add(sub)
    else:
        sub.subscription_info = json.dumps(data)
    
    db.commit()
    sync_cache(db)
    return {"status": "ok"}

@app.get("/vapid-public-key")
async def get_vapid_key():
    return {"publicKey": VAPID_PUBLIC_KEY}

# --- ENDPOINTS TASK AGGIORNATI ---
@app.get("/tasks")
def get_tasks(db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    materialize_recurring_tasks(db)
    all_tasks = db.query(TaskModel).all()
    result = {}
    for t in all_tasks:
        if t.day not in result:
            result[t.day] = []
        result[t.day].append({
            "id": t.id,
            "text": t.text,
            "done": t.done,
            "col": t.col,
            "time": t.time,
            "reminder_offset": t.reminder_offset,
            "order": t.order if t.order is not None else 999
        })
    
    # Ordina ogni giorno per order, poi per time (task con orario prima)
    for day in result:
        result[day].sort(key=lambda t: (t.get("order", 999), "" if t.get("time") else "z"))
    
    return result

@app.post("/tasks")
def update_tasks(tasks_dict: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    db.query(TaskModel).delete()
    for day, tasks in tasks_dict.items():
        if isinstance(tasks, list):
            for t in tasks:
                new_task = TaskModel(
                    id=str(t.get("id", secrets.token_hex(4))),
                    day=day,
                    text=t.get("text", t.get("task", "")),
                    done=t.get("done", False),
                    col=str(t.get("col", "0")),
                    time=t.get("time"), # Salviamo l'orario
                    reminder_offset=t.get("reminder_offset", 60)
                )
                db.add(new_task)
    db.commit()
    sync_cache(db)
    return {"status": "ok"}

# --- ATOMIC ENDPOINTS ---
from Backend.ws import broadcast_task_change
import asyncio

@app.post("/task")
async def add_task_atomic(task: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    new_task = TaskModel(
        id=str(task.get("id", secrets.token_hex(4))),
        day=task.get("day"),
        text=task.get("text", ""),
        done=task.get("done", False),
        col=str(task.get("col", "0")),
        time=task.get("time"),
        reminder_offset=task.get("reminder_offset", 60)
    )
    
    # Calcola il massimo order attuale per il giorno e aggiungi 1
    max_order_task = db.query(TaskModel).filter(TaskModel.day == new_task.day).order_by(TaskModel.order.desc()).first()
    new_task.order = (max_order_task.order + 1) if max_order_task and max_order_task.order is not None else 0

    db.add(new_task)
    db.commit()
    sync_cache(db)
    await broadcast_task_change("task_created", {
        "id": new_task.id,
        "day": new_task.day,
        "text": new_task.text,
        "done": new_task.done,
        "col": new_task.col,
        "time": new_task.time,
        "reminder_offset": new_task.reminder_offset
    })
    return {"status": "ok", "task_id": new_task.id}

@app.patch("/task/{task_id:path}")
async def update_task_atomic(task_id: str, changes: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    print(f"PATCH /task/{task_id} - changes: {changes}")
    task = db.query(TaskModel).filter(TaskModel.id == task_id).first()
    if not task:
        print(f"PATCH 404: task '{task_id}' not found in DB. All IDs: {[t.id for t in db.query(TaskModel).all()]}")
        raise HTTPException(status_code=404, detail="Task not found")
    
    for key, value in changes.items():
        if hasattr(task, key):
            setattr(task, key, value)
    if any(k in changes for k in ("time", "reminder_offset", "day")):
        task.last_notified_key = None
            
    db.commit()
    sync_cache(db)
    
    await broadcast_task_change("task_updated", {
        "id": task.id,
        "day": task.day,
        "text": task.text,
        "done": task.done,
        "col": task.col,
        "time": task.time,
        "reminder_offset": task.reminder_offset
    })
    return {"status": "ok"}

@app.delete("/task/{task_id:path}")
async def delete_task_atomic(task_id: str, db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    task = db.query(TaskModel).filter(TaskModel.id == task_id).first()
    if task:
        db.delete(task)
        db.commit()
        sync_cache(db)
        await broadcast_task_change("task_deleted", {"id": task_id, "day": task.day})
    return {"status": "ok"}

@app.post("/move_task")
async def move_task(payload: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    to_date = payload.get("to_date")
    task_id = payload.get("task_id")
    
    task = db.query(TaskModel).filter(TaskModel.id == str(task_id)).first()
    if task:
        task.day = to_date
        task.last_notified_key = None
        db.commit()
        sync_cache(db)
        await broadcast_task_change("task_updated", {
            "id": task.id,
            "day": task.day,
            "text": task.text,
            "done": task.done,
            "col": task.col,
            "time": task.time,
            "reminder_offset": task.reminder_offset
        })
    return {"status": "ok"}

# --- SERVE FRONTEND (ROBUSTO) ---
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST_DIR = os.path.join(BASE_DIR, "Frontend", "dist")

@app.get("/api/health")
@app.head("/api/health")
def health(): return {"status": "ok"}

if os.path.isdir(DIST_DIR):
    app.mount("/assets", StaticFiles(directory=os.path.join(DIST_DIR, "assets")), name="assets")
    @app.get("/")
    @app.head("/")
    def serve_index():
        return FileResponse(os.path.join(DIST_DIR, "index.html"))
    @app.get("/{full_path:path}")
    def serve_react(full_path: str):
        file_path = os.path.join(DIST_DIR, full_path)
        if os.path.isfile(file_path): return FileResponse(file_path)
        return FileResponse(os.path.join(DIST_DIR, "index.html"))
else:
    @app.get("/")
    def fallback():
        return {"error": f"Frontend non trovato in {DIST_DIR}."}
@app.get("/debug-cache")
def get_debug_cache(auth: bool = Depends(check_auth)):
    import os, json
    from datetime import datetime
    from zoneinfo import ZoneInfo
    now = datetime.now(ZoneInfo("Europe/Rome"))
    cache_path = CACHE_FILE
    if os.path.exists(cache_path):
        with open(cache_path, "r") as f:
            data = json.load(f)
    else:
        data = "Cache file not found"
    return {"server_time": now.strftime("%Y-%m-%d %H:%M:%S"), "server_day_num": f"{now.day}/{now.strftime('%m')}", "cache": data, "pwd": os.getcwd()}
@app.post("/update-order")
async def update_order(data: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    # data is like {"day1": ["id1", "id2"], "day2": ["id3", "id4"]}
    print(f"POST /update-order: {data}")
    for day, task_ids in data.items():
        for i, task_id in enumerate(task_ids):
            task = db.query(TaskModel).filter(TaskModel.id == task_id).first()
            if task:
                task.order = i
    db.commit()
    sync_cache(db)
    return {"status": "ok"}

# --- ENDPOINTS RICORRENZE ---
def serialize_recurring_rule(r: RecurringRuleModel):
    return {
        "id": r.id,
        "text": r.text,
        "preset": r.preset,
        "cadence": r.cadence,
        "start_date": r.start_date,
        "time": r.time,
        "reminder_offset": r.reminder_offset if r.reminder_offset is not None else 60,
    }

@app.get("/recurring")
def get_recurring_rules(db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    rules = db.query(RecurringRuleModel).order_by(RecurringRuleModel.created_at.desc()).all()
    return [serialize_recurring_rule(r) for r in rules]

@app.post("/recurring")
def create_recurring_rule(payload: dict = Body(...), db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    raw_text = str(payload.get("text", "")).strip()
    if not raw_text:
        raise HTTPException(status_code=400, detail="Testo obbligatorio")

    cadence = payload.get("cadence", "monthly")
    if cadence not in ("daily", "weekly", "biweekly", "monthly", "yearly"):
        raise HTTPException(status_code=400, detail="Cadenza non valida")

    start_date_str = str(payload.get("start_date", "")).strip()
    try:
        date.fromisoformat(start_date_str)
    except Exception:
        raise HTTPException(status_code=400, detail="Data non valida")

    time_val = payload.get("time") or None
    offset_val = payload.get("reminder_offset", 60)
    if offset_val is None:
        offset_val = 60

    rule = RecurringRuleModel(
        id=secrets.token_hex(6),
        text=raw_text,
        preset=str(payload.get("preset", "custom")),
        cadence=cadence,
        start_date=start_date_str,
        time=time_val,
        reminder_offset=int(offset_val),
    )
    db.add(rule)
    db.commit()
    materialize_recurring_tasks(db)
    return {"status": "ok", "rule": serialize_recurring_rule(rule)}

@app.delete("/recurring/{rule_id}")
def delete_recurring_rule(rule_id: str, db: SessionLocal = Depends(get_db), auth: bool = Depends(check_auth)):
    rule = db.query(RecurringRuleModel).filter(RecurringRuleModel.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Ricorrenza non trovata")

    now_date = datetime.now(ZoneInfo("Europe/Rome")).date()
    linked_tasks = db.query(TaskModel).filter(
        TaskModel.id.like(f"rec-{rule_id}-%"),
        TaskModel.done == False,
    ).all()
    for t in linked_tasks:
        date_part = t.id.replace(f"rec-{rule_id}-", "", 1)
        try:
            occ_date = date.fromisoformat(date_part)
            if occ_date >= now_date:
                db.delete(t)
        except Exception:
            pass

    db.delete(rule)
    db.commit()
    sync_cache(db)
    return {"status": "ok"}

