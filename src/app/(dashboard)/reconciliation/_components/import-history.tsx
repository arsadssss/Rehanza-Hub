'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ShowHideToggle } from './show-hide-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  RotateCcw,
  Calendar,
  AlertTriangle,
  History,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/apiFetch';
import { format } from 'date-fns';

export interface UploadRecord {
  id: number;
  platform: string;
  source_type: string;
  filename: string;
  status: string;
  row_count: number;
  successful_rows: number;
  failed_rows: number;
  duplicate_rows?: number;
  errorCount: number;
  created_at: string;
  updated_at: string;
}

interface ImportHistoryProps {
  uploads: UploadRecord[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

interface ValidationErrorItem {
  rowNumber: number;
  field?: string;
  message: string;
  timestamp?: string;
}

export function ImportHistory({
  uploads,
  loading,
  refreshing,
  onRefresh,
}: ImportHistoryProps) {
  const [selectedUpload, setSelectedUpload] = useState<UploadRecord | null>(null);
  const [errorDetails, setErrorDetails] = useState<ValidationErrorItem[]>([]);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [showTable, setShowTable] = useState(false);

  const handleViewErrors = async (upload: UploadRecord) => {
    setSelectedUpload(upload);
    setErrorModalOpen(true);
    setLoadingErrors(true);
    try {
      const res = await apiFetch(`/api/reconciliation/errors?uploadId=${upload.id}`);
      if (res.ok) {
        const json = await res.json();
        setErrorDetails(json.errors || []);
      } else {
        setErrorDetails([]);
      }
    } catch (err) {
      console.error('Failed to fetch upload error details:', err);
      setErrorDetails([]);
    } finally {
      setLoadingErrors(false);
    }
  };

  const getStatusBadge = (upload: UploadRecord) => {
    const { status, successful_rows, duplicate_rows } = upload;
    switch (status) {
      case 'completed':
        if (successful_rows === 0 && (duplicate_rows || 0) > 0) {
          return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/30">
              <CheckCircle2 className="h-3 w-3" />
              All Duplicates Skipped
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/30">
            <CheckCircle2 className="h-3 w-3" />
            Completed
          </span>
        );
      case 'completed_with_errors':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 border border-amber-500/30">
            <AlertTriangle className="h-3 w-3" />
            Completed with Warnings
          </span>
        );
      case 'processing':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/30">
            <Clock className="h-3 w-3 animate-spin" />
            Processing
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 border border-rose-500/30">
            <AlertCircle className="h-3 w-3" />
            Failed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-muted text-foreground border border-border">
            {status}
          </span>
        );
    }
  };

  const formatSourceType = (type: string) => {
    switch (type.toLowerCase()) {
      case 'order':
        return 'Orders Export';
      case 'payment':
        return 'Payments Settlement';
      case 'ads':
        return 'RM Ads Spend';
      default:
        return type.toUpperCase();
    }
  };

  return (
    <>
      <Card className="bg-card border border-border rounded-[1.5rem] overflow-hidden shadow-sm">
        <CardHeader className="border-b border-border pb-4 flex flex-row items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <History className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-foreground">Import History & Audit Log</CardTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                Uploaded Meesho reconciliation files and duplicate checks
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
          <ShowHideToggle open={showTable} onToggle={() => setShowTable((v) => !v)} label="Import History table" />
          <Button
            onClick={onRefresh}
            disabled={refreshing}
            size="sm"
            variant="outline"
            className="bg-card border-border text-foreground h-9 px-3 rounded-full hover:bg-muted"
          >
            <RotateCcw className={cn('h-3.5 w-3.5 mr-1.5', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          </div>
        </CardHeader>

        {showTable && (
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full bg-muted/50 rounded-xl" />
              ))}
            </div>
          ) : uploads.length === 0 ? (
            <div className="text-center py-12 px-4">
              <Calendar className="h-10 w-10 mx-auto text-muted-foreground mb-2 opacity-60" />
              <p className="text-foreground font-bold text-sm">No imports recorded yet</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Use the Import Center above to upload Meesho Orders, Payments, or RM Ads CSV files.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border hover:bg-transparent">
                    <TableHead className="text-xs font-black uppercase text-muted-foreground">File & Source</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground">Upload Date</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground">Status</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground text-right">Total Rows</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground text-right">Imported</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground text-right">Duplicates</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground text-right">Failed</TableHead>
                    <TableHead className="text-xs font-black uppercase text-muted-foreground text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploads.map((upload) => (
                    <TableRow
                      key={upload.id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <TableCell className="py-3.5">
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-foreground truncate max-w-xs sm:max-w-md">
                            {upload.filename}
                          </span>
                          <span className="text-[11px] font-medium text-primary">
                            {formatSourceType(upload.source_type)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3.5 text-xs text-foreground whitespace-nowrap">
                        {format(new Date(upload.created_at), 'dd MMM yyyy, HH:mm:ss')}
                      </TableCell>
                      <TableCell className="py-3.5 whitespace-nowrap">
                        {getStatusBadge(upload)}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-black text-foreground text-right">
                        {upload.row_count.toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-black text-emerald-600 text-right">
                        {(upload.successful_rows || 0).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-black text-amber-600 text-right">
                        {(upload.duplicate_rows || 0).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-black text-rose-600 text-right">
                        {(upload.failed_rows || 0).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3.5 text-center whitespace-nowrap">
                        {upload.failed_rows > 0 || upload.status === 'completed_with_errors' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewErrors(upload)}
                            className="bg-amber-500/10 border-amber-500/30 text-amber-600 hover:bg-amber-500/20 text-xs font-bold h-7 px-3 rounded-full"
                          >
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            View Errors
                          </Button>
                        ) : (
                          <span className="text-[11px] font-medium text-muted-foreground">None</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
        )}
      </Card>

      {/* Row-level Validation Errors Modal */}
      <Dialog open={errorModalOpen} onOpenChange={setErrorModalOpen}>
        <DialogContent className="bg-card border-border text-foreground max-w-3xl max-h-[85vh] flex flex-col rounded-[1.5rem] shadow-xl">
          <DialogHeader className="border-b border-border pb-3">
            <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <span>Validation Errors: {selectedUpload?.filename}</span>
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Row-by-row validation error report for import run #{selectedUpload?.id} ({selectedUpload?.failed_rows} failed rows)
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto py-2">
            {loadingErrors ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-10 w-full bg-muted/50 rounded-lg" />
                ))}
              </div>
            ) : errorDetails.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto mb-2 opacity-80" />
                <p className="font-bold text-foreground text-sm">No recorded row-level errors</p>
                <p className="mt-0.5">All rows either passed validation or failed at the file header stage.</p>
              </div>
            ) : (
              <div className="border border-border rounded-xl overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border bg-muted/50">
                      <TableHead className="text-xs font-bold text-muted-foreground w-24">Row #</TableHead>
                      <TableHead className="text-xs font-bold text-muted-foreground w-44">Field</TableHead>
                      <TableHead className="text-xs font-bold text-muted-foreground">Error Description</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {errorDetails.map((err, idx) => (
                      <TableRow key={idx} className="border-b border-border hover:bg-muted/50">
                        <TableCell className="text-xs font-black text-amber-600">
                          Row {err.rowNumber || 'N/A'}
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-foreground">
                          {err.field || 'General'}
                        </TableCell>
                        <TableCell className="text-xs text-rose-600">
                          {err.message}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          <div className="border-t border-border pt-3 flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setErrorModalOpen(false)}
              className="bg-card border-border text-foreground rounded-full text-xs hover:bg-muted"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
