"use client"

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useEffect, useState, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from "@/components/ui/progress"
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu";
import { 
  PlusCircle, 
  Pencil, 
  Trash2, 
  FileText, 
  Zap,
  Image as ImageIcon,
  ShoppingBag,
  Package,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  BarChart3,
  Sparkles,
  Check,
  ChevronDown,
  User
} from 'lucide-react';
import { AddTaskModal } from './components/add-task-modal';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/apiFetch';
import { TaskPerformanceCard, type TrackRecordEntry } from '@/components/TaskPerformanceCard';

export type Task = {
  id: string;
  task_name: string;
  status: 'Pending' | 'In Progress' | 'Completed';
  task_date: string;
  task_group: 'Fashion';
  is_today: boolean;
  is_listing_task: boolean;
  listing_steps: {
    imageGeneration: boolean;
    meesho: boolean;
    flipkart: boolean;
    amazon: boolean;
  } | null;
  is_deleted: boolean;
  created_at: string;
  notes: string | null;
  created_by_name?: string;
  created_by_photo?: string | null;
  updated_by_name?: string;
  created_by: string;
};

type ProgressStats = {
    total: number;
    completed: number;
    percentage: number;
}

const CircularIndicator = ({ value: rawValue, colorClass }: { value: number; colorClass: string }) => {
    const value = Number.isFinite(rawValue) ? Math.min(100, Math.max(0, rawValue)) : 0;
    const radius = 18;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (value / 100) * circumference;

    return (
        <div className="relative flex items-center justify-center w-12 h-12 shrink-0">
            <svg className="w-full h-full -rotate-90 drop-shadow-sm">
                <circle
                    className="text-white/10"
                    strokeWidth="3"
                    stroke="currentColor"
                    fill="transparent"
                    r={radius}
                    cx="24"
                    cy="24"
                />
                <circle
                    className={cn("transition-all duration-1000 ease-out", colorClass.replace('bg-', 'text-'))}
                    strokeWidth="3"
                    strokeDasharray={circumference}
                    style={{ strokeDashoffset: isNaN(offset) ? circumference : offset }}
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                    r={radius}
                    cx="24"
                    cy="24"
                />
            </svg>
            <span className="absolute text-[10px] font-black text-white/90">{Math.round(value)}%</span>
        </div>
    );
};

