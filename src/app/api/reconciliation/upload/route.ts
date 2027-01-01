import { NextRequest, NextResponse } from 'next/server';
import { executeUploadPipeline } from '@/lib/reconciliation/upload-pipeline';
import { normalizeReconPlatform } from '@/lib/reconciliation/platform';

export const revalidate = 0;

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const sourceType = formData.get('sourceType') as string;
    const platform = normalizeReconPlatform(formData.get('platform') as string | null);
    const accountId = request.headers.get('x-account-id');

    // Validation
    if (!file) {
      return NextResponse.json({ success: false, message: 'No file provided' }, { status: 400 });
    }

    if (!['order', 'payment', 'ads'].includes(sourceType)) {
      return NextResponse.json({ success: false, message: 'Invalid source type' }, { status: 400 });
    }

    if (!accountId) {
      return NextResponse.json({ success: false, message: 'Account context missing' }, { status: 400 });
    }

    // Check if client requested live streaming
    const wantsStream =
      request.nextUrl.searchParams.get('stream') === 'true' ||
      request.headers.get('accept')?.includes('application/x-ndjson') ||
      request.headers.get('accept')?.includes('text/event-stream');

    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          function send(obj: any) {
            try {
              controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'));
            } catch (err) {
              console.warn('Stream enqueue error:', err);
            }
          }

          try {
            const result = await executeUploadPipeline({
              file,
              sourceType: sourceType as 'order' | 'payment' | 'ads',
              accountId,
              platform,
              onProgress: (p) => send({ type: 'progress', ...p }),
            });
            send({ type: 'complete', ...result });
          } catch (err: any) {
            console.error('Upload stream pipeline error:', err);
            send({
              type: 'error',
              success: false,
              message: err.message || 'Server error during upload processing',
              errors: err.validationErrors || [],
              warnings: err.validationWarnings || [],
            });
          } finally {
            controller.close();
          }
        },
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    // Standard Non-Streaming JSON Execution
    try {
      const result = await executeUploadPipeline({
        file,
        sourceType: sourceType as 'order' | 'payment' | 'ads',
        accountId,
        platform,
      });
      return NextResponse.json(result, { status: 200 });
    } catch (err: any) {
      if (err.validationErrors) {
        return NextResponse.json(
          {
            success: false,
            message: err.message,
            errors: err.validationErrors,
            warnings: err.validationWarnings,
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          message: err.message || 'Server error during upload processing',
        },
        { status: 400 }
      );
    }
  } catch (error: any) {
    console.error('Top-level upload route error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Server error during upload processing',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}

/**
 * Format human-readable validation error summary
 */
