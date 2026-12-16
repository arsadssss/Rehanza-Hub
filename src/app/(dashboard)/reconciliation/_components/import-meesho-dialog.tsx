'use client';

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Upload, FileSpreadsheet } from 'lucide-react';
import { UploadSection } from './upload-section';
import { cn } from '@/lib/utils';

interface ImportMeeshoDialogProps {
  accountId: string | null;
  onUploadComplete?: (result: any) => void;
  className?: string;
}

export function ImportMeeshoDialog({
  accountId,
  onUploadComplete,
  className,
}: ImportMeeshoDialogProps) {
  const [open, setOpen] = useState(false);

  const handleUploadComplete = (result: any) => {
    onUploadComplete?.(result);
  };

  return (
    <>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Import Meesho Data"
              onClick={() => setOpen(true)}
              className={cn(
                'h-9 w-9 p-0 rounded-full border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary transition-all shadow-sm flex items-center justify-center flex-shrink-0',
                className
              )}
            >
              <Upload className="h-4 w-4 text-primary" />
            </Button>
          </TooltipTrigger>
          <TooltipContent
            side="bottom"
            className="bg-card border-border rounded-xl text-foreground text-xs font-semibold shadow-xl"
          >
            Import Meesho Data
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[95vw] max-w-2xl lg:max-w-3xl max-h-[90vh] overflow-y-auto border-border bg-card text-foreground shadow-xl p-4 sm:p-6 rounded-[1.5rem]">
          <DialogHeader className="space-y-3 pb-3 border-b border-border text-left">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-6">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold text-foreground tracking-tight">
                    Import Meesho Data
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground mt-0.5">
                    Upload Orders, Payments, or RM Ads CSV with auto-detection & deduplication
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-muted-foreground">Supported:</span>
                <Badge variant="outline" className="rounded-full text-[10px] font-bold border-border bg-card text-muted-foreground">
                  Orders
                </Badge>
                <Badge variant="outline" className="rounded-full text-[10px] font-bold border-border bg-card text-muted-foreground">
                  Payments
                </Badge>
                <Badge variant="outline" className="rounded-full text-[10px] font-bold border-border bg-card text-muted-foreground">
                  RM Ads
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <div className="pt-2">
            <UploadSection
              accountId={accountId}
              onUploadComplete={handleUploadComplete}
              embedded
              onCloseDialog={() => setOpen(false)}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

