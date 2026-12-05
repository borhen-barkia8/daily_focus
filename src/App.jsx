import { useEffect, useMemo, useRef, useState } from 'react'

/* ---------- utils ---------- */
const uid = () => `id_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const isoFrom = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parseIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }
const formatLong = (iso) => {
  const d = parseIso(iso)
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December']
  return `${days[d.getDay()]}, ${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}
const formatShort = (iso) => {
  const d = parseIso(iso)
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}
const fmtTime = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))

const PROMPTS = [
  'What is one small thing that went well today?',
  'What did you learn about yourself today?',
  'What are you grateful for right now?',
  'What felt heavy today, and what helped?',
  'What is one thing you want to remember from today?',
  'Who made your day a little better?',
  'What would make tomorrow feel easier?',
  'What did you do today that took courage?',
  'What is something simple that brought you comfort?',
  'If today had a title, what would it be?',
]
const MOODS = [
  { id: 'calm', emoji: '😌', label: 'Calm' },
  { id: 'good', emoji: '🙂', label: 'Good' },
  { id: 'grateful', emoji: '😊', label: 'Grateful' },
  { id: 'tired', emoji: '😴', label: 'Tired' },
  { id: 'hard', emoji: '😕', label: 'Hard' },
]
const HABIT_COLORS = ['#4F7A5A', '#C96B4F', '#5B7FA6', '#C49A4C', '#7A6A9A']
const DURATIONS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 } // legacy fallback

const defaultPlan = () => ([
  { id: uid(), type: 'work', minutes: 25 },
  { id: uid(), type: 'break', minutes: 5 },
  { id: uid(), type: 'work', minutes: 25 },
  { id: uid(), type: 'break', minutes: 5 },
  { id: uid(), type: 'work', minutes: 25 },
  { id: uid(), type: 'break', minutes: 5 },
  { id: uid(), type: 'work', minutes: 25 },
  { id: uid(), type: 'break', minutes: 15 },
])

function normalizePomo(raw) {
  const base = { mode: 'focus', remaining: 25 * 60, totalSeconds: 25 * 60, round: 0, sessionsToday: 0, lastDate: todayIso(), activeTaskId: null, plan: null, planIndex: 0 }
  const p = raw ? { ...base, ...raw } : { ...base }
  if (p.lastDate !== todayIso()) { p.lastDate = todayIso(); p.sessionsToday = 0; p.round = 0 }
  if (!Array.isArray(p.plan) || p.plan.length === 0) {
    p.plan = defaultPlan()
    p.planIndex = 0
  } else {
    p.plan = p.plan.map((s) => ({
      id: s.id || uid(),
      type: s.type === 'break' ? 'break' : 'work',
      minutes: clamp(Number(s.minutes) || 1, 1, 180),
    }))
    p.planIndex = clamp(Number(p.planIndex) || 0, 0, p.plan.length - 1)
  }
  const seg = p.plan[p.planIndex]
  p.mode = seg.type === 'work' ? 'focus' : 'break'
  p.totalSeconds = seg.minutes * 60
  p.remaining = clamp(Number(p.remaining) || p.totalSeconds, 0, p.totalSeconds)
  if (p.remaining === 0) p.remaining = p.totalSeconds
  return p
}

function load(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback } catch { return fallback }
}
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)) }

const API_STATE = '/api/state'
async function apiGetState() {
  try {
    const r = await fetch(API_STATE, { cache: 'no-store' })
    if (!r.ok) return null
    const data = await r.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    return data
  } catch { return null }
}
async function apiPutState(state) {
  try {
    await fetch(API_STATE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) })
  } catch { /* offline / dev without backend */ }
}

function defaultHabits() {
  const t = todayIso()
  const y = isoFrom(new Date(Date.now() - 86400000))
  const d2 = isoFrom(new Date(Date.now() - 86400000 * 2))
  return [
    { id: uid(), name: 'Drink 8 glasses of water', category: 'health', color: '#5B7FA6', createdAt: t, completions: [d2, y] },
    { id: uid(), name: 'Read for 20 minutes', category: 'mind', color: '#7A6A9A', createdAt: t, completions: [y] },
    { id: uid(), name: 'Go for a walk', category: 'health', color: '#4F7A5A', createdAt: t, completions: [d2, y, t] },
  ]
}
function defaultTasks() {
  const t = todayIso()
  return [
    { id: uid(), text: 'Plan the day', done: false, date: t, scheduledTime: '09:00', pomodoros: 0, completedAt: null },
    { id: uid(), text: 'Deep work session', done: false, date: t, scheduledTime: '10:00', pomodoros: 0, completedAt: null },
  ]
}
function normalizeTask(t) {
  return {
    id: t.id || uid(),
    text: t.text || '',
    done: !!t.done,
    date: t.date || todayIso(),
    scheduledTime: t.scheduledTime || null,
    pomodoros: typeof t.pomodoros === 'number' ? t.pomodoros : 0,
    completedAt: typeof t.completedAt === 'number' ? t.completedAt : null,
  }
}

function habitStreak(habit) {
  const today = todayIso()
  let cursor = new Date()
  if (!habit.completions.includes(today)) cursor = new Date(Date.now() - 86400000)
  let count = 0
  while (habit.completions.includes(isoFrom(cursor))) {
    count++
    cursor = new Date(cursor.getTime() - 86400000)
  }
  return count
}

