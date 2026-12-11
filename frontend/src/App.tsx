import { useEffect, useMemo, useState, type FormEvent } from "react";
import api from "./api/client";
import AuthGate, { type TaskFlowUser } from "./components/AuthGate";
import ActivityPanel from "./components/ActivityPanel";
import CalendarPanel from "./components/CalendarPanel";
import type { TaskRecord, TaskStatus } from "./types";
import { Activity, ArrowDownUp, Bell, CalendarDays, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Command, Download, Filter, LayoutDashboard, ListTodo, LogOut, Menu, MoreHorizontal, Plus, Search, Settings2, Sparkles, Target, X, Zap, Clock3 } from "lucide-react";

type Status = "To do" | "In progress" | "In review" | "Completed";
type Priority = "Urgent" | "High" | "Medium" | "Low";
type Task = { id: string; title: string; description: string; labels: string[]; dueDate: string | null; project: string; status: Status; priority: Priority; due: string; tag: string; assignee: string; checked: boolean };
const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My tasks", icon: ListTodo },
  { label: "Calendar", icon: CalendarDays },
  { label: "Activity", icon: Activity }
];

function Dashboard({ user, onLogout }: { user: TaskFlowUser; onLogout: () => Promise<void> }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    api.get<{ data: TaskRecord[] }>("/tasks", { params: { limit: 100 } })
      .then(response => setTasks(response.data.data.map(task => toDashboardTask(task, user.name))))
      .catch(error => flash(error instanceof Error ? error.message : "Could not load your tasks."));
  }, []);
  const [activeNav, setActiveNav] = useState("Overview");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [activeNav]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All tasks");
  const [showCreate, setShowCreate] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [dark, setDark] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newLabels, setNewLabels] = useState("");
  const [newPriority, setNewPriority] = useState<Priority>("Medium");
  const [newDue, setNewDue] = useState(() => dateInputValue(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [notice, setNotice] = useState("");

  const visibleTasks = useMemo(() => tasks.filter(task => {
    const matchesQuery = [task.title, task.description, task.project, task.tag, task.labels.join(" ")].join(" ").toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "All tasks" || task.status === filter;
    const matchesNav = true;
    return matchesQuery && matchesFilter && matchesNav;
  }), [tasks, query, filter]);
  const projects = useMemo(() => {
    const groups = new Map<string, { total: number; done: number }>();
    tasks.forEach(task => {
      const label = task.tag || "General";
      const current = groups.get(label) ?? { total: 0, done: 0 };
      current.total += 1;
      if (task.status === "Completed") current.done += 1;
      groups.set(label, current);
    });
    const colors = ["purple", "orange", "green", "blue"];
    return Array.from(groups.entries()).map(([name, values], index) => ({ name, color: colors[index % colors.length], done: Math.round(values.done / values.total * 100), total: `${values.total} task${values.total === 1 ? "" : "s"}` }));
  }, [tasks]);
  const todayLabel = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase();
  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";
  const completed = tasks.filter(task => task.status === "Completed").length;
  const inProgress = tasks.filter(task => task.status === "In progress").length;
  const todayValue = dateInputValue(new Date());
  const overdue = tasks.filter(task => task.dueDate && dateInputValue(new Date(task.dueDate)) < todayValue && task.status !== "Completed").length;
  const completion = tasks.length ? Math.round(completed / tasks.length * 100) : 0;

  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  }
  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const dueDate = newDue ? new Date(`${newDue}T12:00:00`).toISOString() : null;
    const payload = { title, description: newDescription.trim(), priority: newPriority.toLowerCase(), dueDate, labels: newLabels.split(",").map(label => label.trim()).filter(Boolean).slice(0, 20) };
    try {
      if (editingTaskId) {
        const response = await api.patch<{ data: TaskRecord }>(`/tasks/${editingTaskId}`, payload);
        const updated = toDashboardTask(response.data.data, user.name);
        setTasks(current => current.map(task => task.id === editingTaskId ? updated : task));
        flash("Task changes saved.");
      } else {
        const response = await api.post<{ data: TaskRecord }>("/tasks", { ...payload, status: "todo" });
        setTasks(current => [toDashboardTask(response.data.data, user.name), ...current]);
        flash("Task saved to your account.");
      }
      setNewTitle(""); setNewDescription(""); setNewLabels(""); setNewPriority("Medium"); setNewDue(dateInputValue(new Date(Date.now() + 24 * 60 * 60 * 1000))); setEditingTaskId(null); setShowCreate(false);
    } catch (error) {
      flash(error instanceof Error ? error.message : editingTaskId ? "Could not update task." : "Could not create task.");
    }
  }
  function openEditTask(task: Task) {
    setEditingTaskId(task.id);
    setNewTitle(task.title);
    setNewDescription(task.description);
    setNewLabels(task.labels.join(", "));
    setNewPriority(task.priority);
    setNewDue(task.dueDate ? dateInputValue(new Date(task.dueDate)) : "");
    setShowCreate(true);
  }
  function toggleTask(id: string) {
    const task = tasks.find(item => item.id === id);
    if (task) void changeStatus(id, task.checked ? "To do" : "Completed");
  }
  async function changeStatus(id: string, status: Status) {
    const apiStatus: Record<Status, TaskStatus> = { "To do": "todo", "In progress": "in_progress", "In review": "in_review", "Completed": "completed" };
    try {
      const response = await api.patch<{ data: TaskRecord }>(`/tasks/${id}`, { status: apiStatus[status] });
      const updated = toDashboardTask(response.data.data, user.name);
      setTasks(current => current.map(task => task.id === id ? updated : task));
    } catch (error) {
      flash(error instanceof Error ? error.message : "Could not update task.");
    }
  }
  async function removeTask(id: string) {
    try {
      await api.delete(`/tasks/${id}`);
      setTasks(current => current.filter(task => task.id !== id));
      flash("Task deleted from your account.");
    } catch (error) {
      flash(error instanceof Error ? error.message : "Could not delete task.");
    }
  }
  function toggleVisibleTasks() {
    const shouldComplete = !visibleTasks.every(task => task.checked);
    void Promise.all(visibleTasks.map(task => changeStatus(task.id, shouldComplete ? "Completed" : "To do")));
  }
  function exportTasks() {
    const header = ["Title", "Description", "Status", "Priority", "Due date", "Labels"];
    const csv = [header, ...tasks.map(t => [t.title, t.description, t.status, t.priority, t.due, t.labels.join("; ")])]
      .map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a"); link.href = url; link.download = "taskflow-tasks.csv"; link.click(); URL.revokeObjectURL(url);
    flash("Your task list was exported.");
  }

  return <div className={dark ? "app-shell dark-theme" : "app-shell"}>
    <aside className={mobileNav ? "sidebar mobile-open" : "sidebar"}>
      <div className="brand-row"><div className="brand-mark"><Command size={19} strokeWidth={2.7}/></div><span className="brand-name">taskflow<span className="brand-dot">.</span></span><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <button className="workspace-switch" onClick={() => { setActiveNav("Overview"); setFilter("All tasks"); setQuery(""); }}><span className="workspace-avatar">A</span><span className="workspace-copy"><strong>Personal workspace</strong><small>Private to your account</small></span><ChevronDown size={15} className="muted-icon"/></button>
      <div className="sidebar-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map(item => { const Icon = item.icon; return <button key={item.label} onClick={() => { setActiveNav(item.label); if (item.label === "My tasks" || item.label === "Overview") setFilter("All tasks"); if (item.label === "Overview") setQuery(""); setMobileNav(false); }} className={activeNav === item.label ? "nav-item active" : "nav-item"}><Icon size={17}/><span>{item.label}</span>{item.label === "My tasks" && <span className="nav-count">{tasks.length}</span>}</button>; })}</nav>
      <div className="sidebar-label project-label">MY TASKS</div>
      <div className="project-nav">{(["All tasks", "To do", "In progress", "Completed"] as const).map((option, index) => {
        const count = option === "All tasks" ? tasks.length : tasks.filter(task => task.status === option).length;
        return <button className={activeNav === "My tasks" && filter === option ? "project-link selected" : "project-link"} key={option} onClick={() => { setActiveNav("My tasks"); setFilter(option); setMobileNav(false); }}>
          <span className={"project-dot " + ["purple", "blue", "orange", "green"][index]}/><span>{option}</span><span className="sidebar-count">{count}</span>
        </button>;
      })}</div>
      <div className="sidebar-bottom">
        <div className="privacy-card"><div className="upgrade-icon"><Sparkles size={16}/></div><strong>Your personal space</strong><p>Your tasks are private to your account. Only you can see them.</p></div>
        <button className="nav-item utility-link" onClick={() => flash("Help center is not connected yet.")}><CircleHelp size={17}/><span>Help & support</span></button>
        <button className="nav-item utility-link" onClick={() => setDark(!dark)}><Settings2 size={17}/><span>Appearance</span><span className="theme-toggle">{dark ? "Dark" : "Light"}</span></button>
        <div className="profile-row"><div className="profile-avatar">{initials(user.name)}</div><div className="profile-copy"><strong>{user.name}</strong><small>{user.email}</small></div><button className="icon-button" aria-label="Profile options" onClick={() => setShowProfile(!showProfile)}><MoreHorizontal size={18}/></button>{showProfile && <div className="popover profile-popover"><button onClick={() => flash("Account settings are coming soon.")}>Account settings</button><button onClick={() => void onLogout()}><LogOut size={14}/> Sign out</button></div>}</div>
      </div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="Close navigation overlay" onClick={() => setMobileNav(false)}/>}
    <main className="main-panel">
      <header className="topbar"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={20}/></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14}/><strong>{activeNav}</strong></div><div className="topbar-actions">
        <label className="search-box"><Search size={16}/><input aria-label="Search tasks and projects" placeholder="Search anything..." value={query} onChange={event => setQuery(event.target.value)}/><kbd>⌘ K</kbd></label>
        <div className="action-wrapper"><button className={showNotifications ? "icon-button pressed" : "icon-button"} aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Bell size={18}/><span className="notification-dot"/></button>{showNotifications && <div className="popover notification-popover"><div className="popover-heading">Notifications</div><div className="notification-item"><span className="notification-symbol green-bg"><CheckCheck size={15}/></span><div><strong>You’re all caught up</strong><p>There are no notifications yet.</p><small>New updates will appear here when notifications are enabled.</small></div></div></div>}</div>
        <div className="topbar-divider"/><button className="top-profile" onClick={() => setShowProfile(!showProfile)}><span className="profile-avatar small">{initials(user.name)}</span><ChevronDown size={14}/></button>
      </div></header>
      <div className="page-content">
        {activeNav === "Overview" && <><section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> {todayLabel}</div><h1>{greeting}, {user.name.split(/\s+/)[0]} <span className="wave">✳</span></h1><p className="welcome-subtitle">Your tasks, your progress, all in one place.</p></div><div className="welcome-actions"><button className="button button-secondary" onClick={exportTasks}><Download size={16}/> Export</button><button className="button button-primary" onClick={() => { setEditingTaskId(null); setNewTitle(""); setNewDescription(""); setNewLabels(""); setNewPriority("Medium"); setNewDue(dateInputValue(new Date(Date.now() + 24 * 60 * 60 * 1000))); setShowCreate(true); }}><Plus size={17}/> Create task</button></div></section>
        <section className="stats-grid" aria-label="Task statistics">
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Total tasks</span><span className="stat-icon lavender"><ListTodo size={17}/></span></div><div className="stat-value">{String(tasks.length).padStart(2, "0")}<span className="stat-change positive"><ArrowDownUp size={12}/> all tasks</span></div><div className="stat-foot"><span className="mini-bars"><i/><i/><i/><i/><i/><i/><i/></span><span>Across your workspace</span></div></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">In progress</span><span className="stat-icon blue-bg"><Clock3 size={17}/></span></div><div className="stat-value">{String(inProgress).padStart(2, "0")}<span className="stat-change neutral">Active now</span></div><div className="stat-foot"><span className="progress-track"><i style={{width: (tasks.length ? inProgress / tasks.length * 100 : 0) + "%"}}/></span><span>{tasks.length ? Math.round(inProgress / tasks.length * 100) : 0}% of tasks</span></div></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Completed</span><span className="stat-icon green-bg"><Check size={17}/></span></div><div className="stat-value">{String(completed).padStart(2, "0")}<span className="stat-change positive">On your way</span></div><div className="stat-foot"><span className="progress-track green-track"><i style={{width: completion + "%"}}/></span><span>{completion}% completion</span></div></article>
          <article className="stat-card"><div className="stat-top"><span className="stat-label">Overdue</span><span className="stat-icon orange-bg"><Zap size={17}/></span></div><div className="stat-value">{String(overdue).padStart(2, "0")}<span className={overdue ? "stat-change negative" : "stat-change positive"}>{overdue ? "Needs attention" : "All caught up"}</span></div><div className="stat-foot"><span className="overdue-spark">↗</span><span>Keep your momentum</span></div></article>
        </section>
        <section className="middle-grid">
          <article className="panel progress-panel"><div className="panel-heading"><div><h2>Your focus</h2><p>Progress grouped by labels on your saved tasks.</p></div><button className="icon-button" aria-label="Focus options" onClick={() => flash("Focus options can be configured after settings are connected.")}><MoreHorizontal size={19}/></button></div>
            <div className="focus-content"><div className="ring-wrap"><svg viewBox="0 0 120 120" className="progress-ring" role="img" aria-label={completion + "% completion"}><circle className="ring-bg" cx="60" cy="60" r="49"/><circle className="ring-fill" cx="60" cy="60" r="49" style={{strokeDasharray: (completion * 3.078) + " 308"}}/></svg><div className="ring-label"><strong>{completion}%</strong><span>completed</span></div></div>
              <div className="focus-legend"><div><span className="legend-dot legend-complete"/><div><strong>{completed} completed</strong><small>Nice work, keep going</small></div></div><div><span className="legend-dot legend-progress"/><div><strong>{inProgress} in progress</strong><small>Work in motion</small></div></div><div><span className="legend-dot legend-todo"/><div><strong>{tasks.length - completed - inProgress} to get started</strong><small>One step at a time</small></div></div></div></div>
            <div className="focus-note"><span className="note-spark"><Sparkles size={14}/></span><p><strong>Small steps count.</strong> Pick one important task and give it your full attention.</p></div>
          </article>
          <article className="panel projects-panel"><div className="panel-heading"><div><h2>Label progress</h2><p>Labels are created automatically from your saved tasks.</p></div><button className="text-button" onClick={() => flash("These insights are calculated from your saved task labels.")}>View labels <ChevronRight size={14}/></button></div>
            {projects.length === 0 ? <div className="label-empty"><strong>No labels yet</strong><p>Add labels when you create a task to see your progress here.</p><button className="text-button" onClick={() => { setEditingTaskId(null); setNewTitle(""); setNewDescription(""); setNewLabels(""); setShowCreate(true); }}>Create your first task <ChevronRight size={14}/></button></div> : <div className="project-progress-list">{projects.map(project => <div className="project-progress" key={project.name}><div className={"project-icon " + project.color}>{project.name.slice(0, 1)}</div><div className="project-progress-main"><div className="project-progress-title"><strong>{project.name}</strong><span>{project.done}%</span></div><div className="progress-track"><i className={"project-progress-fill " + project.color} style={{width: project.done + "%"}}/></div><small>{project.total}</small></div></div>)}</div>}
          </article>
        </section></>}
        {activeNav === "My tasks" && <div className="view-heading"><div><span className="eyebrow">YOUR PERSONAL SPACE</span><h1>My tasks</h1><p>Plan your day, keep track of priorities, and manage your work.</p></div><button className="button button-primary" onClick={() => { setEditingTaskId(null); setNewTitle(""); setNewDescription(""); setNewLabels(""); setNewPriority("Medium"); setNewDue(dateInputValue(new Date(Date.now() + 24 * 60 * 60 * 1000))); setShowCreate(true); }}><Plus size={17}/> New task</button></div>}
        {activeNav === "Calendar" ? <><div className="view-heading"><div><span className="eyebrow">PLAN AHEAD</span><h1>Calendar</h1><p>See your tasks grouped by their due dates.</p></div></div><CalendarPanel tasks={tasks} /></> : activeNav === "Activity" ? <><div className="view-heading"><div><span className="eyebrow">YOUR WORK HISTORY</span><h1>Activity</h1><p>Review the changes you have made to your tasks.</p></div></div><ActivityPanel /></> : <section className="panel tasks-panel"><div className="panel-heading task-heading"><div><div className="title-with-count"><h2>{activeNav === "My tasks" ? "My tasks" : "Tasks overview"}</h2><span className="count-pill">{visibleTasks.length}</span></div><p>Tasks are saved to your account and stay there when you sign back in.</p></div><button className="button button-small button-secondary" onClick={() => setFilter(filter === "All tasks" ? "In progress" : "All tasks")}><Filter size={14}/>{filter === "All tasks" ? "Filter" : "In progress"}<ChevronDown size={14}/></button></div>
          <div className="task-toolbar"><div className="task-tabs"><button className={filter === "All tasks" ? "task-tab selected" : "task-tab"} onClick={() => setFilter("All tasks")}>All tasks</button><button className={filter === "To do" ? "task-tab selected" : "task-tab"} onClick={() => setFilter("To do")}>To do</button><button className={filter === "In progress" ? "task-tab selected" : "task-tab"} onClick={() => setFilter("In progress")}>In progress</button><button className={filter === "Completed" ? "task-tab selected" : "task-tab"} onClick={() => setFilter("Completed")}>Completed</button></div><button className="icon-button sort-button" aria-label="Reverse task order" onClick={() => setTasks(current => [...current].reverse())}><ArrowDownUp size={15}/></button></div>
          <div className="task-table-wrap"><table className="task-table"><thead><tr><th className="check-col"><input type="checkbox" aria-label="Select all visible tasks" checked={visibleTasks.length > 0 && visibleTasks.every(task => task.checked)} onChange={toggleVisibleTasks}/></th><th>Task name</th><th>Priority</th><th>Status</th><th>Due date</th><th>Assignee</th><th/></tr></thead>
            <tbody>{visibleTasks.map(task => <tr key={task.id} className={task.checked ? "completed-row" : ""}><td><input type="checkbox" aria-label={"Complete " + task.title} checked={task.checked} onChange={() => toggleTask(task.id)}/></td><td><div className="task-title-cell"><button className={task.checked ? "task-check checked" : "task-check"} aria-label={"Toggle " + task.title} onClick={() => toggleTask(task.id)}>{task.checked && <Check size={12}/>}</button><div><button className="task-title-edit" onClick={() => openEditTask(task)}>{task.title}</button><small>{task.description || task.project}</small></div></div></td><td><span className={"priority priority-" + task.priority.toLowerCase()}><span/>{task.priority}</span></td><td><select className={"status-select status-" + task.status.toLowerCase().replaceAll(" ", "-")} aria-label={"Status for " + task.title} value={task.status} onChange={event => changeStatus(task.id, event.target.value as Status)}><option>To do</option><option>In progress</option><option>In review</option><option>Completed</option></select></td><td><span className={task.due === "Today" ? "due-date due-today" : "due-date"}><CalendarDays size={13}/>{task.due}</span></td><td><span className="assignee-avatar">{task.assignee}</span></td><td><button className="icon-button row-menu" aria-label={"Delete " + task.title} onClick={() => void removeTask(task.id)}><MoreHorizontal size={17}/></button></td></tr>)}</tbody></table>
            {visibleTasks.length === 0 && <div className="empty-state"><div className="empty-icon"><Search size={21}/></div><strong>{tasks.length === 0 ? "Your personal workspace is ready" : "No tasks found"}</strong><p>{tasks.length === 0 ? "Create your first task. It will be saved privately to your account." : "Try another search or change your filters."}</p>{tasks.length === 0 ? <button className="button button-primary" onClick={() => { setEditingTaskId(null); setNewTitle(""); setNewDescription(""); setNewLabels(""); setNewPriority("Medium"); setNewDue(""); setShowCreate(true); }}><Plus size={15}/> Create your first task</button> : <button className="button button-secondary" onClick={() => {setQuery("");setFilter("All tasks");}}>Clear filters</button>}</div>}
          </div>
          <div className="table-footer"><span>Showing <strong>{visibleTasks.length}</strong> of <strong>{tasks.length}</strong> tasks <span className="footer-muted">· Saved in your account</span></span><div className="pagination"><button className="icon-button" aria-label="Previous page" disabled><ChevronLeft size={16}/></button><button className="page-number active-page">1</button><button className="icon-button" aria-label="Next page" disabled><ChevronRight size={16}/></button></div></div>
        </section>}
        <footer className="page-footer"><span>© 2026 TaskFlow. Built for thoughtful work.</span><span><span className="status-indicator"/> Your workspace <span className="footer-divider">·</span> Made with intention</span></footer>
      </div>
    </main>
    {showCreate && <div className="modal-backdrop" role="presentation" onMouseDown={event => {if (event.target === event.currentTarget) setShowCreate(false);}}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-task-title"><div className="modal-header"><div><span className="modal-kicker">{editingTaskId ? "EDIT TASK" : "NEW TASK"}</span><h2 id="create-task-title">{editingTaskId ? "Edit task" : "Create a task"}</h2><p>{editingTaskId ? "Update the details and save your changes." : "Get it out of your head and into your plan."}</p></div><button className="icon-button" aria-label="Close dialog" onClick={() => setShowCreate(false)}><X size={18}/></button></div>
      <form onSubmit={createTask}><label className="form-label">Task name<input autoFocus required maxLength={140} value={newTitle} onChange={event => setNewTitle(event.target.value)} placeholder="What needs to get done?"/></label><label className="form-label">Description<textarea maxLength={5000} rows={3} value={newDescription} onChange={event => setNewDescription(event.target.value)} placeholder="Add context or notes (optional)"/></label><label className="form-label">Labels<input maxLength={500} value={newLabels} onChange={event => setNewLabels(event.target.value)} placeholder="e.g. work, planning, urgent (comma-separated)"/></label><div className="form-two-col"><label className="form-label">Priority<select value={newPriority} onChange={event => setNewPriority(event.target.value as Priority)}><option>Low</option><option>Medium</option><option>High</option><option>Urgent</option></select></label><label className="form-label">Due date<input type="date" value={newDue} onChange={event => setNewDue(event.target.value)}/></label></div><div className="modal-foot"><span><span className="modal-lock"><Target size={14}/></span> Private to your account</span><div><button type="button" className="button button-secondary" onClick={() => {setShowCreate(false);setEditingTaskId(null);}}>Cancel</button><button type="submit" className="button button-primary"><Plus size={15}/>{editingTaskId ? "Save changes" : "Create task"}</button></div></div></form></section></div>}
    {notice && <div className="toast" role="status"><CheckCheck size={16}/>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={14}/></button></div>}
  </div>;
}


function dateInputValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("") || "U";
}

function toDashboardTask(task: TaskRecord, userName: string): Task {
  const statusLabels: Record<TaskStatus, Status> = { backlog: "To do", todo: "To do", in_progress: "In progress", in_review: "In review", completed: "Completed", cancelled: "To do" };
  const priorityLabels: Record<string, Priority> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };
  let due = "No date";
  if (task.dueDate) {
    const date = new Date(task.dueDate);
    const today = new Date();
    const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
    const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    due = sameDay(date, today) ? "Today" : sameDay(date, tomorrow) ? "Tomorrow" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  return { id: task._id, title: task.title, description: task.description ?? "", labels: task.labels ?? [], dueDate: task.dueDate ?? null, project: "Personal workspace", status: statusLabels[task.status], priority: priorityLabels[task.priority] ?? "Medium", due, tag: task.labels?.[0] ?? "General", assignee: initials(userName), checked: task.status === "completed" };
}

export default function App() {
  return <AuthGate>{(user, onLogout) => <Dashboard user={user} onLogout={onLogout} />}</AuthGate>;
}
