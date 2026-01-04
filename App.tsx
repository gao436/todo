
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Todo, RecurrenceType } from './types';
import { parseSmartTask, generateReview } from './services/nlpService';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, LineChart, Line, Legend 
} from 'recharts';

const getLocalDateString = (date: Date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const parseLocalDate = (dateStr: string) => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const DEFAULT_CATEGORIES = ['工作', '生活', '学习', '购物', '健康', '其他'];
const COLORS = ['#6366f1', '#f43f5e', '#10b981', '#f59e0b', '#8b5cf6', '#64748b'];

const App: React.FC = () => {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [view, setView] = useState<'list' | 'calendar' | 'dashboard'>('list');
  const [isGroupedByCategory, setIsGroupedByCategory] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isManageCatsMode, setIsManageCatsMode] = useState(false);
  const [isSmartLoading, setIsSmartLoading] = useState(false);
  const [smartInput, setSmartInput] = useState('');
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [activeAlarm, setActiveAlarm] = useState<Todo | null>(null);
  const [reviewPeriod, setReviewPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'>('weekly');
  const [generatedReview, setGeneratedReview] = useState('');
  const [isReviewLoading, setIsReviewLoading] = useState(false);
  
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const audioContextRef = useRef<AudioContext | null>(null);

  const [newTodo, setNewTodo] = useState<Partial<Todo>>({
    title: '',
    category: '其他',
    date: getLocalDateString(),
    time: '09:00',
    recurrence: { type: 'none' },
    reminderEnabled: true,
    reminderOffsetMinutes: 30,
    completedDates: [],
    reminderTriggeredDates: []
  });

  useEffect(() => {
    const savedTodos = localStorage.getItem('zhiban_todos');
    if (savedTodos) {
      setTodos(JSON.parse(savedTodos));
    }
    const savedCats = localStorage.getItem('zhiban_categories');
    if (savedCats) {
      setCategories(JSON.parse(savedCats));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('zhiban_todos', JSON.stringify(todos));
  }, [todos]);

  useEffect(() => {
    localStorage.setItem('zhiban_categories', JSON.stringify(categories));
  }, [categories]);

  // --- ALARM LOGIC ---
  const startAlarmSound = () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };

  useEffect(() => {
    let interval: number;
    if (activeAlarm) interval = window.setInterval(startAlarmSound, 1500);
    return () => clearInterval(interval);
  }, [activeAlarm]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const today = getLocalDateString(now);
      setTodos(prev => {
        let updated = false;
        const next = prev.map(todo => {
          if (!todo.reminderEnabled || !todo.time || todo.reminderTriggeredDates.includes(today)) return todo;
          const [h, m] = todo.time.split(':').map(Number);
          const taskTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
          const trigger = new Date(taskTime.getTime() - (todo.reminderOffsetMinutes || 30) * 60000);
          if (now >= trigger && now < taskTime) {
            setActiveAlarm(todo);
            updated = true;
            return { ...todo, reminderTriggeredDates: [...todo.reminderTriggeredDates, today] };
          }
          return todo;
        });
        return updated ? next : prev;
      });
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const dismissAlarm = () => setActiveAlarm(null);

  // --- CATEGORY HANDLERS ---
  const addCategory = () => {
    const name = prompt('输入新分类名称：');
    if (name && !categories.includes(name)) setCategories(prev => [...prev, name]);
  };

  const editCategory = (oldName: string) => {
    const newName = prompt('重命名分类：', oldName);
    if (newName && newName !== oldName) {
      setCategories(prev => prev.map(c => c === oldName ? newName : c));
      setTodos(prev => prev.map(t => t.category === oldName ? { ...t, category: newName } : t));
      setNewTodo(prev => prev.category === oldName ? { ...prev, category: newName } : prev);
    }
  };

  const removeCategory = (name: string) => {
    if (categories.length <= 1) return alert('请至少保留一个分类。');
    if (confirm(`确定删除分类 "${name}" 吗？该分类下的任务将归类为 "其他"`)) {
      setCategories(prev => {
        const next = prev.filter(c => c !== name);
        return next.length > 0 ? next : ["其他"];
      });
      setTodos(prev => prev.map(t => t.category === name ? { ...t, category: '其他' } : t));
      setNewTodo(prev => prev.category === name ? { ...prev, category: '其他' } : prev);
    }
  };

  // --- TASK LOGIC ---
  const handleSaveTodo = () => {
    if (!newTodo.title || !newTodo.date) return;
    const finalTodo = {
      ...newTodo as Todo,
      reminderOffsetMinutes: newTodo.reminderOffsetMinutes ?? 30
    };

    if (editingTodoId) {
      setTodos(prev => prev.map(t => t.id === editingTodoId ? { ...t, ...finalTodo, id: editingTodoId } : t));
    } else {
      setTodos(prev => [...prev, { ...finalTodo, id: Date.now().toString(), createdAt: Date.now(), completedDates: [], reminderTriggeredDates: [] }]);
    }
    setIsModalOpen(false);
    resetForm();
  };

  const resetForm = () => {
    setEditingTodoId(null);
    setIsManageCatsMode(false);
    setNewTodo({ 
      title: '', 
      category: categories.includes('其他') ? '其他' : (categories[0] || '其他'), 
      date: getLocalDateString(), 
      time: '09:00', 
      recurrence: { type: 'none' }, 
      reminderEnabled: true, 
      reminderOffsetMinutes: 30, 
      completedDates: [], 
      reminderTriggeredDates: [] 
    });
  };

  const openEditModal = (todo: Todo) => {
    setEditingTodoId(todo.id);
    setNewTodo({ ...todo });
    setIsModalOpen(true);
  };

  const deleteTodo = (id: string) => {
    if (confirm('确定删除吗？')) setTodos(prev => prev.filter(t => t.id !== id));
  };

  const toggleTodoOnDate = (id: string, dateStr: string) => {
    setTodos(prev => prev.map(t => {
      if (t.id !== id) return t;
      const done = t.completedDates.includes(dateStr);
      return { ...t, completedDates: done ? t.completedDates.filter(d => d !== dateStr) : [...t.completedDates, dateStr] };
    }));
  };

  const getTasksForDate = (checkDate: Date) => {
    const dStr = getLocalDateString(checkDate);
    const dayOfWeek = checkDate.getDay();
    return todos.filter(t => {
      const start = parseLocalDate(t.date);
      if (start > checkDate && t.date !== dStr) return false;
      if (t.date === dStr) return true;
      if (t.recurrence.type === 'daily') return true;
      if (t.recurrence.type === 'weekly' && t.recurrence.daysOfWeek?.includes(dayOfWeek)) return true;
      if (t.recurrence.type === 'monthly' && start.getDate() === checkDate.getDate()) return true;
      return false;
    });
  };

  const todayStr = getLocalDateString();
  const todayTasks = useMemo(() => getTasksForDate(new Date()), [todos, todayStr]);
  const otherTodos = useMemo(() => {
    return todos.filter(t => {
      const isOneOffToday = t.recurrence.type === 'none' && t.date === todayStr;
      return !isOneOffToday;
    });
  }, [todos, todayStr]);

  const groupedByCategory = useMemo(() => {
    const groups: Record<string, Todo[]> = {};
    todos.forEach(todo => {
      const cat = todo.category || '其他';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(todo);
    });
    return groups;
  }, [todos]);

  // --- CALENDAR LOGIC ---
  const calendarDays = useMemo(() => {
    const startOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    const endOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0);
    const days = [];
    const prevMonthPadding = startOfMonth.getDay();
    for (let i = prevMonthPadding - 1; i >= 0; i--) {
      days.push({ date: new Date(currentMonth.getFullYear(), currentMonth.getMonth(), -i), isCurrentMonth: false });
    }
    for (let i = 1; i <= endOfMonth.getDate(); i++) {
      days.push({ date: new Date(currentMonth.getFullYear(), currentMonth.getMonth(), i), isCurrentMonth: true });
    }
    const nextPadding = 42 - days.length;
    for (let i = 1; i <= nextPadding; i++) {
      days.push({ date: new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, i), isCurrentMonth: false });
    }
    return days;
  }, [currentMonth]);

  // --- DATA ANALYTICS ---
  const stats = useMemo(() => {
    const today = getLocalDateString();
    const now = new Date();
    const categoriesCount: Record<string, number> = {};
    let completedCount = 0;
    let delayedCount = 0;

    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - i));
      return getLocalDateString(d);
    });

    const chartData = last7Days.map(dateStr => ({
      date: dateStr.split('-').slice(1).join('/'),
      completed: 0,
      total: 0
    }));

    todos.forEach(todo => {
      const taskStart = parseLocalDate(todo.date);
      last7Days.forEach((dStr, idx) => {
        const dDate = parseLocalDate(dStr);
        if (dDate < taskStart) return;
        let occurs = (todo.date === dStr) || (todo.recurrence.type === 'daily') || 
                     (todo.recurrence.type === 'weekly' && todo.recurrence.daysOfWeek?.includes(dDate.getDay())) ||
                     (todo.recurrence.type === 'monthly' && taskStart.getDate() === dDate.getDate());
        if (occurs) {
          chartData[idx].total++;
          if (todo.completedDates.includes(dStr)) {
            chartData[idx].completed++;
            if (dStr === today) completedCount++;
          } else if (dDate < now) {
            delayedCount++;
          }
        }
      });
      categoriesCount[todo.category] = (categoriesCount[todo.category] || 0) + 1;
    });

    const pieData = Object.entries(categoriesCount).map(([name, value]) => ({ name, value }));
    return { completedCount, delayedCount, chartData, pieData };
  }, [todos]);

  const handleGenerateReview = async () => {
    setIsReviewLoading(true);
    try {
      const relevantTasks = todos.slice(0, 20).map(t => ({ title: t.title, category: t.category, status: t.completedDates.length > 0 ? '已完成' : '待办' }));
      const res = await generateReview(reviewPeriod, relevantTasks);
      setGeneratedReview(res);
    } catch (e) { setGeneratedReview("生成复盘失败。"); } finally { setIsReviewLoading(false); }
  };

  const TodoItem = ({ todo, dateContext }: { todo: Todo, dateContext: string }) => {
    const isCompleted = todo.completedDates.includes(dateContext);
    return (
      <div className={`flex items-center gap-4 p-4 bg-white rounded-2xl border border-slate-100 shadow-sm transition-all hover:shadow-md hover:border-indigo-200 group ${isCompleted ? 'opacity-60 bg-slate-50' : ''}`}>
        <button 
          onClick={(e) => { e.stopPropagation(); toggleTodoOnDate(todo.id, dateContext); }}
          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-300 transform ${isCompleted ? 'bg-indigo-600 border-indigo-600 text-white scale-110 shadow-lg shadow-indigo-100' : 'border-slate-300 text-transparent hover:border-indigo-400 active:scale-90'}`}
        >
          <i className={`fa-solid fa-check text-[10px] transition-opacity duration-300 ${isCompleted ? 'opacity-100' : 'opacity-0'}`}></i>
        </button>
        <div className="flex-1 cursor-pointer" onClick={() => openEditModal(todo)}>
          <div className="flex items-center gap-2">
            <h3 className={`font-bold text-slate-800 transition-all duration-500 ${isCompleted ? 'line-through text-slate-400 opacity-70 translate-x-1' : ''}`}>{todo.title}</h3>
            <span className="text-[9px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-400 font-black uppercase tracking-tighter">{todo.category}</span>
          </div>
          <div className="flex gap-3 mt-1 flex-wrap">
            {todo.time && <span className="text-[10px] text-slate-400 font-bold"><i className="fa-regular fa-clock mr-1"></i>{todo.time}</span>}
            {todo.recurrence.type !== 'none' && <span className="text-[10px] text-indigo-500 font-bold"><i className="fa-solid fa-repeat mr-1"></i>{todo.recurrence.type === 'daily' ? '每天' : '循环'}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={(e) => { e.stopPropagation(); openEditModal(todo); }} className="text-slate-400 hover:text-indigo-600 p-2" title="编辑"><i className="fa-regular fa-pen-to-square"></i></button>
          <button onClick={(e) => { e.stopPropagation(); deleteTodo(todo.id); }} className="text-slate-400 hover:text-rose-600 p-2" title="删除"><i className="fa-regular fa-trash-can"></i></button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto min-h-screen p-4 md:p-8">
      {/* Alarm Overlay */}
      {activeAlarm && (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-indigo-950/95 backdrop-blur-xl animate-in fade-in">
           <div className="w-24 h-24 bg-indigo-600 rounded-full flex items-center justify-center animate-bounce shadow-2xl shadow-indigo-500/50">
             <i className="fa-solid fa-bell text-4xl text-white"></i>
           </div>
           <h2 className="mt-8 text-4xl font-black text-white text-center px-6">{activeAlarm.title}</h2>
           <button onClick={dismissAlarm} className="mt-12 px-12 py-4 bg-white text-indigo-950 font-black rounded-2xl shadow-xl active:scale-95 transition-transform">我知道了</button>
        </div>
      )}

      <header className="flex flex-col md:flex-row justify-between items-center mb-10 gap-6">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
            <span className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white"><i className="fa-solid fa-check-double text-sm"></i></span>
            智办清单
          </h1>
          <p className="text-slate-500 font-medium">高效生活，从现在开始</p>
        </div>
        <div className="flex bg-slate-200/50 p-1 rounded-2xl border border-slate-200 shadow-inner">
          {['list', 'calendar', 'dashboard'].map(v => (
            <button 
              key={v}
              onClick={() => setView(v as any)}
              className={`px-6 py-2 rounded-xl text-sm font-bold transition-all ${view === v ? 'bg-white shadow-md text-indigo-600' : 'text-slate-500 hover:text-slate-900'}`}
            >
              {v === 'list' ? '列表' : v === 'calendar' ? '日历' : '看板'}
            </button>
          ))}
        </div>
      </header>

      {view !== 'dashboard' && (
        <form onSubmit={async (e) => {
          e.preventDefault();
          if (!smartInput.trim()) return;
          setIsSmartLoading(true);
          try {
            const p = await parseSmartTask(smartInput);
            setTodos(prev => [...prev, { ...p, id: Date.now().toString(), category: '其他', reminderEnabled: true, reminderOffsetMinutes: 30, completedDates: [], reminderTriggeredDates: [], createdAt: Date.now(), recurrence: { type: p.recurrenceType || 'none', daysOfWeek: p.daysOfWeek } }]);
            setSmartInput('');
          } catch(e) { alert('解析失败'); } finally { setIsSmartLoading(false); }
        }} className="mb-10 relative group">
          <input 
            type="text" value={smartInput} onChange={(e) => setSmartInput(e.target.value)}
            placeholder="智能输入：明天下午三点去健身..."
            className="w-full pl-12 pr-28 py-5 bg-white border-2 border-slate-200 rounded-[2rem] shadow-sm focus:outline-none focus:border-indigo-400 text-slate-900 font-medium"
          />
          <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400">
            {isSmartLoading ? <i className="fa-solid fa-circle-notch animate-spin"></i> : <i className="fa-solid fa-wand-magic-sparkles"></i>}
          </div>
          <button type="submit" className="absolute right-3 top-2 bottom-2 bg-indigo-600 text-white px-6 rounded-full text-sm font-bold hover:bg-indigo-700">智能解析</button>
        </form>
      )}

      {view === 'list' && (
        <div className="space-y-10">
          <div className="flex justify-between items-center mb-2">
            <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
              <button onClick={() => setIsGroupedByCategory(false)} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${!isGroupedByCategory ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}>时间排序</button>
              <button onClick={() => setIsGroupedByCategory(true)} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${isGroupedByCategory ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}>分类分组</button>
            </div>
            <button onClick={() => { resetForm(); setIsModalOpen(true); }} className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-xl shadow-indigo-100 hover:bg-indigo-700 active:scale-95 transition-all"><i className="fa-solid fa-plus mr-1"></i> 新建事项</button>
          </div>

          {!isGroupedByCategory ? (
            <div className="space-y-10">
              <section>
                <h2 className="text-xl font-black text-slate-800 flex items-center gap-3 mb-6"><i className="fa-solid fa-star text-amber-400"></i> 今日待办</h2>
                <div className="space-y-3">
                  {todayTasks.length > 0 ? todayTasks.map(t => <TodoItem key={t.id + todayStr} todo={t} dateContext={todayStr} />) : <div className="text-center py-10 bg-white rounded-3xl border-2 border-dashed border-slate-100 text-slate-300 font-bold">今天暂无任务</div>}
                </div>
              </section>
              <section>
                <h2 className="text-xl font-black text-slate-800 flex items-center gap-3 mb-6"><i className="fa-solid fa-calendar-week text-indigo-500"></i> 其他计划</h2>
                <div className="space-y-3">
                  {otherTodos.map(t => <TodoItem key={t.id} todo={t} dateContext={t.date} />)}
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-8">
              {Object.entries(groupedByCategory).sort().map(([cat, items]) => (
                <section key={cat}>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-6 bg-indigo-600 rounded-full"></span>
                    <h3 className="text-lg font-black text-slate-800">{cat} <span className="ml-2 text-xs text-slate-400 font-medium">{items.length}</span></h3>
                  </div>
                  <div className="space-y-3">
                    {items.map(t => <TodoItem key={t.id} todo={t} dateContext={t.date} />)}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {view === 'calendar' && (
        <div className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-xl animate-in fade-in">
          <div className="flex justify-between items-center mb-10">
            <h2 className="text-2xl font-black text-slate-900">{currentMonth.getFullYear()}年 {currentMonth.getMonth() + 1}月</h2>
            <div className="flex gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
              <button onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1))} className="w-10 h-10 flex items-center justify-center hover:bg-white rounded-lg text-slate-400 hover:text-indigo-600 transition-all"><i className="fa-solid fa-chevron-left"></i></button>
              <button onClick={() => setCurrentMonth(new Date())} className="px-4 text-xs font-black text-indigo-600 uppercase tracking-widest">今天</button>
              <button onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1))} className="w-10 h-10 flex items-center justify-center hover:bg-white rounded-lg text-slate-400 hover:text-indigo-600 transition-all"><i className="fa-solid fa-chevron-right"></i></button>
            </div>
          </div>
          
          <div className="calendar-grid">
            {['日', '一', '二', '三', '四', '五', '六'].map(d => <div key={d} className="text-center text-[10px] font-black text-slate-400 pb-6 uppercase tracking-widest">{d}</div>)}
            {calendarDays.map((day, idx) => {
              const dayStr = getLocalDateString(day.date);
              const dayTasks = getTasksForDate(day.date);
              const isToday = dayStr === todayStr;
              return (
                <div key={idx} className={`aspect-square p-2 relative flex flex-col items-center justify-start border-t border-slate-50 group transition-colors hover:bg-slate-50/50 cursor-pointer`} onClick={() => setView('list')}>
                  <div className={`text-sm w-9 h-9 flex items-center justify-center rounded-xl font-bold ${day.isCurrentMonth ? 'text-slate-700' : 'text-slate-200'} ${isToday ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : ''}`}>
                    {day.date.getDate()}
                  </div>
                  <div className="flex gap-1 mt-2 flex-wrap justify-center overflow-hidden max-w-full">
                    {dayTasks.slice(0, 3).map(t => (
                      <div key={t.id} className={`w-1.5 h-1.5 rounded-full ${t.completedDates.includes(dayStr) ? 'bg-slate-200' : 'bg-indigo-400'}`}></div>
                    ))}
                    {dayTasks.length > 3 && <div className="w-1.5 h-1.5 rounded-full bg-slate-200"></div>}
                  </div>
                  {dayTasks.length > 0 && (
                    <div className="absolute inset-0 cursor-help flex items-end justify-center pb-1">
                      <div className="hidden group-hover:block absolute z-50 bottom-full mb-2 w-48 bg-slate-900 text-white p-3 rounded-2xl text-[10px] shadow-2xl animate-in fade-in zoom-in-95">
                        <p className="font-black text-indigo-400 border-b border-white/10 pb-1 mb-2">当日事项 ({dayTasks.length})</p>
                        {dayTasks.slice(0, 5).map(t => (
                          <div key={t.id} className="truncate py-1 flex justify-between">
                            <span className={t.completedDates.includes(dayStr) ? 'line-through opacity-40' : 'font-bold'}>{t.title}</span>
                            <span className="opacity-50 ml-1">{t.time}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === 'dashboard' && (
        <div className="space-y-8 animate-in fade-in">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: '今日完成', val: stats.completedCount, color: 'text-indigo-600' },
              { label: '累计延期', val: stats.delayedCount, color: 'text-rose-500' },
              { label: '任务总数', val: todos.length, color: 'text-slate-800' },
              { label: '执行率', val: `${Math.round((stats.completedCount / (todayTasks.length || 1)) * 100)}%`, color: 'text-emerald-500' }
            ].map((s, i) => (
              <div key={i} className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col items-center">
                <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">{s.label}</span>
                <span className={`text-4xl font-black ${s.color}`}>{s.val}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm">
              <h3 className="text-lg font-black text-slate-800 mb-6 flex items-center gap-2"><i className="fa-solid fa-chart-line text-indigo-500"></i> 执行趋势</h3>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} />
                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} />
                    <Tooltip contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)'}} />
                    <Line type="monotone" dataKey="completed" name="已完成" stroke="#6366f1" strokeWidth={3} dot={{r: 4}} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col">
              <h3 className="text-lg font-black text-slate-800 mb-6 flex items-center gap-2"><i className="fa-solid fa-chart-pie text-rose-500"></i> 分类占比</h3>
              <div className="flex-1 min-h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.pieData} innerRadius={60} outerRadius={80} dataKey="value">
                      {stats.pieData.map((_, i) => <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm">
            <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
              <div>
                <h3 className="text-xl font-black text-slate-800">AI 智能复盘</h3>
                <p className="text-slate-400 text-sm">阶段性复盘，优化效率</p>
              </div>
              <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                {['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].map(p => (
                  <button key={p} onClick={() => setReviewPeriod(p as any)} className={`px-4 py-2 rounded-lg text-[10px] font-black transition-all ${reviewPeriod === p ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}>
                    {p === 'daily' ? '日' : p === 'weekly' ? '周' : p === 'monthly' ? '月' : p === 'quarterly' ? '季' : '年'}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-[200px] bg-slate-50/50 rounded-3xl p-6 border-2 border-dashed border-slate-200 text-sm whitespace-pre-wrap leading-relaxed text-slate-600 relative">
              {isReviewLoading ? <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/60 rounded-3xl"><i className="fa-solid fa-spinner animate-spin text-2xl text-indigo-600 mb-2"></i><span className="font-black text-indigo-600">AI 思考中...</span></div> : (generatedReview || '暂无数据，点击下方生成分析')}
            </div>
            <button onClick={handleGenerateReview} className="mt-6 w-full py-4 bg-indigo-600 text-white font-black rounded-2xl shadow-xl shadow-indigo-100 hover:bg-indigo-700 active:scale-[0.99] transition-all"><i className="fa-solid fa-wand-sparkles mr-2"></i>生成复盘分析</button>
          </div>
        </div>
      )}

      {/* Manual Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
           <div className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in-95 duration-200 max-h-[95vh] overflow-y-auto border border-white/20">
              <div className="flex justify-between items-center mb-8">
                <div>
                  <h2 className="text-2xl font-black text-slate-900">{editingTodoId ? '编辑任务计划' : '新建待办事项'}</h2>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">请填写详细任务信息</p>
                </div>
                <button onClick={() => { setIsModalOpen(false); resetForm(); }} className="w-10 h-10 flex items-center justify-center text-slate-300 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all"><i className="fa-solid fa-xmark text-xl"></i></button>
              </div>
              <div className="space-y-8">
                {/* Task Title */}
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3">任务名称</label>
                  <input 
                    type="text" 
                    value={newTodo.title} 
                    onChange={e => setNewTodo({...newTodo, title: e.target.value})} 
                    className="w-full px-5 py-4 bg-white border-2 border-slate-300 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 rounded-2xl outline-none font-black text-slate-950 text-lg transition-all" 
                    placeholder="输入要做的事情..." 
                  />
                </div>

                {/* Categories */}
                <div>
                  <div className="flex justify-between items-center mb-3">
                    <label className="text-[11px] font-black text-slate-500 uppercase tracking-widest">任务分类</label>
                    <button type="button" onClick={() => setIsManageCatsMode(!isManageCatsMode)} className={`text-[10px] font-black px-3 py-1 rounded-lg transition-all ${isManageCatsMode ? 'bg-indigo-600 text-white' : 'text-indigo-500 hover:bg-indigo-50 bg-indigo-50/50'}`}>
                      {isManageCatsMode ? '完成管理' : '管理分类'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {categories.map(c => (
                      <div 
                        key={c} 
                        className={`px-4 py-2.5 rounded-xl text-xs font-bold border-2 transition-all flex items-center gap-2 ${newTodo.category === c && !isManageCatsMode ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-100 cursor-pointer' : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400 cursor-pointer'}`}
                        onClick={() => !isManageCatsMode && setNewTodo({...newTodo, category: c})}
                      >
                        <span className="flex-1">{c}</span>
                        {isManageCatsMode && (
                          <div className="flex gap-3 ml-2 border-l border-slate-200 pl-3">
                            <button type="button" onClick={(e) => { e.stopPropagation(); editCategory(c); }} className="hover:scale-125 transition-transform"><i className="fa-solid fa-pen-to-square text-[11px] text-indigo-400"></i></button>
                            <button type="button" onClick={(e) => { e.stopPropagation(); removeCategory(c); }} className="hover:scale-125 transition-transform"><i className="fa-solid fa-trash-can text-[11px] text-slate-300 hover:text-rose-500"></i></button>
                          </div>
                        )}
                      </div>
                    ))}
                    {isManageCatsMode && (
                      <button type="button" onClick={addCategory} className="px-4 py-2.5 rounded-xl text-xs font-black border-2 border-dashed border-indigo-200 text-indigo-500 hover:bg-indigo-50 transition-all">
                        <i className="fa-solid fa-plus-circle mr-1"></i> 新增分类
                      </button>
                    )}
                  </div>
                </div>

                {/* DateTime */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3">执行日期</label>
                    <input 
                      type="date" 
                      value={newTodo.date} 
                      onChange={e => setNewTodo({...newTodo, date: e.target.value})} 
                      className="w-full p-4 bg-white border-2 border-slate-400 text-slate-950 rounded-2xl font-black text-sm outline-none focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 transition-all cursor-pointer" 
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3">执行时间</label>
                    <input 
                      type="time" 
                      value={newTodo.time} 
                      onChange={e => setNewTodo({...newTodo, time: e.target.value})} 
                      className="w-full p-4 bg-white border-2 border-slate-400 text-slate-950 rounded-2xl font-black text-sm outline-none focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 transition-all cursor-pointer" 
                    />
                  </div>
                </div>

                {/* Editable Alarm Section */}
                <div className={`p-6 rounded-3xl border transition-all duration-300 ${newTodo.reminderEnabled ? 'bg-indigo-50/80 border-indigo-100 shadow-sm' : 'bg-slate-50 border-slate-100 opacity-60'}`}>
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${newTodo.reminderEnabled ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : 'bg-slate-200 text-slate-400'}`}>
                        <i className="fa-solid fa-bell"></i>
                      </div>
                      <div>
                        <span className="block text-xs font-black text-indigo-900 uppercase">准时闹钟</span>
                        <span className="text-[10px] text-indigo-400 font-bold uppercase tracking-wider">在任务开始前发送提醒</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => setNewTodo({...newTodo, reminderEnabled: !newTodo.reminderEnabled})} className={`w-12 h-7 rounded-full relative transition-all shadow-inner ${newTodo.reminderEnabled ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                      <div className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all shadow-sm ${newTodo.reminderEnabled ? 'left-6' : 'left-1'}`}></div>
                    </button>
                  </div>
                  
                  {newTodo.reminderEnabled && (
                    <div className="flex items-center gap-3 mt-4 pt-4 border-t border-indigo-100/50 animate-in slide-in-from-top-2 duration-300">
                      <span className="text-xs font-black text-slate-500 whitespace-nowrap">提前</span>
                      <div className="relative flex-1">
                        <input 
                          type="number" 
                          min="0"
                          max="1440"
                          value={newTodo.reminderOffsetMinutes}
                          onChange={e => setNewTodo({...newTodo, reminderOffsetMinutes: parseInt(e.target.value) || 0})}
                          className="w-full px-4 py-2 bg-white border-2 border-indigo-200 rounded-xl font-black text-slate-900 text-sm focus:border-indigo-500 outline-none text-center"
                        />
                      </div>
                      <span className="text-xs font-black text-slate-500 whitespace-nowrap">分钟提醒</span>
                    </div>
                  )}
                </div>

                {/* Recurrence */}
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3">任务频率</label>
                  <div className="relative">
                    <select 
                      value={newTodo.recurrence?.type} 
                      onChange={e => setNewTodo({...newTodo, recurrence: { type: e.target.value as any, daysOfWeek: e.target.value === 'weekly' ? [parseLocalDate(newTodo.date!).getDay()] : undefined }})} 
                      className="w-full p-4 bg-white border-2 border-slate-300 text-slate-950 rounded-2xl font-black text-sm outline-none focus:border-indigo-600 appearance-none transition-all cursor-pointer"
                    >
                      <option value="none">不重复</option>
                      <option value="daily">每天重复执行</option>
                      <option value="weekly">每周该日执行</option>
                      <option value="monthly">每月该日执行</option>
                    </select>
                    <i className="fa-solid fa-chevron-down absolute right-5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"></i>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-4 mt-12 pb-2">
                <button 
                  type="button"
                  onClick={() => { setIsModalOpen(false); resetForm(); }} 
                  className="flex-1 py-4 font-black text-slate-400 hover:text-slate-700 hover:bg-slate-50 rounded-2xl transition-all"
                >
                  放弃修改
                </button>
                <button 
                  type="button"
                  onClick={handleSaveTodo} 
                  className="flex-[2] py-4 bg-indigo-600 text-white font-black rounded-2xl shadow-xl shadow-indigo-100 hover:bg-indigo-700 active:scale-[0.98] transition-all"
                >
                  {editingTodoId ? '保存更改' : '创建计划'}
                </button>
              </div>
           </div>
        </div>
      )}
    </div>
  );
};

export default App;