/* ---------- app ---------- */
export default function App() {
  const [theme, setTheme] = useState(() => {
    const saved = load('daily_focus_theme', null)
    if (saved === 'light' || saved === 'dark') return saved
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  const [tab, setTab] = useState('habits')
  const [habits, setHabits] = useState(() => load('streak_habits_v1', null) || defaultHabits())
  const [tasks, setTasks] = useState(() => {
    const raw = load('focus_tasks_v1', null)
    if (!raw) return defaultTasks()
    const list = Array.isArray(raw) ? raw : (raw.tasks || [])
    return list.map(normalizeTask)
  })
  const [journal, setJournal] = useState(() => {
    const raw = load('micro_journal_v1', null)
    return raw?.entries || []
  })
  const [promptIndex, setPromptIndex] = useState(() => {
    const raw = load('micro_journal_v1', null)
    return typeof raw?.promptIndex === 'number' ? raw.promptIndex : 0
  })
  const [pomo, setPomo] = useState(() => normalizePomo(load('focus_pomo_v1', null)))
  const [running, setRunning] = useState(false)
  const [planDate, setPlanDate] = useState(todayIso())
  const [journalDraftTaskId, setJournalDraftTaskId] = useState(null)
  const [hydrated, setHydrated] = useState(false)
  const skipNextPersist = useRef(true)
  const tickRef = useRef(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    save('daily_focus_theme', theme)
  }, [theme])

  // hydrate from server state (docker volume) if available
  useEffect(() => {
    (async () => {
      const remote = await apiGetState()
      const hasRemote = remote && typeof remote === 'object' && Object.keys(remote).length > 0
      if (hasRemote) {
        skipNextPersist.current = true
        if (remote.daily_focus_theme === 'light' || remote.daily_focus_theme === 'dark') setTheme(remote.daily_focus_theme)
        if (Array.isArray(remote.streak_habits_v1)) setHabits(remote.streak_habits_v1)
        if (remote.focus_tasks_v1) {
          const list = Array.isArray(remote.focus_tasks_v1) ? remote.focus_tasks_v1 : (remote.focus_tasks_v1.tasks || [])
          if (Array.isArray(list)) setTasks(list.map(normalizeTask))
        }
        if (remote.micro_journal_v1) {
          if (Array.isArray(remote.micro_journal_v1.entries)) setJournal(remote.micro_journal_v1.entries)
          if (typeof remote.micro_journal_v1.promptIndex === 'number') setPromptIndex(remote.micro_journal_v1.promptIndex)
        }
        if (remote.focus_pomo_v1) setPomo(normalizePomo(remote.focus_pomo_v1))
      } else {
        // no server data (fresh volume or no backend) - push local state on first persist
        skipNextPersist.current = false
      }
      setHydrated(true)
    })()
  }, [])

  // persist (localStorage + server file for Docker volume persistence)
  useEffect(() => {
    if (!hydrated) return
    const state = {
      daily_focus_theme: theme,
      streak_habits_v1: habits,
      focus_tasks_v1: { tasks },
      micro_journal_v1: { entries: journal, promptIndex },
      focus_pomo_v1: pomo,
    }
    save('daily_focus_theme', theme)
    save('streak_habits_v1', habits)
    save('focus_tasks_v1', { tasks })
    save('micro_journal_v1', { entries: journal, promptIndex })
    save('focus_pomo_v1', pomo)
    if (skipNextPersist.current) { skipNextPersist.current = false; return }
    apiPutState(state)
  }, [hydrated, theme, habits, tasks, journal, promptIndex, pomo])

  // ticker
  useEffect(() => {
    if (!running) return
    tickRef.current = setInterval(() => {
      setPomo((p) => (p.remaining <= 1 ? { ...p, remaining: 0 } : { ...p, remaining: p.remaining - 1 }))
    }, 1000)
    return () => { clearInterval(tickRef.current); tickRef.current = null }
  }, [running])

  useEffect(() => {
    if (!running || pomo.remaining !== 0) return
    // auto-advance to next segment and keep running for the same task
    const plan = Array.isArray(pomo.plan) && pomo.plan.length ? pomo.plan : defaultPlan()
    const idx = clamp(Number(pomo.planIndex) || 0, 0, plan.length - 1)
    const seg = plan[idx]
    if (seg.type === 'work' && pomo.activeTaskId) {
      const taskId = pomo.activeTaskId
      setTasks((prev) => prev.map((t) => t.id === taskId ? { ...t, pomodoros: (t.pomodoros || 0) + 1 } : t))
    }
    setPomo((p) => {
      if (p.remaining !== 0) return p
      const plan2 = Array.isArray(p.plan) && p.plan.length ? p.plan : defaultPlan()
      const idx2 = clamp(Number(p.planIndex) || 0, 0, plan2.length - 1)
      const seg2 = plan2[idx2]
      let sessionsToday = p.sessionsToday || 0
      let round = p.round || 0
      if (seg2.type === 'work') { sessionsToday += 1; round += 1 }
      const nextIndex = (idx2 + 1) % plan2.length
      const next = plan2[nextIndex]
      return { ...p, plan: plan2, planIndex: nextIndex, mode: next.type === 'work' ? 'focus' : 'break', totalSeconds: next.minutes * 60, remaining: next.minutes * 60, sessionsToday, round }
    })
  }, [pomo.remaining, running]) // eslint-disable-line

  function stopTicker() { clearInterval(tickRef.current); tickRef.current = null; setRunning(false) }

  function selectSegment(index) {
    stopTicker()
    setPomo((p) => {
      const plan = p.plan && p.plan.length ? p.plan : defaultPlan()
      const i = clamp(index, 0, plan.length - 1)
      const seg = plan[i]
      return { ...p, plan, planIndex: i, mode: seg.type === 'work' ? 'focus' : 'break', totalSeconds: seg.minutes * 60, remaining: seg.minutes * 60 }
    })
  }
  function toggleTimer() {
    if (running) { stopTicker(); return }
    setRunning(true)
  }
  function resetTimer() {
    stopTicker()
    setPomo((p) => {
      const plan = p.plan && p.plan.length ? p.plan : defaultPlan()
      const seg = plan[clamp(p.planIndex || 0, 0, plan.length - 1)]
      return { ...p, plan, remaining: seg.minutes * 60, totalSeconds: seg.minutes * 60, mode: seg.type === 'work' ? 'focus' : 'break' }
    })
  }
  function skipTimer() {
    stopTicker()
    setPomo((p) => {
      const plan = p.plan && p.plan.length ? p.plan : defaultPlan()
      const nextIndex = ((p.planIndex || 0) + 1) % plan.length
      const next = plan[nextIndex]
      return { ...p, plan, planIndex: nextIndex, mode: next.type === 'work' ? 'focus' : 'break', totalSeconds: next.minutes * 60, remaining: next.minutes * 60 }
    })
  }
  function updatePlanSegment(id, patch) {
    setPomo((p) => {
      const plan = (p.plan && p.plan.length ? p.plan : defaultPlan()).map((s) => s.id === id ? { ...s, ...patch } : s)
      const normalized = plan.map((s) => ({ ...s, minutes: clamp(Number(s.minutes) || 1, 1, 180), type: s.type === 'break' ? 'break' : 'work' }))
      const idx = clamp(p.planIndex || 0, 0, normalized.length - 1)
      const seg = normalized[idx]
      const activeChanged = seg.id === id
      return {
        ...p,
        plan: normalized,
        planIndex: idx,
        mode: seg.type === 'work' ? 'focus' : 'break',
        totalSeconds: seg.minutes * 60,
        remaining: activeChanged && !running ? seg.minutes * 60 : clamp(p.remaining, 1, seg.minutes * 60),
      }
    })
  }
  function addPlanSegment(type) {
    setPomo((p) => {
      const plan = [...(p.plan && p.plan.length ? p.plan : defaultPlan()), { id: uid(), type, minutes: type === 'work' ? 25 : 5 }]
      return { ...p, plan }
    })
  }
  function removePlanSegment(id) {
    stopTicker()
    setPomo((p) => {
      let plan = (p.plan || []).filter((s) => s.id !== id)
      if (plan.length === 0) plan = defaultPlan()
      const idx = clamp(p.planIndex || 0, 0, plan.length - 1)
      const seg = plan[idx]
      return { ...p, plan, planIndex: idx, mode: seg.type === 'work' ? 'focus' : 'break', totalSeconds: seg.minutes * 60, remaining: seg.minutes * 60 }
    })
  }

  /* task actions */
  function addTask(text, { date, scheduledTime } = {}) {
    const t = { id: uid(), text, done: false, date: date || planDate, scheduledTime: scheduledTime || null, pomodoros: 0, completedAt: null }
    setTasks((prev) => [...prev, t])
  }
  function toggleTask(id) {
    setTasks((prev) => prev.map((t) => t.id === id ? { ...t, done: !t.done, completedAt: !t.done ? Date.now() : null } : t))
  }
  function deleteTask(id) {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    setPomo((p) => p.activeTaskId === id ? { ...p, activeTaskId: null } : p)
    if (journalDraftTaskId === id) setJournalDraftTaskId(null)
  }
  function clearDoneTasks() {
    const removed = new Set(tasks.filter((t) => t.done).map((t) => t.id))
    setTasks((prev) => prev.filter((t) => !t.done))
    setPomo((p) => removed.has(p.activeTaskId) ? { ...p, activeTaskId: null } : p)
  }
  function selectActiveTask(id) { setPomo((p) => ({ ...p, activeTaskId: id })) }
  function focusTask(id) { setPomo((p) => ({ ...p, activeTaskId: id })); setTab('pomodoro') }
  function reflectOnTask(id) { setJournalDraftTaskId(id); setTab('journal') }

  /* habit actions */
  function toggleHabit(id) {
    const t = todayIso()
    setHabits((prev) => prev.map((h) => {
      if (h.id !== id) return h
      const has = h.completions.includes(t)
      return { ...h, completions: has ? h.completions.filter((d) => d !== t) : [...h.completions, t] }
    }))
  }
  function addHabit(name, category, color) {
    setHabits((prev) => [{ id: uid(), name, category, color, createdAt: todayIso(), completions: [] }, ...prev])
  }
  function deleteHabit(id) { setHabits((prev) => prev.filter((h) => h.id !== id)) }

  /* journal actions */
  function addJournalEntry(text, mood, taskId) {
    const task = taskId ? tasks.find((t) => t.id === taskId) : null
    const entry = {
      id: uid(),
      date: todayIso(),
      text,
      mood,
      prompt: task ? `How did "${task.text}" go? What did you learn?` : PROMPTS[promptIndex % PROMPTS.length],
      createdAt: Date.now(),
      taskId: task ? task.id : null,
      taskTitle: task ? task.text : null,
    }
    setJournal((prev) => [...prev, entry])
    setPromptIndex((i) => (i + 1) % PROMPTS.length)
    setJournalDraftTaskId(null)
  }
  function deleteJournalEntry(id) { setJournal((prev) => prev.filter((e) => e.id !== id)) }
  function nextPrompt() { setPromptIndex((i) => (i + 1) % PROMPTS.length) }

  /* derived */
  const todayTasks = useMemo(() => {
    return tasks.filter((t) => t.date === todayIso()).sort((a, b) => (a.scheduledTime || '99:99').localeCompare(b.scheduledTime || '99:99') || a.text.localeCompare(b.text))
  }, [tasks])
  const activeTask = tasks.find((t) => t.id === pomo.activeTaskId) || null
  const nextTask = todayTasks.find((t) => !t.done) || null
  const habitPct = habits.length === 0 ? 0 : Math.round((habits.filter((h) => h.completions.includes(todayIso())).length / habits.length) * 100)
  const journalStreak = useMemo(() => {
    if (journal.length === 0) return 0
    const days = new Set(journal.map((e) => e.date))
    let d = new Date()
    let iso = isoFrom(d)
    if (!days.has(iso)) { d = new Date(d.getTime() - 86400000); iso = isoFrom(d); if (!days.has(iso)) return 0 }
    let n = 0
    while (days.has(iso)) { n++; d = new Date(d.getTime() - 86400000); iso = isoFrom(d) }
    return n
  }, [journal])

  return (
    <div className="app">
      <Sidebar
        tab={tab} setTab={setTab}
        habitPct={habitPct} sessions={pomo.sessionsToday} journalStreak={journalStreak}
        nextTask={nextTask} activeTask={activeTask}
        theme={theme} setTheme={setTheme}
      />
      <main className="main">
        {tab === 'habits' && (
          <HabitsView
            habits={habits} onToggle={toggleHabit} onAdd={addHabit} onDelete={deleteHabit}
            todayTasks={todayTasks} onGoFocus={() => setTab('pomodoro')} onGoJournal={() => setTab('journal')}
            onFocusTask={focusTask} onToggleTask={toggleTask}
            onAddTask={(text) => addTask(text, { date: todayIso(), scheduledTime: null })}
          />
        )}
        {tab === 'pomodoro' && (
          <PomodoroView
            pomo={pomo} running={running} tasks={tasks} planDate={planDate} activeTask={activeTask}
            onToggle={toggleTimer} onReset={resetTimer} onSkip={skipTimer}
            onAddTask={addTask} onToggleTask={toggleTask} onDeleteTask={deleteTask} onClearDone={clearDoneTasks}
            onSelectTask={selectActiveTask} onDateChanged={setPlanDate} onReflectTask={reflectOnTask}
            onSelectSegment={selectSegment} onUpdateSegment={updatePlanSegment} onAddSegment={addPlanSegment} onRemoveSegment={removePlanSegment}
          />
        )}
        {tab === 'journal' && (
          <JournalView
            entries={journal} prompt={PROMPTS[promptIndex % PROMPTS.length]} streak={journalStreak}
            onSave={addJournalEntry} onNewPrompt={nextPrompt} onDelete={deleteJournalEntry}
            tasks={tasks} initialTaskId={journalDraftTaskId}
          />
        )}
      </main>
    </div>
  )
}

/* ---------- sidebar ---------- */
function Icon({ name }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }
  if (name === 'clock') return <svg {...common}><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>
  if (name === 'habits') return <svg {...common}><circle cx="12" cy="12" r="8"/><path d="m9 12 2 2 4-5"/></svg>
  if (name === 'timer') return <svg {...common}><circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 1"/><path d="M10 3h4"/></svg>
  if (name === 'journal') return <svg {...common}><path d="M6 4h9a2 2 0 0 1 2 2v13l-2-1-2 1-2-1-2 1-2-1-2 1V6a2 2 0 0 1 2-2Z"/><path d="M9 8h5M9 12h4"/></svg>
  if (name === 'play') return <svg {...common}><path d="m8 6 9 6-9 6Z" fill="currentColor" stroke="none"/></svg>
  if (name === 'pause') return <svg {...common}><path d="M8 6h2v12H8zM14 6h2v12h-2z" fill="currentColor" stroke="none"/></svg>
  if (name === 'plus') return <svg {...common}><path d="M12 5v14M5 12h14"/></svg>
  if (name === 'trash') return <svg {...common}><path d="M6 7h12l-1 12H7L6 7Z"/><path d="M9 7V5h6v2M4 7h16"/></svg>
  if (name === 'cal') return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
  if (name === 'focus') return <svg {...common}><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
  if (name === 'check') return <svg {...common} strokeWidth={2.2}><path d="m5 12 4 4 10-9"/></svg>
  if (name === 'x') return <svg {...common}><path d="M6 6l12 12M18 6 6 18"/></svg>
  if (name === 'edit') return <svg {...common}><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m12 6 4 4"/></svg>
  if (name === 'sun') return <svg {...common}><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2.5 12H5M19 12h2.5M4.2 19.8 6 18M18 6l1.8-1.8"/></svg>
  if (name === 'moon') return <svg {...common}><path d="M14.5 3.5a8 8 0 1 0 6 13.2A7 7 0 0 1 14.5 3.5Z"/></svg>
  return null
}