const ProgressCard = ({ title, stats: rawStats, gradient, loading, icon: Icon }: { title: string; stats?: ProgressStats | null; gradient: string; loading: boolean; icon: React.ElementType }) => {
    const stats: ProgressStats = {
        total: Number(rawStats?.total) || 0,
        completed: Number(rawStats?.completed) || 0,
        percentage: Number.isFinite(Number(rawStats?.percentage)) ? Math.min(100, Math.max(0, Number(rawStats?.percentage))) : 0,
    };
    const [animatedValue, setAnimatedValue] = useState(0);
    const [animatedCount, setAnimatedCount] = useState(0);

    useEffect(() => {
        if (!loading) {
            const timer = setTimeout(() => {
                setAnimatedValue(stats.percentage || 0);
                setAnimatedCount(stats.completed || 0);
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [loading, stats.percentage, stats.completed]);

    const getStatusColor = (pct: number) => {
        if (pct < 30) return "bg-rose-500";
        if (pct < 70) return "bg-amber-500";
        return "bg-emerald-500";
    };

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Card className={cn(
                    "group relative text-white shadow-sm rounded-[1.5rem] transition-all duration-500 hover:-translate-y-1 hover:z-30",
                    gradient
                )}>
                    <div className="absolute inset-0 rounded-[1.5rem] overflow-hidden pointer-events-none">
                                                <div className="absolute -right-6 -bottom-6 opacity-10 group-hover:opacity-20 group-hover:scale-110 group-hover:-rotate-12 transition-all duration-700 pointer-events-none">
                            <Icon size={140} strokeWidth={1} />
                        </div>
                    </div>

                    {loading ? (
                        <CardContent className="p-6">
                            <Skeleton className="h-6 w-32 bg-white/20 rounded-lg" />
                            <div className="mt-8 space-y-4">
                                <Skeleton className="h-3 w-full bg-white/20 rounded-full" />
                                <div className="flex justify-between">
                                    <Skeleton className="h-5 w-24 bg-white/20 rounded-md" />
                                    <Skeleton className="h-5 w-12 bg-white/20 rounded-md" />
                                </div>
                            </div>
                        </CardContent>
                    ) : (
                        <CardContent className="p-6 relative z-10">
                            <div className="flex justify-between items-start">
                                <div className="space-y-1">
                                    <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] finexy-sub group-hover:text-white transition-colors duration-300">
                                        {title}
                                    </h3>
                                    <div className="flex items-center gap-3 mt-1">
                                        <div className="text-4xl font-bold tracking-tight !text-white">
                                            {animatedValue.toFixed(0)}%
                                        </div>
                                        <div className={cn(
                                            "h-2 w-2 rounded-full animate-pulse",
                                            stats.percentage >= 100 ? "bg-emerald-400" : "bg-white/40"
                                        )} />
                                    </div>
                                </div>
                                <CircularIndicator value={animatedValue} colorClass={getStatusColor(stats.percentage)} />
                            </div>

                            <div className="mt-8 space-y-4">
                                <div className="relative h-3 w-full bg-white/10 rounded-full overflow-hidden">
                                    <div 
                                        className={cn(
                                            "h-full transition-all duration-1000 ease-out relative rounded-full",
                                            getStatusColor(stats.percentage)
                                        )}
                                        style={{ width: `${animatedValue}%` }}
                                    >
                                        <div className="absolute inset-0 w-full h-full -translate-x-full animate-shimmer" />
                                    </div>
                                </div>
                                
                                <div className="flex flex-wrap justify-between items-center gap-2">
                                    <div className="flex items-baseline gap-1.5 bg-white/10 px-3 py-1 rounded-full">
                                        <span className="text-xl font-black tracking-tight !text-white">{animatedCount}</span>
                                        <span className="text-[9px] font-black text-white/50 uppercase tracking-widest">/ {stats.total} COMPLETED</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-tighter px-3 py-1.5 bg-white/10 rounded-full group-hover:bg-white/20 transition-colors">
                                        <Icon className="h-3 w-3 opacity-70" />
                                        <span className="!text-white">{stats.percentage >= 100 ? "Fully Synced" : "Operational"}</span>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    )}
                </Card>
            </TooltipTrigger>
            <TooltipContent className="rounded-full text-background border-transparent bg-foreground font-bold text-[10px] uppercase tracking-[0.14em] px-4 py-2 shadow-sm z-[9999]">
                {stats.completed} OUT OF {stats.total} WORKFLOWS COMPLETE
            </TooltipContent>
        </Tooltip>
    );
};

export default function TasksPage() {
    const [taskView, setTaskView] = useState("today");
    const { toast } = useToast();
    const [isMounted, setIsMounted] = useState(false);

    const [tasks, setTasks] = useState<Task[]>([]);
    const [todayTasksAll, setTodayTasksAll] = useState<Task[]>([]);
    const [users, setUsers] = useState<{id: string, name: string, photo?: string | null}[]>([]);
    const [progressStats, setProgressStats] = useState({
        fashion: { total: 0, completed: 0, percentage: 0 },
    });
    const [trackRecord, setTrackRecord] = useState<TrackRecordEntry[]>([]);

    const [loadingTasks, setLoadingTasks] = useState(true);
    const [loadingProgress, setLoadingProgress] = useState(true);
    const [loadingTrackRecord, setLoadingTrackRecord] = useState(true);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [taskToEdit, setTaskToEdit] = useState<Task | null>(null);
    const [itemToDelete, setItemToDelete] = useState<{id: string, description: string} | null>(null);
    const [viewingTaskNotes, setViewingTaskNotes] = useState<Task | null>(null);

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [totalRows, setTotalRows] = useState(0);

    const [groupFilter, setGroupFilter] = useState('Fashion');
    const [statusFilter, setStatusFilter] = useState('all');

    const fetchUsers = useCallback(async () => {
        try {
            const res = await apiFetch('/api/users');
            if (res.ok) { const json = await res.json(); setUsers(Array.isArray(json) ? json : []); }
        } catch (e) { console.error("Failed to fetch users", e); }
    }, []);

    const fetchTrackRecord = useCallback(async () => {
        setLoadingTrackRecord(true);
        try {
            const res = await apiFetch(`/api/tasks/track-record?group=${encodeURIComponent(groupFilter)}`);
            if (!res.ok) throw new Error('Failed to fetch track record');
            const json = await res.json();
            setTrackRecord(Array.isArray(json?.data) ? json.data : []);
        } catch (error: any) {
            console.error("Track record fetch error:", error);
        } finally {
            setLoadingTrackRecord(false);
        }
    }, [groupFilter]);

    const fetchPageData = useCallback(async () => {
        setLoadingTasks(true);
        setLoadingProgress(true);
        try {
            const params = new URLSearchParams({
                page: page.toString(),
                pageSize: pageSize.toString(),
                group: groupFilter,
                status: statusFilter,
            });
            const res = await apiFetch(`/api/tasks?${params.toString()}`);
            if (!res.ok) throw new Error('Failed to fetch tasks');

            const json = await res.json();
            setTasks(Array.isArray(json?.data) ? json.data : []);
            setTodayTasksAll(Array.isArray(json?.todayData) ? json.todayData : []);
            setTotalRows(Number(json?.count) || 0);
            setProgressStats({
                fashion: {
                    total: Number(json?.progress?.fashion?.total) || 0,
                    completed: Number(json?.progress?.fashion?.completed) || 0,
                    percentage: Number(json?.progress?.fashion?.percentage) || 0,
                },
            });
            
            fetchTrackRecord();
        } catch(error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setLoadingTasks(false);
            setLoadingProgress(false);
        }
    }, [page, pageSize, groupFilter, statusFilter, toast, fetchTrackRecord]);

    useEffect(() => { 
        setIsMounted(true);
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const statusParam = urlParams.get('status');
            if (statusParam && ['Pending', 'In Progress', 'Completed', 'all', 'active'].includes(statusParam)) {
                setStatusFilter(statusParam);
            }
            // QA-11 dashboard drilldown: all groups, active, all-tasks view.
            if (urlParams.get('group') === 'all') setGroupFilter('all');
            if (urlParams.get('view') === 'all') setTaskView('all');
        }
        fetchUsers();
        fetchPageData(); 
    }, [fetchPageData, fetchUsers]);
    
    useEffect(() => { setPage(1); }, [groupFilter, statusFilter]);
    
    const handleSuccess = () => {
        fetchPageData();
    };

    const handleOpenModal = (task?: Task) => {
        setTaskToEdit(task || null);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setTaskToEdit(null);
        setIsModalOpen(false);
    };

    const updateTaskStatus = async (id: string, newStatus: Task['status']) => {
        const originalTasks = [...tasks];
        setTasks(prev => prev.map(t => t.id === id ? { ...t, status: newStatus } : t));
        setTodayTasksAll(prev => prev.map(t => t.id === id ? { ...t, status: newStatus } : t));
        
        try {
            const res = await apiFetch('/api/tasks', {
                method: 'PUT',
                body: JSON.stringify({ id, status: newStatus })
            });
            if (!res.ok) throw new Error();
            toast({ title: "Status Updated", description: `Task is now ${newStatus}` });
        } catch (e) {
            setTasks(originalTasks);
            toast({ variant: 'destructive', title: "Update Failed" });
        }
    };

    const updateListingStep = async (id: string, step: keyof NonNullable<Task['listing_steps']>, val: boolean) => {
        const task = tasks.find(t => t.id === id) || todayTasksAll.find(t => t.id === id);
        if (!task || !task.listing_steps) return;

        const newSteps = { ...task.listing_steps, [step]: val };
        
        const originalTasks = [...tasks];
        const applyStep = (prev: Task[]) => prev.map(t => {
            if (t.id === id) {
                const completed = Object.values(newSteps).filter(Boolean).length;
                const total = Object.values(newSteps).length;
                let status: Task['status'] = completed === 0 ? 'Pending' : completed === total ? 'Completed' : 'In Progress';
                return { ...t, listing_steps: newSteps, status };
            }
            return t;
        });
        setTasks(applyStep);
        setTodayTasksAll(applyStep);

        try {
            const res = await apiFetch('/api/tasks', {
                method: 'PUT',
                body: JSON.stringify({ id, listing_steps: newSteps, is_listing_task: true })
            });
            if (!res.ok) throw new Error();
        } catch (e) {
            setTasks(originalTasks);
            toast({ variant: 'destructive', title: "Update Failed" });
        }
    };

    const handleUpdateOwner = async (taskId: string, newOwnerId: string, newOwnerName: string) => {
        const task = tasks.find(t => t.id === taskId) || todayTasksAll.find(t => t.id === taskId);
        if (!task || task.created_by === newOwnerId) return;

        const originalTasks = [...tasks];
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, created_by: newOwnerId, created_by_name: newOwnerName } : t));
        setTodayTasksAll(prev => prev.map(t => t.id === taskId ? { ...t, created_by: newOwnerId, created_by_name: newOwnerName } : t));

        try {
            const payload = { ...task, created_by: newOwnerId };
            const res = await apiFetch('/api/tasks', {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            if (!res.ok) throw new Error();
            toast({ title: "Owner Updated", description: `Task reassigned to ${newOwnerName}` });
            fetchTrackRecord(); // Refresh performance stats
        } catch (e) {
            setTasks(originalTasks);
            toast({ variant: 'destructive', title: "Update Failed", description: "Could not reassign task." });
        }
    };

    const handleToggleToday = async (task: Task, isToday: boolean) => {
        try {
            const res = await apiFetch('/api/tasks', {
                method: 'PUT',
                body: JSON.stringify({ id: task.id, quick_today_toggle: isToday })
            });
            if (!res.ok) throw new Error('Failed to update task');
            
            setTasks(prev => prev.map(t => t.id === task.id ? { ...t, is_today: isToday } : t));
            setTodayTasksAll(prev => isToday ? (prev.some(t => t.id === task.id) ? prev : [{ ...task, is_today: true }, ...prev]) : prev.filter(t => t.id !== task.id));
            toast({ 
                title: isToday ? "Moved to Today" : "Removed from Today", 
                description: isToday ? "Task added to your priority queue." : "Task removed from priority queue."
            });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        }
    };

    const handleConfirmDelete = async () => {
        if (!itemToDelete) return;
        try {
            const res = await apiFetch(`/api/tasks?id=${itemToDelete.id}`, { method: 'DELETE' });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.message || 'Failed to delete task');
            }
            toast({ title: 'Success', description: 'The task has been deleted.' });
            handleSuccess();
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error deleting task', description: error.message });
        } finally {
            setItemToDelete(null);
        }
    };

    // Today queue = sirf aaj (IST) ki deadline wale tasks; purani deadline
    // wale is_today tasks yahan nahi dikhenge.
    const todayIST = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const todayTasks = todayTasksAll.filter((t) => {
      if (t.is_today) return true;
      if (!t.task_date) return false;
      const d = new Date(t.task_date);
      return !isNaN(d.getTime()) && d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === todayIST;
    });

    if (!isMounted) {
        return <div className="p-6 space-y-6"><Skeleton className="h-32 w-full" /><Skeleton className="h-64 w-full" /></div>;
    }

    const TaskRow = ({ task }: { task: Task }) => {
        const completedSteps = task.listing_steps 
            ? Object.values(task.listing_steps).filter(Boolean).length 
            : 0;
        const totalSteps = task.listing_steps 
            ? Object.values(task.listing_steps).length 
            : 0;
        const progressPercent = totalSteps > 0 ? (completedSteps / totalSteps) * 100 : 0;

        const cycleStatus = () => {
            const sequence: Task['status'][] = ['Pending', 'In Progress', 'Completed'];
            const next = sequence[(sequence.indexOf(task.status) + 1) % sequence.length];
            updateTaskStatus(task.id, next);
        };

        const listingStepsConfig = [
          { key: 'imageGeneration', icon: ImageIcon, label: 'Image Generated', activeBg: 'bg-primary', iconColor: 'text-white' },
          { key: 'meesho', icon: ShoppingBag, label: 'Listed on Meesho', activeBg: 'bg-[#ff4fa3]', iconColor: 'text-white' },
          { key: 'flipkart', icon: Package, label: 'Listed on Flipkart', activeBg: 'bg-[#ffda00]', iconColor: 'text-[#2874f0]' },
          { key: 'amazon', icon: Zap, label: 'Listed on Amazon', activeBg: 'bg-muted', iconColor: 'text-[#ff9900]' }
        ];

        return (
            <TableRow key={task.id} className={cn(
                "group/row relative transition-all duration-300 border-l-4",
                task.is_today ? "border-l-primary bg-primary/[0.02]" : "border-l-transparent",
                task.status === 'Completed' && "opacity-60"
            )}>
                <TableCell className="px-4 sm:px-6 py-4 sticky left-0 z-10 bg-card min-w-[180px] max-w-[220px] sm:max-w-none shadow-[8px_0_12px_-8px_rgba(0,0,0,0.25)] sm:shadow-none">
                    <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                            <span className={cn(
                                "font-bold text-sm tracking-tight transition-all",
                                task.status === 'Completed' && "line-through text-muted-foreground"
                            )}>
                                {task.task_name}
                            </span>
                            {task.notes && (
                                <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-6 sm:w-6 shrink-0 rounded-full text-muted-foreground hover:text-primary transition-colors" onClick={() => setViewingTaskNotes(task)}>
                                    <FileText className="h-3.5 w-3.5" />
                                </Button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/90">
                            <span>{task.task_group}</span>
                            <span className="h-1 w-1 rounded-full bg-border" />
                            <span className={cn(task.is_listing_task && "text-primary")}>
                                {task.is_listing_task ? "Marketplace Listing" : "General Task"}
                            </span>
                        </div>
                    </div>
                </TableCell>

                <TableCell className="w-[240px]">
                    {task.is_listing_task && task.listing_steps ? (
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center gap-2">
                                {listingStepsConfig.map((step) => {
                                  const isActive = task.listing_steps?.[step.key as keyof typeof task.listing_steps];
                                  const Icon = step.icon;
                                  return (
                                    <Tooltip key={step.key}>
                                      <TooltipTrigger asChild>
                                        <button 
                                          onClick={() => updateListingStep(task.id, step.key as keyof NonNullable<Task['listing_steps']>, !isActive)}
                                          className={cn(
                                            "w-10 h-10 sm:w-8 sm:h-8 shrink-0 flex items-center justify-center rounded-full transition-all duration-300 hover:-translate-y-0.5 active:scale-95 border border-transparent",
                                            isActive 
                                              ? cn(step.activeBg, step.iconColor, "shadow-md scale-105") 
                                              : "bg-muted text-muted-foreground opacity-80 hover:opacity-100"
                                          )}
                                        >
                                          <Icon className="h-4 w-4" />
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent className="text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg">
                                        {step.label}
                                      </TooltipContent>
                                    </Tooltip>
                                  );
                                })}
                            </div>
                            <div className="flex items-center gap-2 pr-4">
                                <Progress value={progressPercent} className="h-1 flex-1 bg-muted" />
                                <span className="text-[9px] font-black text-muted-foreground">{Math.round(progressPercent)}%</span>
                            </div>
                        </div>
                    ) : (
                        <span className="text-[10px] font-bold text-muted-foreground italic">N/A</span>
                    )}
                </TableCell>

                <TableCell>
                    <button 
                        onClick={cycleStatus}
                        className={cn(
                            "px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 whitespace-nowrap rounded-full text-[10px] font-black uppercase tracking-tighter transition-all hover:scale-105 active:scale-95",
                            task.status === 'Pending' && "bg-muted text-muted-foreground border border-border",
                            task.status === 'In Progress' && "bg-amber-100 text-amber-700 border border-amber-200 shadow-sm shadow-amber-100",
                            task.status === 'Completed' && "bg-emerald-100 text-emerald-700 border border-emerald-200"
                        )}
                    >
                        {task.status === 'In Progress' && <Clock className="h-2.5 w-2.5 inline mr-1 animate-pulse" />}
                        {task.status === 'Completed' && <CheckCircle2 className="h-2.5 w-2.5 inline mr-1" />}
                        {task.status}
                    </button>
                </TableCell>

                <TableCell>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <button className="flex items-center gap-2 hover:bg-muted/50 p-1.5 pr-3 rounded-xl transition-all group/owner outline-none border border-transparent hover:border-border">
                                {task.created_by_photo ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={task.created_by_photo} alt={task.created_by_name || "Assignee"} className="h-7 w-7 rounded-full border-2 border-card object-cover shadow-sm transition-transform group-hover/owner:scale-110" />
                                ) : (
                                    <div className="h-7 w-7 rounded-full bg-foreground border-2 border-card flex items-center justify-center text-[10px] font-black text-white shadow-sm transition-transform group-hover/owner:scale-110">
                                        {(task.created_by_name || "S").charAt(0).toUpperCase()}
                                    </div>
                                )}
                                <div className="flex flex-col items-start overflow-hidden">
                                    <span className="text-xs font-bold text-foreground/70 group-hover/owner:text-primary transition-colors truncate max-w-[80px]">
                                        {task.created_by_name || "System"}
                                    </span>
                                    <span className="text-[8px] font-black text-muted-foreground uppercase tracking-[0.1em]">Assignee</span>
                                </div>
                                <ChevronDown className="h-3 w-3 text-muted-foreground/30 ml-1 opacity-0 group-hover/owner:opacity-100 transition-opacity" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="rounded-[1.5rem] w-56 p-2 shadow-sm border-border bg-card text-foreground">
                            <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground px-3 py-2">Change Assignment</DropdownMenuLabel>
                            <DropdownMenuSeparator className="opacity-50" />
                            {users.map(u => (
                                <DropdownMenuItem 
                                    key={u.id} 
                                    onClick={() => handleUpdateOwner(task.id, u.id, u.name)}
                                    className="flex items-center gap-3 py-2.5 px-3 rounded-xl cursor-pointer transition-colors focus:bg-primary/5 group/item"
                                >
                                    {u.photo ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={u.photo} alt={u.name || "User"} className="h-7 w-7 rounded-lg object-cover transition-transform group-focus/item:scale-110" />
                                    ) : (
                                        <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center text-[10px] font-black text-primary transition-transform group-focus/item:scale-110">
                                            {(u.name || '?').charAt(0).toUpperCase()}
                                        </div>
                                    )}
                                    <span className={cn(
                                        "text-xs font-bold tracking-tight",
                                        u.id === task.created_by ? "text-primary" : "text-foreground/70 group-hover/item:text-foreground"
                                    )}>
                                        {u.name || 'Unknown'}
                                    </span>
                                    {u.id === task.created_by && <Check className="h-3.5 w-3.5 ml-auto text-primary animate-in zoom-in-50 duration-300" />}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </TableCell>

                <TableCell className="text-xs font-bold text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                        <Calendar className="h-3 w-3" />
                        {task.task_date && !isNaN(new Date(task.task_date).getTime()) ? format(new Date(task.task_date), 'dd MMM yyyy') : '—'}
                    </div>
                </TableCell>

                <TableCell className="text-right px-6">
                    <div className="flex items-center justify-end gap-2">
                        {task.is_today ? (
                            <div className="flex items-center gap-1">
                                <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px] font-bold py-0 px-2.5 h-8 rounded-full flex items-center gap-1 whitespace-nowrap">
                                    <Check className="h-3 w-3" />
                                    <span>TODAY</span>
                                </Badge>
                                <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    className="h-10 w-10 sm:h-8 sm:w-8 text-rose-500 hover:bg-rose-500/10 rounded-full shrink-0"
                                    onClick={() => handleToggleToday(task, false)}
                                    title="Remove from Today"
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        ) : (
                            <Button 
                                variant="outline" 
                                size="sm" 
                                className="h-10 sm:h-8 text-[10px] font-bold uppercase tracking-wide rounded-full border-primary/30 text-primary hover:bg-primary hover:text-white transition-all opacity-100 md:opacity-0 md:group-hover/row:opacity-100 whitespace-nowrap"
                                onClick={() => handleToggleToday(task, true)}
                                disabled={task.status === 'Completed'}
                            >
                                Move to Today
                            </Button>
                        )}
                        <div className="flex gap-1 opacity-100 md:opacity-0 md:group-hover/row:opacity-100 transition-opacity">
                            <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-primary/10 hover:text-primary rounded-full" onClick={() => handleOpenModal(task)}><Pencil className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8 hover:bg-destructive/10 hover:text-destructive rounded-full" onClick={() => setItemToDelete({id: task.id, description: task.task_name})}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                    </div>
                </TableCell>
            </TableRow>
        );
    }

    return (
        <TooltipProvider delayDuration={150}>
        <div className="w-full min-w-0 px-4 sm:px-6 py-6 space-y-6 min-h-full">
            <AddTaskModal isOpen={isModalOpen} onClose={handleCloseModal} onSuccess={handleSuccess} task={taskToEdit} />
             <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
                <AlertDialogContent className="max-w-[calc(100vw-2rem)] rounded-[1.5rem] bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                    <AlertDialogHeader>
                    <AlertDialogTitle className="text-xl font-bold tracking-tight">Confirm Deletion</AlertDialogTitle>
                    <AlertDialogDescription>This will permanently remove the task record. This action cannot be reversed.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="mt-4">
                    <AlertDialogCancel className="rounded-full border-border bg-card hover:bg-muted">Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive hover:bg-destructive/90 rounded-full px-6 font-semibold">Delete Task</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Dialog open={!!viewingTaskNotes} onOpenChange={() => setViewingTaskNotes(null)}>
                <DialogContent className="max-w-[calc(100vw-2rem)] rounded-[1.5rem] sm:max-w-lg bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                    <DialogHeader>
                        <div className="p-3 bg-primary/10 rounded-xl w-fit mb-4 text-primary">
                            <FileText className="h-6 w-6" />
                        </div>
                        <DialogTitle className="text-xl font-bold tracking-tight">{viewingTaskNotes?.task_name}</DialogTitle>
                        <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest pt-1">Task Context & Notes</p>
                    </DialogHeader>
                    <div className="text-sm text-foreground/80 py-6 max-h-[400px] overflow-y-auto whitespace-pre-wrap leading-relaxed border-y my-2">
                        {viewingTaskNotes?.notes || "No additional briefing provided for this task."}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setViewingTaskNotes(null)} className="rounded-full px-6 font-semibold">Close Brief</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <div className="grid grid-cols-1 md:grid-cols-1 gap-6 w-full relative z-20">
                <ProgressCard title="Rehanza Workflow · All Time" stats={progressStats.fashion} gradient="finexy-card-black" icon={ShoppingBag} loading={loadingProgress} />
            </div>

            <Card className="relative z-10 shadow-sm overflow-hidden">
                <CardHeader className="pb-5 border-b border-border px-4 sm:px-6 pt-6">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div className="flex items-center gap-3">
                            <div className="p-2 bg-primary rounded-xl">
                                <Zap className="h-5 w-5 text-white" />
                            </div>
                            <div>
                                <CardTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Tasks</CardTitle>
                                                            </div>
                        </div>
                        <Button onClick={() => handleOpenModal()} className="h-11 w-full sm:w-auto px-6 rounded-full font-semibold">
                            <PlusCircle className="mr-2 h-5 w-5" /> CREATE TASK
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="pt-6 px-4 sm:px-6">
                    <div className="flex flex-col md:flex-row gap-3 mb-6">
                        <Select value={groupFilter} onValueChange={setGroupFilter}>
                            <SelectTrigger className="w-full md:w-[220px] h-11 font-semibold text-xs uppercase tracking-tight rounded-full bg-card text-foreground border-border backdrop-blur-none"><SelectValue placeholder="Rehanza" /></SelectTrigger>
                            <SelectContent className="rounded-[1.5rem] bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                                <SelectItem value="all" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">ALL GROUPS</SelectItem>
                                <SelectItem value="Fashion" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">REHANZA</SelectItem>
                            </SelectContent>
                        </Select>
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-full md:w-[220px] h-11 font-semibold text-xs uppercase tracking-tight rounded-full bg-card text-foreground border-border backdrop-blur-none"><SelectValue placeholder="All Statuses" /></SelectTrigger>
                            <SelectContent className="rounded-[1.5rem] bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                                <SelectItem value="all" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">ALL STATUSES</SelectItem>
                                <SelectItem value="active" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">ACTIVE (PENDING + IN PROGRESS)</SelectItem>
                                <SelectItem value="Pending" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">PENDING</SelectItem>
                                <SelectItem value="In Progress" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">IN PROGRESS</SelectItem>
                                <SelectItem value="Completed" className="text-xs font-bold text-foreground focus:bg-muted focus:text-foreground">COMPLETED</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Tabs value={taskView} onValueChange={setTaskView} className="w-full">
                        <FilterSelect label="Task view" value={taskView} onChange={setTaskView} className="mb-4 sm:max-w-xs"
                          options={[{value:'today',label:'Today ('+todayTasks.length+')'},{value:'all',label:'All tasks ('+totalRows+')'}]} />

                        <TabsContent value="today" role="region" aria-labelledby={undefined} aria-label="Today" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <p className="sm:hidden text-[10px] font-bold uppercase tracking-widest text-muted-foreground/90 mb-2">Scroll the table sideways — the task name stays fixed on the left</p>
                            <div className="rounded-[1.5rem] border border-border overflow-hidden bg-card">
                                <Table className="min-w-[760px]">
                                    <TableHeader className="bg-muted/30">
                                        <TableRow className="h-14 border-border hover:bg-transparent">
                                            <TableHead className="px-4 sm:px-6 font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground sticky left-0 z-10 bg-card shadow-[8px_0_12px_-8px_rgba(0,0,0,0.25)] sm:shadow-none">Task Overview</TableHead>
                                            <TableHead className="font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Workflow Steps</TableHead>
                                            <TableHead className="w-[140px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Live Status</TableHead>
                                            <TableHead className="w-[160px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Assignee</TableHead>
                                            <TableHead className="w-[100px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Deadline</TableHead>
                                            <TableHead className="text-right w-[180px] px-6 font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {loadingTasks ? (
                                            Array.from({ length: 3 }).map((_, i) => <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-12 w-full opacity-40"/></TableCell></TableRow>)
                                        ) : todayTasks.length > 0 ? (
                                            todayTasks.map(task => <TaskRow key={task.id} task={task} />)
                                        ) : (
                                            <TableRow>
                                                <TableCell colSpan={6} className="h-64 text-center text-muted-foreground">
                                                    <div className="flex flex-col items-center gap-4 opacity-30">
                                                        <div className="p-6 bg-muted rounded-full">
                                                            <Zap className="h-12 w-12" />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <p className="text-lg font-black uppercase tracking-widest">Active Queue Empty</p>
                                                            <p className="text-xs font-medium">Promote tasks from the backlog to start the execution clock.</p>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </TabsContent>

                        <TabsContent value="all" role="region" aria-labelledby={undefined} aria-label="All" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <p className="sm:hidden text-[10px] font-bold uppercase tracking-widest text-muted-foreground/90 mb-2">Scroll the table sideways — the task name stays fixed on the left</p>
                            <div className="rounded-[1.5rem] border border-border overflow-hidden bg-card">
                                <Table className="min-w-[760px]">
                                    <TableHeader className="bg-muted/30">
                                        <TableRow className="h-14 border-border hover:bg-transparent">
                                            <TableHead className="px-4 sm:px-6 font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground sticky left-0 z-10 bg-card shadow-[8px_0_12px_-8px_rgba(0,0,0,0.25)] sm:shadow-none">Task Overview</TableHead>
                                            <TableHead className="font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Workflow Steps</TableHead>
                                            <TableHead className="w-[140px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Live Status</TableHead>
                                            <TableHead className="w-[160px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Assignee</TableHead>
                                            <TableHead className="w-[100px] font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Deadline</TableHead>
                                            <TableHead className="text-right w-[180px] px-6 font-black text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Actions</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {loadingTasks ? (
                                            Array.from({ length: 5 }).map((_, i) => (
                                                <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-12 w-full opacity-40"/></TableCell></TableRow>
                                            ))
                                        ) : tasks.length > 0 ? (
                                            tasks.map(task => <TaskRow key={task.id} task={task} />)
                                        ) : (
                                            <TableRow><TableCell colSpan={6} className="h-48 text-center text-muted-foreground italic">No historical tasks identified in the system registry.</TableCell></TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                            <div className="flex flex-col sm:flex-row items-center justify-between py-8 gap-4">
                                <p className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground ml-2">
                                    Registry Volume: <span className="text-foreground">{totalRows} RECORDS</span>
                                </p>
                                <div className="flex items-center gap-3">
                                    <Button variant="outline" size="sm" className="h-10 px-6 rounded-full font-bold text-[11px] uppercase tracking-wide border-border shadow-sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>Previous</Button>
                                    <div className="bg-muted/50 h-10 px-4 flex items-center rounded-full text-[11px] font-bold text-muted-foreground">PAGE {page}</div>
                                    <Button variant="outline" size="sm" className="h-10 px-6 rounded-full font-bold text-[11px] uppercase tracking-wide border-border shadow-sm" onClick={() => setPage(p => p + 1)} disabled={(page * pageSize) >= totalRows}>Next</Button>
                                </div>
                            </div>
                        </TabsContent>
                    </Tabs>
                </CardContent>
            </Card>

            <TaskPerformanceCard data={trackRecord} loading={loadingTrackRecord} />
        </div>
        </TooltipProvider>
    );
}
