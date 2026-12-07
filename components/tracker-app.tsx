"use client";

import type { User } from "@supabase/supabase-js";
import { del, get, set } from "idb-keyval";
import { Clapperboard, LayoutDashboard, Menu, NotebookPen, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import NotesApp from "@/components/notes-app";
import { supabase } from "@/lib/supabase";
import {
  createTracker,
  parseTracker,
  parseTrackerSnapshot,
  type TrackerData,
  type TrackerSnapshot,
} from "@/lib/tracker";

const STORAGE_KEY = "opt-tracker-v1";
const userStorageKey = (id: string) => `opt-tracker-user-${id}-v1`;

type CloudTrackerRow = {
  data: unknown;
  updated_at: string;
};

export default function TrackerApp() {
  const [data, setData] = useState<TrackerData>(() => createTracker());
  const [updatedAt, setUpdatedAt] = useState(() => new Date(0).toISOString());
  const dataRef = useRef(data);
  const updatedAtRef = useRef(updatedAt);
  const userRef = useRef<User | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [syncState, setSyncState] = useState<"local" | "syncing" | "synced" | "error">("local");
  const syncBusy = useRef(false);
  const syncAgain = useRef(false);
  const syncTimer = useRef<number | undefined>(undefined);
  const [showNotes, setShowNotes] = useState(false);
  const [accountRequest, setAccountRequest] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const synchronize = useCallback(async (account: User) => {
    if (!supabase || userRef.current?.id !== account.id) return;
    if (syncBusy.current) {
      syncAgain.current = true;
      return;
    }
    syncBusy.current = true;
    try {
      do {
        syncAgain.current = false;
        setSyncState("syncing");
        const local: TrackerSnapshot = {
          data: dataRef.current,
          updatedAt: updatedAtRef.current,
        };
        const { data: cloudData, error } = await supabase
          .from("trackers")
          .select("data,updated_at")
          .eq("user_id", account.id)
          .maybeSingle();
        if (error) throw error;
        if (userRef.current?.id !== account.id) return;

        const row = cloudData as CloudTrackerRow | null;
        const remoteData = row ? parseTracker(row.data) : null;
        let next = local;
        if (remoteData && row && row.updated_at > local.updatedAt) {
          next = { data: remoteData, updatedAt: row.updated_at };
        } else if (!remoteData || !row || local.updatedAt > row.updated_at) {
          const nextUpdatedAt =
            local.updatedAt === new Date(0).toISOString()
              ? new Date().toISOString()
              : local.updatedAt;
          const { error: writeError } = await supabase.from("trackers").upsert({
            user_id: account.id,
            data: local.data,
            updated_at: nextUpdatedAt,
          });
          if (writeError) throw writeError;
          next = { data: local.data, updatedAt: nextUpdatedAt };
        }

        if (userRef.current?.id !== account.id) return;
        dataRef.current = next.data;
        updatedAtRef.current = next.updatedAt;
        setData(next.data);
        setUpdatedAt(next.updatedAt);
        await set(userStorageKey(account.id), next);
        await del(STORAGE_KEY);
        setSyncState("synced");
      } while (syncAgain.current);
    } catch {
      setSyncState("error");
    } finally {
      syncBusy.current = false;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    userRef.current = user;
    setReady(false);
    setStorageError(false);
    setSyncState(user ? "syncing" : "local");
    Promise.all([
      get<unknown>(STORAGE_KEY),
      user ? get<unknown>(userStorageKey(user.id)) : Promise.resolve(undefined),
    ])
      .then(([guestValue, userValue]) => {
        if (!alive) return;
        const guest = parseTrackerSnapshot(guestValue);
        const saved = parseTrackerSnapshot(userValue);
        const snapshot = user
          ? saved && guest
            ? saved.updatedAt >= guest.updatedAt
              ? saved
              : guest
            : (saved ?? guest)
          : guest;
        const next: TrackerSnapshot = snapshot ?? {
          data: createTracker(),
          updatedAt: new Date(0).toISOString(),
        };
        dataRef.current = next.data;
        updatedAtRef.current = next.updatedAt;
        setData(next.data);
        setUpdatedAt(next.updatedAt);
        if (user) void synchronize(user);
      })
      .catch(() => {
        if (alive) setStorageError(true);
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [user, synchronize]);

  useEffect(() => {
    if (!ready || storageError) return;
    const timer = window.setTimeout(() => {
      const snapshot = { data, updatedAt };
      set(user ? userStorageKey(user.id) : STORAGE_KEY, snapshot).catch(() =>
        setStorageError(true),
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [data, ready, storageError, updatedAt, user]);

  useEffect(() => {
    dataRef.current = data;
    updatedAtRef.current = updatedAt;
    if (!ready || !user) return;
    setSyncState("syncing");
    window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => void synchronize(user), 700);
    return () => window.clearTimeout(syncTimer.current);
  }, [data, ready, synchronize, updatedAt, user]);

  useEffect(() => {
    if (!user) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void synchronize(user);
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user, synchronize]);

  useEffect(() => {
    const readTab = () => setShowNotes(new URLSearchParams(location.search).get("tab") === "notes");
    readTab();
    window.addEventListener("popstate", readTab);
    return () => window.removeEventListener("popstate", readTab);
  }, []);

  function openTab(notes: boolean, showAccount = false) {
    if (showAccount) setAccountRequest((request) => request + 1);
    if (notes !== showNotes) window.history.pushState(null, "", notes ? "/?tab=notes" : "/");
    setShowNotes(notes);
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`} id="sidebar">
        <div className="sidebar-top">
          <a className="brand" href="/">
            <span>
              OPT<span className="brand-dot">.</span>
            </span>
            <span className="brand-label">/ TRACKER</span>
          </a>
          <button
            type="button"
            className="icon-button mobile-close"
            aria-label="Закрыть меню"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Навигация OPT" className="side-nav">
          <button
            type="button"
            className="nav-link"
            aria-current={!showNotes ? "page" : undefined}
            onClick={() => openTab(false)}
          >
            <LayoutDashboard size={18} /> Обзор
          </button>
          <button
            type="button"
            className="nav-link"
            aria-current={showNotes ? "page" : undefined}
            onClick={() => openTab(true)}
          >
            <NotebookPen size={18} /> Мои заметки
          </button>
          <a className="nav-link" href="/scripts/">
            <Clapperboard size={18} /> Сценарии
          </a>
        </nav>
        <button
          type="button"
          className="sidebar-bottom"
          onClick={() => openTab(true, true)}
          title={user?.email ?? "Открыть вход в аккаунт"}
        >
          <span className={`sidebar-dot ${syncState === "error" ? "sync-error" : ""}`} />
          {user
            ? syncState === "syncing"
              ? "Трекер синхронизируется"
              : syncState === "error"
                ? "Ошибка синхронизации"
                : "Трекер в облаке"
            : "Войти для синхронизации"}
        </button>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          className="mobile-overlay open"
          aria-label="Закрыть меню"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="workspace">
        <header className="topbar">
          <button
            type="button"
            className="icon-button menu-button"
            aria-label="Открыть меню"
            aria-controls="sidebar"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            <Menu size={21} />
          </button>
          <span className="breadcrumb">OPT / {showNotes ? "Мои заметки" : "Обзор"}</span>
        </header>

        <main className="content">
          {showNotes ? (
            <NotesApp user={user} accountRequest={accountRequest} />
          ) : (
            <h1 className="page-title">Обзор</h1>
          )}
        </main>
      </div>
    </div>
  );
}