function Sidebar({ tab, setTab, habitPct, sessions, journalStreak, nextTask, activeTask, theme, setTheme }) {
  const focusItem = activeTask || nextTask
  return (
    <aside className="sidebar">
      <div className="brand-row">
        <div className="brand">
          <div className="brand-mark"><Icon name="clock" /></div>
          <div>
            <div className="brand-name">daily focus</div>
            <div className="brand-tag">Plan. Focus. Reflect.</div>
          </div>
        </div>
        <button className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </div>

      <nav className="nav">
        <button className={`nav-item ${tab === 'habits' ? 'active' : ''}`} onClick={() => setTab('habits')}>
          <span className="nav-icon"><Icon name="habits" /></span> Today
        </button>
        <button className={`nav-item ${tab === 'pomodoro' ? 'active' : ''}`} onClick={() => setTab('pomodoro')}>
          <span className="nav-icon"><Icon name="timer" /></span> Pomodoro
        </button>
        <button className={`nav-item ${tab === 'journal' ? 'active' : ''}`} onClick={() => setTab('journal')}>
          <span className="nav-icon"><Icon name="journal" /></span> Journal
        </button>
      </nav>

      <div className="side-stats">
        <div>
          <div className="stat-label">Habits today</div>
          <div className="stat-value">{habitPct}%</div>
          <div className="progress-track"><div className="progress-fill" style={{ width: `${habitPct}%` }} /></div>
        </div>
        <div>
          <div className="stat-label">Focus sessions</div>
          <div className="stat-value">{sessions}</div>
        </div>
        <div>
          <div className="stat-label">Journal streak</div>
          <div className="stat-value">{journalStreak} days</div>
        </div>
        <button className="now-card" onClick={() => setTab('pomodoro')}>
          <span className="now-label">{activeTask ? 'FOCUSING ON' : 'UP NEXT'}</span>
          <span className="now-title">{focusItem ? focusItem.text : 'Plan a task for today'}</span>
          {focusItem?.scheduledTime && <span className="now-time">{focusItem.scheduledTime}</span>}
        </button>
        <div className="side-date">{formatLong(todayIso())}</div>
      </div>
    </aside>
  )
}

