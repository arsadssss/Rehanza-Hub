
"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { 
    BarChart3, 
    Search, 
    TrendingUp, 
    Clock, 
    Activity, 
    CheckCircle2, 
    Zap,
    ChevronDown,
    ArrowUpRight,
    Filter
} from "lucide-react";
import { cn } from "@/lib/utils";
import { 
    DropdownMenu, 
    DropdownMenuContent, 
    DropdownMenuItem, 
    DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";

export type TrackRecordEntry = {
    user_name: string;
    created_by: string;
    total_tasks: number;
    pending: number;
    in_progress: number;
    completed: number;
};

interface TaskPerformanceCardProps {
    data: TrackRecordEntry[];
    loading?: boolean;
    title?: string;
}

const AnimatedNumber = ({ value }: { value: number }) => {
    const [displayValue, setDisplayValue] = useState(0);

    useEffect(() => {
        let start = 0;
        const end = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
        if (start === end) { setDisplayValue(end); return; }

        const duration = 1000;
        const increment = end > start ? 1 : -1;
        const stepTime = Math.max(1, Math.abs(Math.floor(duration / end)));
        
        const timer = setInterval(() => {
            start += increment;
            setDisplayValue(start);
            if (start === end) clearInterval(timer);
        }, stepTime);

        return () => clearInterval(timer);
    }, [value]);

    return <span>{displayValue}</span>;
};

const SummaryMiniCard = ({ title, value, icon: Icon, colorClass, loading }: any) => (
    <div className="relative group overflow-hidden rounded-[1.5rem] p-5 bg-card border border-border shadow-sm transition-all duration-300 hover:-translate-y-0.5">
        <div className={cn("absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform duration-500", colorClass.replace('text-', 'text-'))}>
            <Icon size={80} />
        </div>
        <div className="relative z-10">
            <div className="flex items-center gap-2 mb-2">
                <div className={cn("p-1.5 rounded-lg bg-opacity-10", colorClass.replace('text-', 'bg-'))}>
                    <Icon className={cn("h-4 w-4", colorClass)} />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{title}</span>
            </div>
            {loading ? <Skeleton className="h-8 w-16" /> : (
                <div className="text-2xl font-bold tracking-tight text-foreground">
                    <AnimatedNumber value={value} />
                </div>
            )}
        </div>
    </div>
);

export function TaskPerformanceCard({ data: rawData, loading, title = "Task Performance" }: TaskPerformanceCardProps) {
    const data: TrackRecordEntry[] = Array.isArray(rawData) ? rawData : [];
    const num = (v: unknown) => Number(v) || 0;
    const [searchQuery, setSearchQuery] = useState("");
    const [sortBy, setSortBy] = useState<"total" | "completed" | "efficiency">("efficiency");

    const stats = useMemo(() => {
        const total = data.reduce((acc, curr) => acc + num(curr?.total_tasks), 0);
        const pending = data.reduce((acc, curr) => acc + num(curr?.pending), 0);
        const inProgress = data.reduce((acc, curr) => acc + num(curr?.in_progress), 0);
        const completed = data.reduce((acc, curr) => acc + num(curr?.completed), 0);
        return { total, pending, inProgress, completed };
    }, [data]);

    const filteredAndSortedData = useMemo(() => {
        let result = data.filter(u => (u?.user_name || "").toLowerCase().includes(searchQuery.toLowerCase()));

        return result.sort((a, b) => {
            if (sortBy === "total") return num(b?.total_tasks) - num(a?.total_tasks);
            if (sortBy === "completed") return num(b?.completed) - num(a?.completed);
            const rateA = num(a?.total_tasks) > 0 ? (num(a?.completed) / num(a?.total_tasks)) : 0;
            const rateB = num(b?.total_tasks) > 0 ? (num(b?.completed) / num(b?.total_tasks)) : 0;
            return rateB - rateA;
        });
    }, [data, searchQuery, sortBy]);

    const getEfficiencyLabel = (rate: number) => {
        if (rate >= 80) return { label: "High Efficiency", color: "text-emerald-700 bg-emerald-500/10 border-emerald-500/30" };
        if (rate >= 50) return { label: "Steady Progress", color: "text-amber-700 bg-amber-500/10 border-amber-500/30" };
        return { label: "Needs Focus", color: "text-rose-700 bg-rose-500/10 border-rose-500/30" };
    };

    return (
        <Card className="shadow-sm overflow-hidden">
            <CardHeader className="p-4 sm:p-6 pb-5 border-b border-border">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-primary rounded-xl text-white">
                            <BarChart3 className="h-6 w-6" />
                        </div>
                        <div><CardTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</CardTitle><p className="text-sm text-muted-foreground">Team task totals and completion rate.</p></div>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                        <div className="relative flex-1 md:flex-none md:w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input 
                                placeholder="Find team member..." 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 h-11 bg-card rounded-full border-border focus-visible:ring-primary/20"
                            />
                        </div>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="h-11 rounded-full px-4 border-border font-semibold text-xs uppercase tracking-wide">
                                    <Filter className="mr-2 h-3.5 w-3.5" />
                                    Sort: {sortBy}
                                    <ChevronDown className="ml-2 h-3.5 w-3.5 opacity-50" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="rounded-[1.5rem] bg-card text-foreground border-border shadow-sm">
                                <DropdownMenuItem onClick={() => setSortBy("efficiency")} className="text-xs font-bold uppercase">Efficiency Rate</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setSortBy("total")} className="text-xs font-bold uppercase">Total Volume</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => setSortBy("completed")} className="text-xs font-bold uppercase">Completion Count</DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Summary Cards Layer */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
                    <SummaryMiniCard title="Total Registry" value={stats.total} icon={Zap} colorClass="text-foreground" loading={loading} />
                    <SummaryMiniCard title="Idle Stack" value={stats.pending} icon={Clock} colorClass="text-muted-foreground" loading={loading} />
                    <SummaryMiniCard title="Active Queue" value={stats.inProgress} icon={Activity} colorClass="text-primary" loading={loading} />
                    <SummaryMiniCard title="Success Loop" value={stats.completed} icon={CheckCircle2} colorClass="text-emerald-600" loading={loading} />
                </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-6">
                {loading ? (
                    <div className="space-y-4">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <Skeleton key={i} className="h-24 w-full rounded-[1.5rem]" />
                        ))}
                    </div>
                ) : filteredAndSortedData.length > 0 ? (
                    <div className="space-y-4">
                        {filteredAndSortedData.map((user) => {
                            const completionRate = num(user?.total_tasks) > 0
                                ? Math.min(100, Math.round((num(user?.completed) / num(user?.total_tasks)) * 100))
                                : 0;
                            const eff = getEfficiencyLabel(completionRate);
                            
                            return (
                                <div 
                                    key={user.created_by} 
                                    className="group relative flex flex-col lg:flex-row items-center gap-4 sm:gap-6 p-4 sm:p-5 rounded-[1.5rem] border border-border bg-card hover:bg-muted/50 hover:shadow-sm transition-all duration-300"
                                >
                                    {/* User Info */}
                                    <div className="flex items-center gap-4 w-full min-w-0 sm:w-auto sm:min-w-[240px]">
                                        <div className="relative">
                                            <div className="h-14 w-14 rounded-2xl bg-primary flex items-center justify-center text-white font-bold text-xl group-hover:scale-105 transition-transform duration-300">
                                                {(user.user_name || '?').charAt(0).toUpperCase()}
                                            </div>
                                            <div className={cn(
                                                "absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-card",
                                                completionRate >= 80 ? "bg-emerald-500" : completionRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                                            )} />
                                        </div>
                                        <div>
                                            <h4 className="font-bold text-base tracking-tight text-foreground truncate">{user.user_name || "Unknown"}</h4>
                                            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground/60">Execution Owner</p>
                                        </div>
                                    </div>

                                    {/* Stats Breakdown */}
                                    <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 flex-1">
                                        <Badge variant="outline" className="h-10 px-4 rounded-full border-border bg-card font-bold text-xs gap-2">
                                            <span className="text-[10px] uppercase text-muted-foreground">TOTAL</span>
                                            <span className="text-sm font-black">{num(user?.total_tasks)}</span>
                                        </Badge>
                                        <Badge variant="outline" className="h-10 px-4 rounded-full border-primary/30 bg-primary/10 text-primary font-bold text-xs gap-2">
                                            <span className="text-[10px] uppercase opacity-60">ACTIVE</span>
                                            <span className="text-sm font-black">{num(user?.in_progress)}</span>
                                        </Badge>
                                        <Badge variant="outline" className="h-10 px-4 rounded-full border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-bold text-xs gap-2">
                                            <span className="text-[10px] uppercase opacity-60">DONE</span>
                                            <span className="text-sm font-black">{num(user?.completed)}</span>
                                        </Badge>
                                    </div>

                                    {/* Efficiency Visualization */}
                                    <div className="w-full lg:w-[300px] space-y-3">
                                        <div className="flex justify-between items-end">
                                            <div>
                                                <Badge className={cn("text-[9px] font-black uppercase px-2 py-0.5 rounded-md border", eff.color)}>
                                                    {eff.label}
                                                </Badge>
                                            </div>
                                            <div className="flex items-baseline gap-1">
                                                <span className="text-2xl font-bold tracking-tight text-foreground">{completionRate}%</span>
                                                <span className="text-[10px] font-bold text-muted-foreground uppercase">Rate</span>
                                            </div>
                                        </div>
                                        <div className="relative h-2 w-full bg-muted/50 rounded-full overflow-hidden">
                                            <div 
                                                className={cn(
                                                    "h-full transition-all duration-1000 ease-out rounded-full",
                                                    completionRate >= 80 ? "bg-emerald-500" : 
                                                    completionRate >= 50 ? "bg-amber-500" : 
                                                    "bg-rose-500"
                                                )}
                                                style={{ width: `${completionRate}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="hidden lg:flex flex-col items-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                                        <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                                        <span className="text-[8px] font-black uppercase tracking-widest text-muted-foreground">Detailed Intelligence</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center gap-4 text-muted-foreground">
                        <div className="p-6 bg-muted rounded-full">
                            <Filter className="h-12 w-12" />
                        </div>
                        <div className="space-y-1">
                            <p className="text-base font-semibold text-foreground">No Intelligence Data</p>
                            <p className="text-xs font-medium">Try adjusting your search criteria or create new task assignments.</p>
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

import { Button } from '@/components/ui/button';
