'use client';

import React, { useEffect, useState } from 'react';
import { lastSixMonths } from './monthly-profit-chart';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Calendar, RotateCcw, ChevronDown, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ReconciliationDateFilter } from '@/lib/reconciliation/types';

interface PeriodFilterProps {
  platform?: string;
  currentFilter: ReconciliationDateFilter;
  periodLabel?: string;
  onFilterChange: (filter: ReconciliationDateFilter) => void;
  onRefresh: () => void;
  onExport?: () => void;
  loading: boolean;
}

export function PeriodFilter({
  platform = 'Meesho',
  currentFilter,
  periodLabel,
  onFilterChange,
  onRefresh,
  onExport,
  loading,
}: PeriodFilterProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'this_month' | 'prev_month' | 'custom' | string>('all');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [showCustomInputs, setShowCustomInputs] = useState<boolean>(false);

  useEffect(() => {
    if (currentFilter.month) setActiveTab(currentFilter.month);
    else if (currentFilter.range === 'all') setActiveTab('all');
    else if (currentFilter.range === 'month') setActiveTab('this_month');
    else if (currentFilter.range === 'custom') setActiveTab('custom');
  }, [currentFilter]);

  const handleSelectMonth = (month: string) => {
    setActiveTab(month);
    setShowCustomInputs(false);
    setCustomError(null);
    onFilterChange({ month });
  };

  // Helper to get previous month string 'YYYY-MM'
  const getPrevMonthStr = () => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  };

  const handleSelectPreset = (preset: 'all' | 'this_month' | 'prev_month') => {
    setActiveTab(preset);
    setShowCustomInputs(false);
    setCustomError(null);

    if (preset === 'all') {
      onFilterChange({ range: 'all' });
    } else if (preset === 'this_month') {
      onFilterChange({ range: 'month' });
    } else if (preset === 'prev_month') {
      onFilterChange({ month: getPrevMonthStr() });
    }
  };

  const handleApplyCustom = () => {
    if (!customStart || !customEnd) {
      setCustomError('Both From and To dates are required.');
      return;
    }
    if (new Date(customStart) > new Date(customEnd)) {
      setCustomError('From date cannot be later than To date.');
      return;
    }
    setCustomError(null);
    setActiveTab('custom');
    onFilterChange({
      range: 'custom',
      startDate: customStart,
      endDate: customEnd,
    });
  };

  return (
    <div className="bg-card border border-border shadow-sm p-5 md:p-6 rounded-[1.5rem] space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Title & Subtitle */}
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Financial Overview
            </h2>
            {periodLabel && (
              <Badge
                variant="outline"
                className="border-primary/30 bg-primary/10 text-primary font-bold text-xs px-3 py-1 rounded-full"
              >
                {periodLabel}
              </Badge>
            )}
          </div>
          <p className="text-xs md:text-sm text-foreground mt-1 font-medium">
            {platform} Reconciliation & Profitability Command Center
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Preset Buttons */}
          <div className="inline-flex rounded-full p-1 bg-muted">
            <button
              type="button"
              onClick={() => handleSelectPreset('all')}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-bold transition-all',
                activeTab === 'all'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              )}
            >
              All Time
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreset('this_month')}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-bold transition-all',
                activeTab === 'this_month'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              )}
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreset('prev_month')}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-bold transition-all',
                activeTab === 'prev_month'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              )}
            >
              Previous Month
            </button>
            <button
              type="button"
              onClick={() => setShowCustomInputs(!showCustomInputs)}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5',
                activeTab === 'custom' || showCustomInputs
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              )}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Custom Range</span>
              <ChevronDown className={cn('h-3 w-3 transition-transform', showCustomInputs && 'rotate-180')} />
            </button>
          </div>

          {/* Refresh Button */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="bg-card border-border hover:border-foreground/20 text-foreground h-9 px-3.5 rounded-full font-bold text-xs"
            title="Refresh Financial Data"
          >
            <RotateCcw className={cn('h-3.5 w-3.5 mr-1.5', loading && 'animate-spin text-primary')} />
            <span>Refresh</span>
          </Button>

          {/* Export CSV Button */}
          {onExport && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onExport}
              disabled={loading}
              className="bg-primary/10 border-primary/30 hover:bg-primary/10 text-primary h-9 px-3.5 rounded-full font-bold text-xs"
              title="Export Financial Summary as CSV"
            >
              <Download className="h-3.5 w-3.5 mr-1.5 text-primary" />
              <span>Export CSV</span>
            </Button>
          )}
        </div>
      </div>

      {/* Month-wise filter pills (last 6 months) */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">
          Month
        </span>
        {lastSixMonths().map(({ month, label }) => (
          <button
            key={month}
            type="button"
            onClick={() => handleSelectMonth(month)}
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs font-bold transition-all',
              activeTab === month
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-muted text-muted-foreground hover:text-foreground hover:bg-card'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Collapsible Custom Date Range Picker */}
      {showCustomInputs && (
        <div className="pt-4 border-t border-border flex flex-wrap items-end gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1">
              From Date
            </label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => {
                setCustomStart(e.target.value);
                setCustomError(null);
              }}
              className="h-9 px-3 rounded-full bg-card border border-border text-xs font-medium text-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1">
              To Date
            </label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => {
                setCustomEnd(e.target.value);
                setCustomError(null);
              }}
              className="h-9 px-3 rounded-full bg-card border border-border text-xs font-medium text-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleApplyCustom}
            disabled={loading}
            className="h-9 px-4 rounded-full font-bold text-xs"
          >
            Apply Range
          </Button>
          {customError && (
            <span className="text-xs text-rose-600 font-bold pb-2">{customError}</span>
          )}
        </div>
      )}
    </div>
  );
}