/* ---------- habits view ---------- */
function HabitsView({ habits, onToggle, onAdd, onDelete, todayTasks, onGoFocus, onGoJournal, onFocusTask, onToggleTask, onAddTask }) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('health')
  const [color, setColor] = useState(HABIT_COLORS[0])
  const [adding, setAdding] = useState(false)
  const [planText, setPlanText] = useState('')
  const t = todayIso()

  const doneCount = habits.filter((h) => h.completions.includes(t)).length
  const pct = habits.length ? Math.round((doneCount / habits.length) * 100) : 0

  function submitHabit(e) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    onAdd(n, category, color)
    setName('')
    setAdding(false)
  }
  function submitPlan(e) {
    e.preventDefault()
    const v = planText.trim()
    if (!v) return
    onAddTask(v)
    setPlanText('')
  }

  // week strip
  const now = new Date()
  const monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d })
  const dayNames = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
  const tasksDone = todayTasks.filter((x) => x.done).length

  return (
    <div className="stack">
      <div className="view-header">
        <div>
          <span className="eyebrow">Daily rhythm</span>
          <h1 className="view-title">Today</h1>
          <p className="view-sub">Your plan and habits in one place.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setAdding((v) => !v)}><Icon name="plus" /> New habit</button>
      </div>

      <div className="card card-pad">
        <div style={{display:'flex', justifyContent:'space-between', gap:16, alignItems:'flex-start', flexWrap:'wrap'}}>
          <div>
            <h2 className="card-title">Today's checklist</h2>
            <p className="card-sub">{tasksDone + doneCount} of {todayTasks.length + habits.length} done · plan tasks, then your habits</p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onGoFocus}><Icon name="timer" /> Open Pomodoro</button>
        </div>

        <div className="section-block">
          <div className="section-head">
            <span className="section-kicker">Plan for today</span>
            <span className="section-count">{tasksDone}/{todayTasks.length}</span>
          </div>
          <form className="inline-add" onSubmit={submitPlan}>
            <input className="input" value={planText} onChange={(e) => setPlanText(e.target.value)} placeholder="Add a task for today..." />
            <button type="submit" className="add-btn" aria-label="Add task"><Icon name="plus" /></button>
          </form>
          {todayTasks.length === 0 ? (
            <div className="empty-inline">No tasks yet. Add one here or plan times in Pomodoro.</div>
          ) : (
            <div>
              {todayTasks.map((task) => (
                <div className="plan-row" key={task.id}>
                  <button className={`checkbox ${task.done ? 'checked' : ''}`} onClick={() => onToggleTask(task.id)} aria-label="Toggle task">
                    {task.done && <Icon name="check" />}
                  </button>
                  <span className={`plan-time ${!task.scheduledTime ? 'empty' : ''} ${task.done ? 'done' : ''}`}>{task.scheduledTime || '--:--'}</span>
                  <span className={`plan-name ${task.done ? 'done' : ''}`}>{task.text}</span>
                  {task.pomodoros > 0 && <span className="plan-pomo">🍅 {task.pomodoros}</span>}
                  <button className="link-btn" onClick={() => onFocusTask(task.id)}>Focus</button>
                </div>
              ))}
            </div>
          )}
          {todayTasks.length > 0 && tasksDone === todayTasks.length && (
            <div style={{marginTop:12, display:'flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
              <span style={{color:'var(--sage)', fontWeight:600, fontSize:14}}>All tasks done. Capture what you learned.</span>
              <button className="btn btn-soft btn-sm" onClick={onGoJournal}>Reflect in Journal</button>
            </div>
          )}
        </div>

        <div className="section-divider" />

        <div className="section-block">
          <div className="section-head">
            <span className="section-kicker">Habits</span>
            <span className="section-count">{doneCount}/{habits.length} · {pct}%</span>
          </div>

          {adding && (
            <form onSubmit={submitHabit} style={{marginTop:12, marginBottom:8, padding:16, background:'var(--surface-alt)', border:'1px solid var(--line-light)', borderRadius:12}}>
              <label className="field-label" htmlFor="habit-name">Habit name</label>
              <input id="habit-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Read for 20 minutes" maxLength={50} autoFocus />
              <div style={{display:'flex', gap:12, marginTop:12, flexWrap:'wrap'}}>
                <div style={{flex:'1 1 180px'}}>
                  <label className="field-label" htmlFor="habit-cat">Category</label>
                  <select id="habit-cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {['health','mind','work','creative','life'].map((c) => <option key={c} value={c}>{c[0].toUpperCase()+c.slice(1)}</option>)}
                  </select>
                </div>
                <div>
                  <span className="field-label">Color</span>
                  <div style={{display:'flex', gap:8, paddingTop:4}}>
                    {HABIT_COLORS.map((c) => (
                      <button type="button" key={c} onClick={() => setColor(c)} aria-label={c}
                        style={{width:30, height:30, borderRadius:999, background:c, border: color===c ? '2px solid var(--ink)' : '2px solid transparent', boxShadow: color===c ? 'inset 0 0 0 2px var(--surface)' : 'none'}} />
                    ))}
                  </div>
                </div>
              </div>
              <div style={{display:'flex', gap:10, marginTop:14}}>
                <button type="submit" className="btn btn-primary btn-sm">Save habit</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </form>
          )}

          {habits.length === 0 ? (
            <div className="empty-inline">No habits yet. Add one small habit you can do every day.</div>
          ) : habits.map((h) => {
            const done = h.completions.includes(t)
            const streak = habitStreak(h)
            return (
              <div className="habit-row" key={h.id}>
                <button className={`check ${done ? 'done' : ''}`} style={done ? {background: h.color} : {}} onClick={() => onToggle(h.id)} aria-label="Toggle habit">
                  {done && <Icon name="check" />}
                </button>
                <div className="habit-info">
                  <div className={`habit-name ${done ? 'done' : ''}`}>{h.name}</div>
                  <div className="habit-meta">{h.category} · {done ? 'Done today' : 'Not done yet'}</div>
                </div>
                <div className="streak-badge">
                  <span className="streak-num">{streak > 0 ? `🔥 ${streak}` : `· ${streak}`}</span>
                  <span className="streak-label">streak</span>
                </div>
                <button className="btn-icon btn-danger" onClick={() => onDelete(h.id)} aria-label="Delete habit"><Icon name="trash" /></button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="card card-pad">
        <div style={{display:'flex', justifyContent:'space-between', gap:12, alignItems:'center', flexWrap:'wrap'}}>
          <h2 className="card-title">This week</h2>
          <span className="card-sub" style={{marginTop:0}}>{formatShort(isoFrom(days[0]))} – {formatShort(isoFrom(days[6]))}</span>
        </div>
        <div className="week-strip">
          {days.map((d, i) => {
            const iso = isoFrom(d)
            const isToday = iso === t
            const done = habits.filter((h) => h.completions.includes(iso)).length
            const total = habits.length
            const dots = total === 0 ? 1 : Math.min(total, 5)
            return (
              <div className={`week-day ${isToday ? 'today' : ''}`} key={iso}>
                <span className="week-day-name">{dayNames[i]}</span>
                <span className="week-day-num">{d.getDate()}</span>
                <div className="week-dots">
                  {Array.from({ length: dots }).map((_, j) => <span key={j} className={`dot ${j < done ? 'filled' : ''}`} />)}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ---------- pomodoro view ---------- */
function PomodoroView({
  pomo, running, tasks, planDate, activeTask,
  onToggle, onReset, onSkip,
  onAddTask, onToggleTask, onDeleteTask, onClearDone,
  onSelectTask, onDateChanged, onReflectTask,
  onSelectSegment, onUpdateSegment, onAddSegment, onRemoveSegment,
}) {
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  const dayTasks = useMemo(() => {
    return tasks.filter((t) => t.date === planDate).sort((a, b) => (a.scheduledTime || '99:99').localeCompare(b.scheduledTime || '99:99') || a.text.localeCompare(b.text))
  }, [tasks, planDate])
  const done = dayTasks.filter((t) => t.done).length
  const total = pomo.totalSeconds || 1
  const progress = 1 - pomo.remaining / total
  const r = 120
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - clamp(progress, 0, 1))
  const plan = pomo.plan && pomo.plan.length ? pomo.plan : []
  const current = plan[pomo.planIndex] || { type: 'work', minutes: 25 }
  const isWork = current.type === 'work'
  const modeLabel = isWork ? 'Focus time' : 'Break time'
  const sub = running
    ? (isWork ? 'Stay with it.' : 'Breathe and rest.')
    : (isWork ? 'Time to do deep work' : 'Step away for a moment')

  function submit(e) {
    e.preventDefault()
    const v = text.trim()
    if (!v) return
    onAddTask(v, { date: planDate, scheduledTime: time || null })
    setText('')
    setTime('')
  }

  return (
    <div className="stack">
      <div className="view-header">
        <div>
          <span className="eyebrow">Plan & focus</span>
          <h1 className="view-title">Pomodoro</h1>
          <p className="view-sub">Schedule tasks, focus with your custom timer, then reflect.</p>
        </div>
        <div className="pill">{pomo.sessionsToday} session{pomo.sessionsToday === 1 ? '' : 's'} today</div>
      </div>

      <div className="pomo-layout">
        <div className="card timer-card">
          <div className="focus-banner">
            <span style={{color: activeTask ? 'var(--sage)' : 'var(--ink-faint)', display:'flex'}}><Icon name="focus" /></span>
            <div style={{minWidth:0, flex:1}}>
              <span className="focus-banner-label">FOCUSING ON</span>
              <span className={`focus-banner-title ${activeTask ? '' : 'muted'}`}>{activeTask ? activeTask.text : 'Pick a task from your plan'}</span>
            </div>
            {activeTask?.scheduledTime && <span className="focus-banner-time">{activeTask.scheduledTime}</span>}
            {activeTask && <button className="btn-icon" onClick={() => onSelectTask(null)} aria-label="Clear focus"><Icon name="x" /></button>}
          </div>

          <div className="timer-wrap">
            <svg className="timer-svg" width="260" height="260" viewBox="0 0 260 260">
              <circle className="timer-track" cx="130" cy="130" r={r} />
              <circle className={`timer-progress ${isWork ? 'focus' : 'short'}`} cx="130" cy="130" r={r}
                strokeDasharray={circ} strokeDashoffset={offset} />
            </svg>
            <div className="timer-center">
              <div className="timer-mode">{modeLabel}</div>
              <div className="timer-time">{fmtTime(pomo.remaining)}</div>
              <div className="timer-sub">{sub}</div>
            </div>
          </div>

          <div className="timer-controls">
            <button className="btn btn-ghost" onClick={onReset}>Reset</button>
            <button className="btn btn-primary" onClick={onToggle}>
              <Icon name={running ? 'pause' : 'play'} /> {running ? 'Pause' : (pomo.remaining < pomo.totalSeconds ? 'Resume' : 'Start')}
            </button>
            <button className="btn btn-ghost" onClick={onSkip}>Skip</button>
          </div>

          <div className="plan-builder">
            <div className="plan-builder-head">
              <div>
                <div className="section-kicker">Timer plan</div>
                <div className="plan-builder-sub">Build your own sequence. It auto-advances for the same task.</div>
              </div>
              <div className="plan-builder-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => onAddSegment('work')}>+ Work</button>
                <button className="btn btn-ghost btn-sm" onClick={() => onAddSegment('break')}>+ Break</button>
              </div>
            </div>
            <div className="segment-list">
              {plan.map((seg, i) => {
                const active = i === pomo.planIndex
                return (
                  <div className={`segment-row ${active ? 'active' : ''}`} key={seg.id}>
                    <button className="segment-pick" onClick={() => onSelectSegment(i)} aria-label={`Select segment ${i + 1}`}>
                      <span className={`segment-dot ${seg.type}`}>{i + 1}</span>
                    </button>
                    <select className="input segment-type" value={seg.type} onChange={(e) => onUpdateSegment(seg.id, { type: e.target.value })} disabled={running && active}>
                      <option value="work">Work</option>
                      <option value="break">Break</option>
                    </select>
                    <div className="segment-minutes">
                      <input className="input segment-min-input" type="number" min="1" max="180" value={seg.minutes}
                        onChange={(e) => onUpdateSegment(seg.id, { minutes: clamp(Number(e.target.value) || 1, 1, 180) })} />
                      <span className="segment-min-label">min</span>
                    </div>
                    {active && <span className="segment-current">{running ? 'running' : 'current'}</span>}
                    <button className="btn-icon btn-danger" onClick={() => onRemoveSegment(seg.id)} aria-label="Remove segment" disabled={plan.length <= 1}>
                      <Icon name="x" />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="card card-pad">
          <div style={{display:'flex', justifyContent:'space-between', gap:12, alignItems:'flex-start', flexWrap:'wrap'}}>
            <div>
              <h2 className="card-title">Plan for the day</h2>
              <p className="card-sub">{done} / {dayTasks.length} done</p>
            </div>
            <label className="date-chip" title="Pick a day">
              <Icon name="cal" />
              <span>{planDate === todayIso() ? 'Today' : formatShort(planDate)}</span>
              <input type="date" value={planDate} onChange={(e) => e.target.value && onDateChanged(e.target.value)} />
            </label>
          </div>

          <form className="add-task-row" onSubmit={submit}>
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task..." />
            <input className="time-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
            <button type="submit" className="add-btn" aria-label="Add task"><Icon name="plus" /></button>
          </form>

          {dayTasks.length === 0 ? (
            <div style={{padding:'28px 8px', textAlign:'center', color:'var(--ink-muted)', fontSize:14, lineHeight:1.7}}>
              No tasks planned for this day.<br />Add one with a time to build your schedule.
            </div>
          ) : (
            <div style={{marginTop:10}}>
              {dayTasks.map((t) => {
                const active = activeTask?.id === t.id
                return (
                  <div className={`task-row ${active ? 'active' : ''}`} key={t.id}>
                    <div className="task-check">
                      <button className={`checkbox ${t.done ? 'checked' : ''}`} onClick={() => onToggleTask(t.id)} aria-label="Toggle task">
                        {t.done && <Icon name="check" />}
                      </button>
                    </div>
                    <div className={`task-time ${t.done ? 'done' : (!t.scheduledTime ? 'empty' : '')}`}>{t.scheduledTime || '--:--'}</div>
                    <div className="task-body">
                      <div className={`task-title ${t.done ? 'done' : ''}`}>{t.text}</div>
                      <div className="task-meta">
                        {t.pomodoros > 0 && <span>🍅 {t.pomodoros}</span>}
                        <span className={t.done ? 'on' : (active ? 'on' : '')}>{t.done ? 'Done' : (active ? 'Focusing now' : 'Planned')}</span>
                      </div>
                    </div>
                    <div className="task-actions">
                      {!t.done && (
                        <button className="btn-icon" onClick={() => onSelectTask(t.id)} aria-label="Focus on this" title="Focus on this" style={active ? {color:'var(--sage)'} : {}}>
                          <Icon name="focus" />
                        </button>
                      )}
                      {t.done && (
                        <button className="btn-icon" onClick={() => onReflectTask(t.id)} aria-label="Reflect on this" title="Reflect on this" style={{color:'var(--plum)'}}>
                          <Icon name="edit" />
                        </button>
                      )}
                      <button className="btn-icon btn-danger" onClick={() => onDeleteTask(t.id)} aria-label="Delete task"><Icon name="x" /></button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div style={{marginTop:12, textAlign:'right'}}>
            <button className="link-btn" style={{color:'var(--ink-muted)'}} onClick={onClearDone}>Clear completed</button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- journal view ---------- */
function JournalView({ entries, prompt, streak, onSave, onNewPrompt, onDelete, tasks, initialTaskId }) {
  const [text, setText] = useState('')
  const [mood, setMood] = useState('')
  const [msg, setMsg] = useState('')
  const [selectedTaskId, setSelectedTaskId] = useState(initialTaskId || '')

  useEffect(() => { if (initialTaskId) setSelectedTaskId(initialTaskId) }, [initialTaskId])

  const todayTasks = useMemo(() => {
    return tasks.filter((t) => t.date === todayIso()).sort((a, b) => (a.scheduledTime || '99:99').localeCompare(b.scheduledTime || '99:99'))
  }, [tasks])
  const doneCount = todayTasks.filter((t) => t.done).length
  const total = todayTasks.length
  const pct = total === 0 ? 0 : Math.round((doneCount / total) * 100)
  const pomoCount = todayTasks.reduce((s, t) => s + (t.pomodoros || 0), 0)
  const selectedTask = todayTasks.find((t) => t.id === selectedTaskId) || null
  const promptText = selectedTask
    ? `How did "${selectedTask.text}" go? Did you finish it in time? What did you learn?`
    : prompt

  const list = useMemo(() => {
    return [...entries].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0))
  }, [entries])

  function submit(e) {
    e.preventDefault()
    const v = text.trim()
    if (!v) { setMsg('Write a few lines first.'); return }
    onSave(v, mood, selectedTaskId || null)
    setText('')
    setMood('')
    setSelectedTaskId('')
    setMsg('Saved.')
    setTimeout(() => setMsg(''), 2000)
  }

  return (
    <div className="stack">
      <div className="view-header">
        <div>
          <span className="eyebrow">Daily reflection</span>
          <h1 className="view-title">Journal</h1>
          <p className="view-sub">Reflect on what you did and what you learned.</p>
        </div>
        <div style={{color:'var(--ink-muted)', fontSize:14}}>{formatLong(todayIso())}</div>
      </div>

      <div className="card card-pad">
        <div style={{display:'flex', justifyContent:'space-between', gap:16, alignItems:'flex-start', flexWrap:'wrap'}}>
          <div>
            <h2 className="card-title">Today's outcome</h2>
            <p className="card-sub">{doneCount}/{total} tasks · {pomoCount} pomodoros</p>
          </div>
          <span className="pill pill-sage">{pct}% complete</span>
        </div>
        <div className="progress-track" style={{marginTop:12, height:7}}>
          <div className="progress-fill" style={{width: `${total === 0 ? 0 : (doneCount/total)*100}%`}} />
        </div>
        {total === 0 ? (
          <p className="card-sub" style={{marginTop:10}}>No tasks planned today. Plan tasks in Pomodoro to connect your day.</p>
        ) : (
          <div style={{display:'flex', gap:8, flexWrap:'wrap', marginTop:14}}>
            {todayTasks.map((t) => (
              <span key={t.id} className={`pill ${t.done ? 'pill-sage' : 'pill-terra'}`}>
                {t.done ? '✓' : '○'} {t.text}{t.scheduledTime ? ` (${t.scheduledTime})` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="journal-layout">
        <div className="card card-pad">
          <div style={{display:'flex', justifyContent:'space-between', gap:12, alignItems:'center', flexWrap:'wrap'}}>
            <h2 className="card-title" style={{fontSize:16}}>Reflection</h2>
            {selectedTask ? (
              <button className="link-btn" onClick={() => setSelectedTaskId('')}>Clear task</button>
            ) : (
              <button className="link-btn" onClick={onNewPrompt}>New prompt</button>
            )}
          </div>

          <div style={{marginTop:14}}>
            <label className="field-label" htmlFor="reflect-task">Reflect on (optional)</label>
            <select id="reflect-task" className="input" value={selectedTaskId} onChange={(e) => setSelectedTaskId(e.target.value)}>
              <option value="">General reflection</option>
              {todayTasks.map((t) => <option key={t.id} value={t.id}>{t.done ? '✓ ' : ''}{t.text}</option>)}
            </select>
          </div>

          <p className="prompt-text">{promptText}</p>
          <div className="divider" />

          <span className="field-label">How are you feeling?</span>
          <div className="mood-row">
            {MOODS.map((m) => (
              <button key={m.id} type="button" className={`mood-btn ${mood === m.id ? 'selected' : ''}`}
                onClick={() => setMood(m.id)} aria-label={m.label} title={m.label}>
                <span className="mood-emoji">{m.emoji}</span>
              </button>
            ))}
          </div>

          <form onSubmit={submit} style={{marginTop:18}}>
            <label className="field-label" htmlFor="reflection">Your reflection</label>
            <textarea id="reflection" className="input" value={text} onChange={(e) => setText(e.target.value)}
              maxLength={500} placeholder="What went well? What got in the way? What did you learn?" />
            <div style={{display:'flex', justifyContent:'space-between', gap:12, marginTop:6, alignItems:'center', flexWrap:'wrap'}}>
              <span style={{fontSize:12, color:'var(--ink-faint)'}}>{text.length}/500</span>
              <span style={{fontSize:13, color:'var(--sage)'}}>{msg}</span>
            </div>
            <div style={{marginTop:12}}>
              <button type="submit" className="btn btn-primary">Save reflection</button>
            </div>
          </form>
        </div>

        <div className="card card-pad">
          <div style={{display:'flex', justifyContent:'space-between', gap:16, alignItems:'flex-start'}}>
            <h2 className="card-title">Past reflections</h2>
            <div style={{textAlign:'right'}}>
              <div style={{fontSize:30, fontWeight:700, color:'var(--sage)', lineHeight:1}}>{streak}</div>
              <div style={{fontSize:12, color:'var(--ink-muted)', marginTop:4}}>day streak</div>
            </div>
          </div>

          {list.length === 0 ? (
            <p style={{color:'var(--ink-muted)', padding:'24px 0'}}>No entries yet. Your reflections will appear here.</p>
          ) : (
            <div style={{marginTop:8}}>
              {list.map((e) => (
                <article className="entry" key={e.id}>
                  <div className="entry-head">
                    <span className="entry-date">{formatShort(e.date)}</span>
                    <span className="entry-mood">{(MOODS.find((m) => m.id === e.mood) || {}).emoji || ''}</span>
                  </div>
                  {e.taskTitle && <span className="entry-task">Task: {e.taskTitle}</span>}
                  {e.prompt && <p className="entry-prompt">"{e.prompt}"</p>}
                  <p className="entry-text">{e.text}</p>
                  <div style={{textAlign:'right', marginTop:6}}>
                    <button className="link-btn" style={{color:'var(--ink-muted)'}} onClick={() => onDelete(e.id)}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
